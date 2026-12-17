import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyPaystackTransaction } from '@/lib/paystack';
import { formatMinorSafe } from '@/lib/money';
import { appendProofRecordOnce } from '@/lib/proof';
import { TOKEN_PATTERN } from '@/lib/tokens';

export const metadata = { title: 'Balance payment status', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

type Tx = { reference: string; status: string; plan: string; amount_minor: number; currency: string; agreement_id: string | null };

/**
 * Where Paystack sends the customer after paying a balance. The address (?reference=...)
 * is NOT proof of payment: this page asks Paystack directly, and only a verified,
 * matching payment records the balance. The webhook does the same independently, and
 * the database makes the two safe to run together. No sign-in is needed here: the
 * payment reference is unguessable, and only this balance is ever shown.
 */
export default async function BalanceReturnPage({
  params,
  searchParams
}: {
  params: { token: string };
  searchParams: { reference?: string; trxref?: string };
}) {
  const { token } = params;
  if (!TOKEN_PATTERN.test(token)) notFound();
  const reference = String(searchParams.reference ?? searchParams.trxref ?? '').trim().slice(0, 100);
  const db = createAdminClient();

  const { data: txData } = reference
    ? await db.from('paystack_transactions').select('reference, status, plan, amount_minor, currency, agreement_id').eq('reference', reference).maybeSingle()
    : { data: null };
  let tx = (txData ?? null) as Tx | null;
  let unconfirmed = false;

  const secret = process.env.PAYSTACK_SECRET_KEY;
  // 'initiated' is the status a checkout row has before Paystack answers.
  if (tx && tx.plan === 'balance' && tx.status === 'initiated' && secret) {
    const verified = await verifyPaystackTransaction(reference, secret);
    if (!verified.ok) {
      unconfirmed = verified.transient; // Paystack could not be reached: do not guess, ask the customer to refresh
    } else {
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
      } else if (d.status === 'failed' || d.status === 'abandoned') {
        // 'abandoned' is not a stored status; the closest stored one is 'cancelled'.
        await db.rpc('paystack_mark_status', { p_reference: reference, p_status: d.status === 'abandoned' ? 'cancelled' : 'failed' });
      }
      const { data: reloaded } = await db.from('paystack_transactions').select('reference, status, plan, amount_minor, currency, agreement_id').eq('reference', reference).maybeSingle();
      tx = (reloaded ?? null) as Tx | null;
      // Lock the balance payment into the proof chain. The webhook does the
      // same independently; the dedupe key keeps only one row.
      if (tx?.status === 'success' && tx.plan === 'balance' && tx.agreement_id) {
        await appendProofRecordOnce({
          agreementId: tx.agreement_id,
          eventType: 'balance_paid',
          actorType: 'customer',
          detail: { amount_minor: tx.amount_minor, currency: tx.currency, reference },
          dedupeKey: reference
        });
      }
    }
  }

  const { data: agreement } = tx?.agreement_id
    ? await db.from('agreements').select('project_name, current_amount_minor, currency').eq('id', tx.agreement_id).maybeSingle()
    : { data: null };
  const total = (agreement as { current_amount_minor?: number } | null)?.current_amount_minor ?? null;
  const currency = (agreement as { currency?: string } | null)?.currency ?? tx?.currency ?? 'NGN';
  const { data: depositRow } = tx?.agreement_id
    ? await db.from('agreement_deposits').select('amount_minor').eq('agreement_id', tx.agreement_id).maybeSingle()
    : { data: null };
  const depositPaid = Number((depositRow as { amount_minor?: number } | null)?.amount_minor ?? 0);
  // What is still owed after this payment: the total, less the deposit, less this balance.
  const remaining = tx && total !== null ? Math.max(0, total - depositPaid - tx.amount_minor) : null;

  let tone = 'bg-warn-bg text-warn';
  let title = 'We could not find that payment';
  let body = 'Open your agreement link again to check the balance. If you were charged, contact the sender and quote your payment reference.';
  if (tx && tx.plan !== 'balance') {
    title = 'This payment is not a balance payment';
    body = 'Open your agreement link again to check the balance.';
  } else if (tx?.status === 'success') {
    tone = 'bg-ok-bg text-ok';
    title = 'Balance received';
    body = remaining !== null && remaining > 0
      ? `Thank you. Your balance payment of ${formatMinorSafe(tx.amount_minor, tx.currency)} was received. ${formatMinorSafe(remaining, currency)} is still to pay.`
      : `Thank you. Your balance payment of ${formatMinorSafe(tx.amount_minor, tx.currency)} was received. Paid in full — nothing left to pay.`;
  } else if (tx?.status === 'initiated') {
    title = unconfirmed ? 'We could not confirm your payment yet' : 'Your payment is still being confirmed';
    body = 'Nothing is lost. Refresh this page in a minute. The balance is recorded only after Paystack confirms the payment.';
  } else if (tx?.status === 'failed' || tx?.status === 'cancelled') {
    tone = 'bg-bad-bg text-bad';
    title = tx.status === 'cancelled' ? 'Payment was not completed' : 'Payment failed';
    body = 'You were not charged for this attempt. You can try again from your agreement link.';
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 px-4 py-10">
      <h1 className="text-2xl sm:text-3xl">Balance payment</h1>
      <section className="card space-y-3" aria-label="Balance payment status">
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>{title}</span>
        <p className="text-sm text-ink">{body}</p>
        {agreement ? (
          <p className="text-sm text-muted">
            {(agreement as { project_name?: string }).project_name} · total {total !== null ? formatMinorSafe(total, currency) : '—'}
          </p>
        ) : null}
        {tx ? (
          <p className="text-xs text-muted">
            Balance {formatMinorSafe(tx.amount_minor, tx.currency)}. Reference: <code className="break-all">{tx.reference}</code>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2 pt-1">
          <Link href={`/a/${token}`} className="btn-primary">Back to your agreement</Link>
          {tx?.status === 'initiated' ? <Link href={`/a/${token}/paystack/balance-return?reference=${encodeURIComponent(tx.reference)}`} className="btn-secondary">Refresh</Link> : null}
        </div>
      </section>
    </div>
  );
}
