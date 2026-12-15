import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { requireSession, loadAgreements, ACTIVE_STATUSES } from '@/lib/data';
import { PLAN_CONFIG, PER_AGREEMENT_NGN_MINOR } from '@/lib/plans';
import { formatMinorSafe } from '@/lib/money';
import { PricingPlans } from '@/components/PricingPlans';
import { SITE } from '@/lib/site';
import { formatDateTime } from '@/lib/time';
import { Notice } from '@/components/Notice';
import { PaystackCheckout } from '@/components/PaystackCheckout';
import { startPerAgreementCheckoutAction } from './paystack/actions';
import { type AgreementCredits, type PaystackBillingExtras, type PaystackConfigExtras } from '@/lib/paystack-checkout';
import {
  isPaidPlan, planLabel, subscriptionErrorCopy,
  type MyRequestRow, type MySubscription, type PublicConfig, type RequestStatus
} from '@/lib/subscriptions';
import { nairaShort, ngnPricesFromConfig, perAgreementNgnFromConfig, trialAgreementsFromConfig } from '@/lib/pricing-format';

export const metadata = { title: 'Billing' };

const REQUEST_COLUMNS = 'id, requested_plan, months, expected_amount_minor, currency, payment_reference, customer_notes, status, rejection_reason, reviewed_at, created_at';

const STATUS_STYLE: Record<RequestStatus, { cls: string; label: string }> = {
  pending: { cls: 'bg-warn-bg text-warn', label: 'Pending review' },
  approved: { cls: 'bg-ok-bg text-ok', label: 'Approved' },
  rejected: { cls: 'bg-bad-bg text-bad', label: 'Rejected' }
};

function RequestBadge({ status }: { status: RequestStatus }) {
  const s = STATUS_STYLE[status];
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${s.cls}`}>{s.label}</span>;
}

export default async function BillingPage({ searchParams }: { searchParams: { plan?: string; error?: string; ok?: string; qty?: string } }) {
  const { supabase, user, profile } = await requireSession();
  const [agreements, subRes, cfgRes, reqRes, adminRes, creditsRes] = await Promise.all([
    loadAgreements(supabase),
    supabase.rpc('my_subscription'),
    supabase.rpc('subscription_public_config'),
    supabase.from('subscription_requests').select(REQUEST_COLUMNS).order('created_at', { ascending: false }).limit(20),
    supabase.rpc('is_admin'),
    supabase.rpc('my_agreement_credits')
  ]);

  const sub = (subRes.data ?? null) as MySubscription | null;
  const cfg = (cfgRes.data ?? null) as PublicConfig | null;
  const pcfg = (cfgRes.data ?? null) as PaystackConfigExtras | null;
  const extras = (subRes.data ?? {}) as PaystackBillingExtras;
  const cardPlan = extras.paystack ?? null;
  const cardPayments = extras.paystack_payments ?? [];
  const requests = (reqRes.data ?? []) as MyRequestRow[];
  const isAdmin = adminRes.data === true;
  const credits = ((creditsRes.data ?? { balance: 0, granted: 0, spent: 0 }) as AgreementCredits);
  const setupError = subRes.error ?? cfgRes.error ?? null;
  const ready = Boolean(sub && cfg && !setupError);
  const showCard = ready && pcfg?.paystack_enabled === true && Boolean(pcfg.ngn_prices);

  const tz = profile.timezone;
  const active = agreements.filter((a) => ACTIVE_STATUSES.includes(a.status)).length;
  const trialUsed = agreements.length;
  const planId = sub?.effective_plan ?? 'free';
  const plan = PLAN_CONFIG[planId];
  const activeLimit = sub?.limits.active_agreements ?? plan.activeAgreements;
  // Over the active limit only blocks creation when there is no purchased credit to spend.
  const over = active > activeLimit && credits.balance <= 0;
  const preselect = isPaidPlan(searchParams.plan) ? searchParams.plan : sub?.current?.plan ?? 'pro';
  const trialLimit = trialAgreementsFromConfig(cfgRes.data, PLAN_CONFIG.free.activeAgreements);

  // Prices shown here are the naira prices Paystack actually charges (kobo), from the
  // subscription config, falling back to the official ₦14,000 / ₦36,000. cfg.prices is the
  // old USD display config and is no longer used for what customers see or pay.
  const ngn = ngnPricesFromConfig(cfgRes.data);
  const price = (id: 'free' | 'pro' | 'premium') => (id === 'free' ? 0 : ngn[id]);

  // Per-agreement quantity (1–5) from the page address. The price is the saved
  // per-agreement price from the subscription config (default ₦2,500 each).
  const qtyRaw = Number(searchParams.qty);
  const qty = Number.isInteger(qtyRaw) && qtyRaw >= 1 && qtyRaw <= 5 ? qtyRaw : 1;
  const perAgreementMinor = perAgreementNgnFromConfig(cfgRes.data, PER_AGREEMENT_NGN_MINOR);
  const perAgreementTotalMinor = perAgreementMinor * qty;

  const stateLabel = sub?.state === 'active' ? 'Active' : sub?.state === 'expired' ? 'Expired' : 'Trial';
  const stateCls = sub?.state === 'expired' ? 'bg-warn-bg text-warn' : 'bg-ok-bg text-ok';
  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl">Billing</h1>
          <p className="mt-1 text-sm text-muted">Your plan, payments and history — prices in naira, paid by card through Paystack.</p>
        </div>
        {isAdmin ? (
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/admin/subscriptions#settings" className="btn-secondary"><ShieldCheck size={16} aria-hidden="true" /> Update prices</Link>
            <Link href="/dashboard/admin/subscriptions#requests" className="btn-secondary">Manage requests</Link>
          </div>
        ) : null}
      </div>

      <Notice error={searchParams.error} ok={searchParams.ok} />
      {setupError ? <Notice error={subscriptionErrorCopy(setupError)} /> : null}

      <section className="card" aria-label="Current plan">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm text-muted">Current plan</p><p className="text-2xl font-semibold text-navy">{plan.name}</p></div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${stateCls}`}>{stateLabel}</span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-line bg-page p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Price</p>
            <p className="mt-1 text-xl font-bold text-navy">{planId === 'free' ? '₦0' : nairaShort(price(planId))}<span className="text-sm font-medium text-muted">{planId === 'free' ? '' : '/month'}</span></p>
            {planId === 'free' ? <p className="text-xs text-muted">{trialLimit} trial agreements in total</p> : <p className="text-xs text-muted">Billed in naira</p>}
          </div>
          <div className="rounded-2xl border border-line bg-page p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{sub?.current ? 'Paid access until' : 'Access until'}</p>
            <p className="mt-1 text-base font-bold text-navy">
              {sub?.current ? formatDateTime(sub.current.expires_at, tz) : cardPlan?.current_period_end ? formatDateTime(cardPlan.current_period_end, tz) : planId === 'free' ? 'Not applicable' : 'Managed outside this page'}
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-page p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Type</p>
            <p className="mt-1 text-base font-bold text-navy">{sub?.current ? (sub.current.kind === 'complimentary' ? 'Complimentary' : 'Paid') : cardPlan ? 'Paid by card (Paystack)' : planId === 'free' ? 'Trial' : 'Other'}</p>
          </div>
          <div className="rounded-2xl border border-line bg-page p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Active agreements</p>
            <p className="mt-1 text-xl font-bold text-navy">{active} <span className="text-sm font-medium text-muted">of {activeLimit}</span></p>
          </div>
        </div>
        {planId === 'free' ? (
          <p className="mt-3 text-sm text-navy">Trial: you have used {trialUsed} of {trialLimit} trial agreements. {trialUsed >= trialLimit ? <>Your trial is used up — choose Pro, Premium, or {nairaShort(perAgreementMinor)} per agreement to create more agreements.</> : trialUsed === trialLimit - 1 ? <>One trial agreement left — after it, choose Pro, Premium, or {nairaShort(perAgreementMinor)} per agreement.</> : <>After your {trialLimit} trial agreements, choose Pro, Premium, or {nairaShort(perAgreementMinor)} per agreement.</>}</p>
        ) : null}
        {sub?.state === 'expired' && sub.last_expired_at ? (
          <p className="mt-3 text-sm text-warn">Your paid plan ended on {formatDateTime(sub.last_expired_at, tz)}. Your trial is used up. Your records are kept. Choose Pro, Premium, or {nairaShort(perAgreementMinor)} per agreement to create more agreements.</p>
        ) : null}

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={activeLimit} aria-valuenow={Math.min(active, activeLimit)} aria-label="Active agreements used">
          <div className={`h-full rounded-full ${over ? 'bg-bad' : 'bg-brand'}`} style={{ width: `${Math.min(100, (active / Math.max(1, activeLimit)) * 100)}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">Active agreements are drafts, awaiting approval or approved. Completed, declined, expired and cancelled agreements stay in your history and do not count toward the active limit. A purchased agreement credit lets you create one more agreement after your trial is used up. Saved templates: {sub?.limits.saved_templates ?? '-'}.</p>
        {over ? <p role="alert" className="mt-3 text-sm text-bad">You are over this plan&apos;s limit. Nothing was deleted, but you cannot create new agreements until you are under it.</p> : null}

        {sub?.latest_request?.status === 'pending' ? (
          <p role="status" className="mt-4 rounded-lg border border-warn/30 bg-warn-bg p-3 text-sm text-warn">Your {planLabel(sub.latest_request.plan)} request is waiting for review.</p>
        ) : null}
      </section>

      <section aria-label="Plans" className="space-y-3">
        <div>
          <h2 className="text-lg">Plans</h2>
          <p className="text-sm text-muted">Trial is ₦0 for {trialLimit} agreements. Pro is ₦14,000 and Premium is ₦36,000 per month. Prices are in naira. Or pay {nairaShort(perAgreementMinor)} per agreement.</p>
        </div>
        <PricingPlans
          mode="billing"
          currentPlan={planId}
          prices={{ free: price('free'), pro: price('pro'), premium: price('premium') }}
          limits={{ free: cfg?.limits?.free?.active_agreements, pro: cfg?.limits?.pro?.active_agreements, premium: cfg?.limits?.premium?.active_agreements }}
        />
        <p className="text-xs text-muted">When a paid plan ends, your trial does not restart. Nothing is deleted. You can still view and finish agreements, but not create new ones until you choose Pro, Premium, or pay ₦2,500 per agreement.</p>
      </section>

      <section id="per-agreement" aria-label="Pay per agreement" className="card scroll-mt-20 space-y-3">
        <h2 className="text-lg">Pay per agreement</h2>
        <p className="text-sm text-muted">No subscription. One payment. One full agreement. Everything included.</p>
        <p className="text-sm text-navy">Agreement credits: <strong>{credits.balance}</strong> {credits.balance === 1 ? 'credit' : 'credits'} <span className="text-muted">— one credit creates one agreement after your trial is used up. Credits never expire.</span></p>
        <form method="get" action="/dashboard/billing#per-agreement" className="flex flex-wrap items-end gap-2">
          <div>
            <label htmlFor="qty" className="label">Agreements</label>
            <select id="qty" name="qty" defaultValue={qty} className="input">
              {[1, 2, 3, 4, 5].map((n) => (<option key={n} value={n}>{n}</option>))}
            </select>
          </div>
          <button className="btn-secondary">Update total</button>
        </form>
        <p className="text-sm text-navy">{qty} × agreement {nairaShort(perAgreementMinor)}</p>
        <p className="text-base font-bold text-navy">Total today {nairaShort(perAgreementTotalMinor)}</p>
        <form action={startPerAgreementCheckoutAction}>
          <input type="hidden" name="qty" value={qty} />
          <button type="submit" className="btn-primary w-full">Pay {nairaShort(perAgreementTotalMinor)} with card</button>
        </form>
        <p className="text-xs text-muted">Secure card payment through Paystack. Credits are added only after Paystack confirms the payment. Credits never expire.</p>
      </section>

      {showCard && pcfg?.ngn_prices ? (
        <PaystackCheckout
          ngnPrices={{ pro: price('pro'), premium: price('premium') }}
          preselect={preselect}
          blockedByManual={Boolean(sub?.current)}
          activePaystackPlan={cardPlan?.plan ?? null}
        />
      ) : null}

      <section className="card" aria-label="Your requests">
        <h2 className="text-lg">Your requests</h2>
        {requests.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No requests yet.</p>
        ) : (
          <>
          <p className="mt-2 text-sm text-muted">Past requests are shown for your records. New sales are by card through Paystack only.</p>
          <ul className="mt-3 divide-y divide-dashed divide-line">
            {requests.map((r) => (
              <li key={r.id} className="space-y-1 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-navy">{planLabel(r.requested_plan)}, {r.months} month{r.months === 1 ? '' : 's'}{r.expected_amount_minor != null ? ` - ${formatMinorSafe(r.expected_amount_minor, r.currency)}` : ''}</p>
                  <RequestBadge status={r.status} />
                </div>
                <p className="text-xs text-muted">Sent {formatDateTime(r.created_at, tz)}{r.reviewed_at ? `. Decided ${formatDateTime(r.reviewed_at, tz)}` : ''}. Payment transaction ID: {r.payment_reference || 'none'}</p>
                {r.status === 'rejected' && r.rejection_reason ? <p className="text-sm text-bad">Reason: {r.rejection_reason}</p> : null}
              </li>
            ))}
          </ul>
          </>
        )}
      </section>

      {cardPayments.length > 0 ? (
        <section className="card" aria-label="Card payments">
          <h2 className="text-lg">Card payments</h2>
          <ul className="mt-3 divide-y divide-dashed divide-line">
            {cardPayments.filter((p) => p.plan === 'pro' || p.plan === 'premium').map((p, i) => (
              <li key={`${p.paid_at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">{planLabel(p.plan)} — paid by card (Paystack)</p>
                  <p className="text-xs text-muted">Paid {formatDateTime(p.paid_at, tz)}. Covers {formatDateTime(p.period_start, tz)} to {formatDateTime(p.period_end, tz)}</p>
                </div>
                <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Paid</span>
              </li>
            ))}
            {cardPayments.filter((p) => p.plan === 'per_agreement').map((p, i) => (
              <li key={`credit-${p.paid_at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">Agreement credit — paid by card (Paystack)</p>
                  <p className="text-xs text-muted">Paid {formatDateTime(p.paid_at, tz)} · {formatMinorSafe(p.amount_minor, p.currency)}. Credits never expire.</p>
                </div>
                <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Paid</span>
              </li>
            ))}
            {cardPayments.filter((p) => (p.plan as string) === 'deposit').map((p, i) => (
              <li key={`deposit-${p.paid_at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">Client deposit — paid by card (Paystack)</p>
                  <p className="text-xs text-muted">Paid {formatDateTime(p.paid_at, tz)} · {formatMinorSafe(p.amount_minor, p.currency)}. This is your client&apos;s money for their agreement, not a plan payment.</p>
                </div>
                <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Paid</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {cardPayments.length === 0 && (!sub || sub.history.length === 0) ? (
        <section className="card" aria-label="Payments">
          <h2 className="text-lg">Payments</h2>
          <p className="mt-2 text-sm text-muted">No payments yet. Your receipts will appear here.</p>
        </section>
      ) : null}

      {sub && sub.history.length > 0 ? (
        <section className="card" aria-label="Subscription history">
          <h2 className="text-lg">Subscription history</h2>
          <ul className="mt-3 divide-y divide-dashed divide-line">
            {sub.history.map((h, i) => (
              <li key={`${h.starts_at}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-semibold text-navy">{planLabel(h.plan)} {h.kind === 'complimentary' ? '(complimentary)' : ''}</p>
                  <p className="text-xs text-muted">{formatDateTime(h.starts_at, tz)} to {formatDateTime(h.expires_at, tz)}{h.kind === 'payment' ? `. Paid ${formatMinorSafe(h.amount_minor, h.currency)}` : ''}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${h.status === 'cancelled' ? 'bg-bad-bg text-bad' : new Date(h.expires_at) > new Date() ? 'bg-ok-bg text-ok' : 'bg-slate-100 text-slate-700'}`}>
                  {h.status === 'cancelled' ? 'Cancelled' : new Date(h.expires_at) > new Date() ? 'Active' : 'Ended'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-sm text-muted">Need help? <Link href="/contact" className="font-semibold text-brand">Contact {SITE.company}</Link>. Account ID: <code className="break-all text-xs">{user.id}</code></p>
    </div>
  );
}
