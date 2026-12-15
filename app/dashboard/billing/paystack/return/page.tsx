import Link from 'next/link';
import { requireSession } from '@/lib/data';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyPaystackTransaction } from '@/lib/paystack';
import { formatNgn } from '@/lib/paystack-checkout';
import { recordAffiliateCommission } from '@/lib/affiliate-commission';
import { planLabel } from '@/lib/subscriptions';

export const metadata = { title: 'Payment status' };
export const dynamic = 'force-dynamic';

type Tx = { reference: string; status: string; plan: 'pro' | 'premium' | 'per_agreement'; amount_minor: number; currency: string; paid_at: string | null };
// Only columns that exist on paystack_transactions. (An earlier version selected
// period_end, which does not exist, so this page could never find the payment.)
const COLUMNS = 'reference, status, plan, amount_minor, currency, paid_at';

function txLabel(tx: Tx): string {
  return tx.plan === 'per_agreement' ? 'Per-agreement credit' : planLabel(tx.plan);
}

/**
 * Where Paystack sends the customer after checkout. The address (?reference=...) is NOT proof of payment: this page
 * asks Paystack directly, and only a verified, matching payment activates the plan or grants credits. The webhook does the same
 * independently, and the database makes the two safe to run together.
 */
export default async function PaystackReturnPage({ searchParams }: { searchParams: { reference?: string; trxref?: string } }) {
  const { supabase } = await requireSession();
  const reference = String(searchParams.reference ?? searchParams.trxref ?? '').trim().slice(0, 100);

  // Row Level Security: a customer can only ever read their own payments.
  const load = async () => {
    const { data } = await supabase.from('paystack_transactions').select(COLUMNS).eq('reference', reference).maybeSingle();
    return (data ?? null) as Tx | null;
  };
  let tx = reference ? await load() : null;
  let unconfirmed = false;

  const secret = process.env.PAYSTACK_SECRET_KEY;
  // 'initiated' is the status a checkout row has before Paystack answers.
  if (tx && tx.status === 'initiated' && secret) {
    const verified = await verifyPaystackTransaction(reference, secret);
    if (!verified.ok) {
      unconfirmed = verified.transient; // Paystack could not be reached: do not guess, ask the customer to refresh
    } else {
      const db = createAdminClient();
      const d = verified.data;
      if (d.status === 'success' && d.reference === reference) {
        await db.rpc('paystack_activate', {
          p_reference: reference,
          p_amount_minor: d.amount,
          p_currency: d.currency,
          p_paystack_id: String(d.id ?? ''),
          p_channel: d.channel ?? '',
          p_customer_code: d.customer?.customer_code ?? ''
        });
        // Affiliate commission, only for subscription plans. A per-agreement credit is
        // not a subscription sale, so no commission is recorded for it. Safe to repeat:
        // the database keeps one commission per payment reference.
        // A problem here must never break the customer's payment page.
        if (tx.plan === 'pro' || tx.plan === 'premium') {
          try {
            await recordAffiliateCommission(db, d);
          } catch (err) {
            console.error('[paystack-return] affiliate commission failed', err);
          }
        }
      } else if (d.status === 'failed' || d.status === 'abandoned') {
        // 'abandoned' is not a stored status; the closest stored one is 'cancelled'.
        await db.rpc('paystack_mark_status', { p_reference: reference, p_status: d.status === 'abandoned' ? 'cancelled' : 'failed' });
      }
      tx = await load();
    }
  }

  let tone = 'bg-warn-bg text-warn';
  let title = 'We could not find that payment';
  let body = 'Open Billing to check your plan. If you were charged, contact support and quote your payment reference.';
  if (tx?.status === 'success') {
    tone = 'bg-ok-bg text-ok';
    if (tx.plan === 'per_agreement') {
      title = 'Payment received';
      body = 'Your agreement credit has been added. You can use it to create an agreement even after your trial is used up. Credits never expire.';
    } else {
      title = 'Payment received';
      body = `Your ${planLabel(tx.plan)} plan is active. You can see the end date on the Billing page.`;
    }
  } else if (tx?.status === 'initiated') {
    title = unconfirmed ? 'We could not confirm your payment yet' : 'Your payment is still being confirmed';
    body = 'Nothing is lost. Refresh this page in a minute. Your plan changes only after Paystack confirms the payment.';
  } else if (tx?.status === 'failed' || tx?.status === 'cancelled') {
    tone = 'bg-bad-bg text-bad';
    title = tx.status === 'cancelled' ? 'Payment was not completed' : 'Payment failed';
    body = 'You were not charged for this attempt. You can try again from the Billing page.';
  } else if (tx?.status === 'amount_mismatch') {
    tone = 'bg-bad-bg text-bad';
    title = 'We need to review this payment';
    body = 'The amount received did not match the plan price. Please contact support and quote your payment reference. Your plan has not changed.';
  }

  return (
    <div className="max-w-xl space-y-5">
      <h1 className="text-2xl sm:text-3xl">Payment status</h1>
      <section className="card space-y-3" aria-label="Payment status">
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{title}</span>
        <p className="text-sm text-ink">{body}</p>
        {tx ? (
          <p className="text-xs text-muted">
            {txLabel(tx)}, {formatNgn(tx.amount_minor)}. Reference: <code className="break-all">{tx.reference}</code>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <Link href="/dashboard/billing" className="btn-primary">Back to Billing</Link>
          {tx?.status === 'initiated' ? <Link href={`/dashboard/billing/paystack/return?reference=${encodeURIComponent(tx.reference)}`} className="btn-secondary">Refresh</Link> : null}
        </div>
      </section>
    </div>
  );
}
