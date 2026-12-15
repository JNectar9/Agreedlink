import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarClock, CreditCard, MessageCircle, Settings, Users, Wallet, Bell, TrendingUp } from 'lucide-react';
import { requireSession } from '@/lib/data';
import { formatDateTime } from '@/lib/time';
import { whatsappLink } from '@/lib/site';
import { RevenueChart } from '@/components/RevenueChart';
import { parseDashboard, parseRange } from '@/lib/admin-dashboard';
import { formatMinorSafe, minorToInputString, type CurrencyCode } from '@/lib/money';
import { nairaShort, ngnPricesFromConfig } from '@/lib/pricing-format';
import { PLAN_CONFIG, EXTRA_REVISION_NGN_MINOR, PER_AGREEMENT_NGN_MINOR } from '@/lib/plans';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { isUuid, planLabel, subscriptionErrorCopy, type PaidPlan, type PublicConfig, type RequestStatus } from '@/lib/subscriptions';
import {
  approveRequestAction, cancelSubscriptionAction, grantComplimentaryAction, rejectRequestAction, renewSubscriptionAction, updateConfigAction, updateWhatsAppConfigAction
} from './actions';

export const metadata = { title: 'Admin: subscriptions' };

const BASE = '/dashboard/admin/subscriptions';
const FILTERS = ['pending', 'approved', 'rejected', 'all'] as const;
type Filter = (typeof FILTERS)[number];

type AdminRequest = {
  id: string; user_id: string; name: string; email: string; plan: PaidPlan; months: number; expected_amount_minor: number | null; currency: string;
  payment_reference: string; customer_notes: string; status: RequestStatus; rejection_reason: string | null; admin_notes: string | null;
  created_at: string; reviewed_at: string | null;
};
type AdminSub = {
  id: string; plan: PaidPlan; kind: 'payment' | 'complimentary'; amount_minor: number; currency: string; payment_reference: string | null; starts_at: string;
  expires_at: string; status: 'active' | 'cancelled'; admin_notes: string | null; cancelled_at: string | null; cancel_reason: string | null;
};

const BADGE: Record<RequestStatus, string> = { pending: 'bg-warn-bg text-warn', approved: 'bg-ok-bg text-ok', rejected: 'bg-bad-bg text-bad' };

function back(status: Filter, user?: string, range: 6 | 12 = 6) {
  const q = new URLSearchParams();
  if (status !== 'pending') q.set('status', status);
  if (user) q.set('user', user);
  if (range !== 6) q.set('range', String(range));
  const s = q.toString();
  return s ? `${BASE}?${s}` : BASE;
}

export default async function AdminSubscriptionsPage({ searchParams }: { searchParams: { status?: string; user?: string; range?: string; focus?: string; act?: string; error?: string; ok?: string } }) {
  const { supabase, profile } = await requireSession();
  // Secure access: the existing is_admin() function decides. Everyone else gets a normal "not found" page.
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) notFound();

  const tz = profile.timezone;
  const status: Filter = (FILTERS as readonly string[]).includes(searchParams.status ?? '') ? (searchParams.status as Filter) : 'pending';
  const userId = isUuid(searchParams.user) ? searchParams.user : undefined;
  const range = parseRange(searchParams.range);
  const focusId = isUuid(searchParams.focus) ? searchParams.focus : undefined;
  const focusAct = searchParams.act === 'reject' ? 'reject' : 'approve';
  const here = back(status, userId, range);

  const [dashRes, pendingRes, reqRes, cfgRes, subsRes] = await Promise.all([
    supabase.rpc('admin_subscription_dashboard', { p_months: range }),
    supabase.rpc('admin_list_requests', { p_status: 'pending' }),
    status === 'pending' ? Promise.resolve(null) : supabase.rpc('admin_list_requests', { p_status: status }),
    supabase.rpc('subscription_public_config'),
    userId ? supabase.rpc('admin_user_subscriptions', { p_user: userId }) : Promise.resolve({ data: null, error: null })
  ]);
  const pendingAll = (pendingRes.data ?? []) as AdminRequest[];
  const requests = (status === 'pending' ? pendingAll : ((reqRes?.data ?? []) as AdminRequest[]));
  // Generated payment references (AGL-...). Looked up separately so this page keeps working before the migration is run.
  const refIds = Array.from(new Set([...pendingAll, ...requests].map((r) => r.id)));
  const refRes = refIds.length > 0 ? await supabase.rpc('admin_request_references', { p_ids: refIds }) : null;
  const refs = ((refRes && !refRes.error ? refRes.data : null) ?? {}) as Record<string, string>;
  const stats = parseDashboard(dashRes.data);
  const statsMissing = dashRes.error?.code === 'PGRST202' || dashRes.error?.code === '42883';
  // Newest first for the compact panel.
  const pendingPanel = [...pendingAll].reverse().slice(0, 5);
  const cfg = (cfgRes.data ?? null) as PublicConfig | null;
  const ngn = ngnPricesFromConfig(cfgRes.data);
  const subs = (subsRes.data ?? []) as AdminSub[];
  const loadError = pendingRes.error ?? reqRes?.error ?? cfgRes.error ?? subsRes.error ?? null;
  const now = Date.now();
  const hasActive = subs.some((s) => s.status === 'active' && new Date(s.expires_at).getTime() > now);
  const whatsappConnected = cfg?.whatsapp_enabled === true && Boolean(cfg?.whatsapp_phone_number_id);

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Subscriptions, revenue and requests — new sales in naira, paid by card through Paystack. Older payments in US dollars are labelled historic below.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/admin/affiliates" className="btn-primary"><Users size={16} aria-hidden="true" /> Affiliates</Link>
          <Link href="/dashboard/admin/updates" className="btn-secondary">Platform updates</Link>
          <Link href="/dashboard/billing" className="btn-secondary"><ArrowLeft size={16} aria-hidden="true" /> Back to billing</Link>
        </div>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />
      {loadError ? <Notice error={subscriptionErrorCopy(loadError)} /> : null}
      {statsMissing ? <Notice error="The dashboard figures need the migration 20261102_admin_subscription_dashboard.sql. Run it in Supabase; everything else on this page still works." /> : dashRes.error ? <Notice error={subscriptionErrorCopy(dashRes.error)} /> : null}

      {stats ? (
        <>
          <p className="-mt-3 text-sm text-muted">Overview of your AgreedLink subscriptions. Figures are live from the database, updated {formatDateTime(stats.generatedAt || new Date().toISOString(), tz)}.</p>

          <section aria-label="Key figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-navy"><Users size={18} aria-hidden="true" /> Total users</div>
              <p className="mt-2 text-3xl font-bold text-navy">{stats.usersTotal.toLocaleString('en-US')}</p>
              <p className="text-xs text-ok">+{stats.usersThisMonth.toLocaleString('en-US')} this month</p>
              <div className="mt-3 border-t border-blue-100 pt-3">
                <p className="text-xs text-muted">Active subscribers</p>
                <p className="text-2xl font-bold text-navy">{(stats.subscribersPro + stats.subscribersPremium).toLocaleString('en-US')}</p>
                <p className="text-xs text-muted">Pro: {stats.subscribersPro} | Premium: {stats.subscribersPremium}{stats.subscribersComplimentary ? ` | Complimentary: ${stats.subscribersComplimentary}` : ''}</p>
              </div>
            </div>
            <div className="rounded-2xl border border-green-100 bg-green-50 p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-navy"><Wallet size={18} aria-hidden="true" /> Total revenue (lifetime) — naira</div>
              <p className="mt-2 text-3xl font-bold text-navy">{formatMinorSafe(stats.revenueLifetimeMinor, stats.currency)}</p>
              <p className="mt-3 border-t border-green-100 pt-3 text-xs text-muted">
                Card {formatMinorSafe(stats.revenueCardLifetimeMinor, stats.currency)} | Past manual payments {formatMinorSafe(stats.revenueBankLifetimeMinor, stats.currency)}. Complimentary grants are not counted. Earlier payments in US dollars (historic): {formatMinorSafe(stats.revenueUsdLifetimeMinor, 'USD')}. The naira and dollar totals are separate and are never added together or converted.
              </p>
            </div>
            <div className="rounded-2xl border border-purple-100 bg-purple-50 p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-navy"><TrendingUp size={18} aria-hidden="true" /> This month revenue</div>
              <p className="mt-2 text-3xl font-bold text-navy">{formatMinorSafe(stats.revenueMonthMinor, stats.currency)}</p>
              <div className="mt-3 border-t border-purple-100 pt-3">
                <p className="text-xs text-muted">Pending expected</p>
                <p className="text-2xl font-bold text-warn">{formatMinorSafe(stats.pendingExpectedMinor, stats.currency)}</p>
                <p className="text-xs text-muted">From {stats.requestsPending} request{stats.requestsPending === 1 ? '' : 's'} waiting for review</p>
                <p className="mt-2 text-xs text-muted">The dashboard does not split this month&apos;s revenue or pending amounts by currency yet, so no US-dollar figure is shown here. See the naira lifetime total in the card beside this one.</p>
              </div>
            </div>
            <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5">
              <div className="flex items-center gap-2 text-sm font-medium text-navy"><Bell size={18} aria-hidden="true" /> Requests overview</div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <Link href={`${back('pending', userId, range)}#requests`} className="rounded-lg p-1 hover:bg-white/60"><p className="text-2xl font-bold text-navy">{stats.requestsPending}</p><p className="text-xs font-medium text-warn">Pending</p></Link>
                <Link href={`${back('approved', userId, range)}#requests`} className="rounded-lg p-1 hover:bg-white/60"><p className="text-2xl font-bold text-navy">{stats.requestsApproved}</p><p className="text-xs font-medium text-ok">Approved</p></Link>
                <Link href={`${back('rejected', userId, range)}#requests`} className="rounded-lg p-1 hover:bg-white/60"><p className="text-2xl font-bold text-navy">{stats.requestsRejected}</p><p className="text-xs font-medium text-bad">Rejected</p></Link>
                <Link href="/dashboard/admin/affiliates" className="btn-secondary">Affiliates</Link>
              </div>
              <div className="mt-3 flex items-center gap-2 border-t border-amber-100 pt-3 text-sm text-navy"><CalendarClock size={16} aria-hidden="true" /> Expiring in 7 days <strong className="ml-auto text-xl text-brand">{stats.expiring7d}</strong></div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-3">
            <section className="card lg:col-span-2" aria-label="Revenue trend">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg">Revenue trend</h2>
                <div className="flex gap-1 text-sm" role="group" aria-label="Chart range">
                  {([6, 12] as const).map((m) => (
                    <Link key={m} href={back(status, userId, m)} aria-current={m === range ? 'true' : undefined}
                      className={`rounded-full px-3 py-1.5 font-medium ${m === range ? 'bg-brand text-white' : 'border border-line bg-white text-navy'}`}>Last {m} months</Link>
                  ))}
                </div>
              </div>
              <div className="mt-3"><RevenueChart trend={stats.trend} currency={stats.currency} /></div>
              <p className="mt-2 text-xs text-muted">Revenue trend — naira. US-dollar sales are not included in this chart yet.</p>
            </section>
            <section className="card" aria-label="Quick actions">
              <h2 className="text-lg">Quick actions</h2>
              <div className="mt-3 grid grid-cols-2 gap-3 text-sm font-semibold text-navy">
                <Link href="#manage" className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><CreditCard size={20} className="text-brand" aria-hidden="true" /> Manage subscriptions</Link>
                <Link href="#settings" className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><Settings size={20} className="text-ok" aria-hidden="true" /> Update settings</Link>
                <Link href={`${back('pending', userId, range)}#requests`} className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><Bell size={20} className="text-warn" aria-hidden="true" /> Review requests</Link>
                <a href={whatsappLink('Hello, I need help with AgreedLink.')} target="_blank" rel="noopener noreferrer" className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><MessageCircle size={20} className="text-brand" aria-hidden="true" /> Contact support</a>
              </div>
            </section>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card" aria-label="Recent approved payments">
              <div className="flex items-center justify-between gap-2"><h2 className="text-lg">Recent approved payments</h2><Link href={`${back('approved', userId, range)}#requests`} className="text-sm font-semibold text-brand">View all</Link></div>
              {stats.recentPayments.length === 0 ? <p className="mt-3 text-sm text-muted">No payments recorded yet.</p> : (
                <ul className="mt-2 divide-y divide-line">
                  {stats.recentPayments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3 text-sm">
                      <div className="min-w-0"><p className="truncate font-medium text-navy">{p.email}</p><p className="text-xs text-muted">{formatDateTime(p.approvedAt, tz)}{p.status === 'cancelled' ? ' (cancelled)' : ''}</p></div>
                      <div className="text-right"><p className="font-semibold text-navy">{formatMinorSafe(p.amountMinor, p.currency)}</p><p className="text-xs text-muted">{planLabel(p.plan)}, {p.months} month{p.months === 1 ? '' : 's'}, {p.source === 'card' ? 'card' : 'past manual payment'}</p></div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="card" aria-label="Pending subscription requests">
              <div className="flex items-center justify-between gap-2"><h2 className="text-lg">Pending subscription requests</h2><Link href={`${back('pending', userId, range)}#requests`} className="text-sm font-semibold text-brand">View all</Link></div>
              {pendingPanel.length === 0 ? <p className="mt-3 text-sm text-muted">Nothing is waiting for review.</p> : (
                <ul className="mt-2 divide-y divide-line">
                  {pendingPanel.map((r) => (
                    <li key={r.id} className="space-y-2 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0"><p className="truncate font-medium text-navy">{r.email}</p><p className="text-xs text-muted">{formatDateTime(r.created_at, tz)}</p>{refs[r.id] ? <p className="break-all text-xs font-semibold text-brand">{refs[r.id]}</p> : null}</div>
                        <div className="text-right"><p className="font-semibold text-navy">{r.expected_amount_minor != null ? formatMinorSafe(r.expected_amount_minor, r.currency) : '-'}</p><p className="text-xs text-muted">{planLabel(r.plan)}, {r.months} month{r.months === 1 ? '' : 's'}</p></div>
                      </div>
                      <div className="flex gap-2">
                        <Link href={`${BASE}?focus=${r.id}&act=approve#req-${r.id}`} className="inline-flex min-h-[40px] items-center rounded-lg bg-ok px-4 text-xs font-semibold text-white">Approve</Link>
                        <Link href={`${BASE}?focus=${r.id}&act=reject#req-${r.id}`} className="inline-flex min-h-[40px] items-center rounded-lg border border-bad/30 bg-bad-bg px-4 text-xs font-semibold text-bad">Reject</Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}

      <section id="settings" className="scroll-mt-4 overflow-hidden rounded-2xl border border-line bg-white shadow-sm" aria-label="Update prices">
        <div className="bg-navy p-5 text-white sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/70">Admin only</p>
          <h2 className="mt-1 text-xl font-bold text-white">Update prices</h2>
          <p className="mt-1 text-sm text-white/80">Naira · Paystack. Customers see the new price immediately.</p>
        </div>
        <form action={updateConfigAction} className="space-y-5 p-5 sm:p-6">
          <input type="hidden" name="back" value={here} />
          <input type="hidden" name="payment_instructions" defaultValue={cfg?.payment_instructions ?? ''} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ngn_pro" className="label">Pro · per month (₦)</label>
              <input id="ngn_pro" name="ngn_pro" inputMode="decimal" required defaultValue={minorToInputString(ngn.pro, 'NGN')} className="input" />
            </div>
            <div>
              <label htmlFor="ngn_premium" className="label">Premium · per month (₦)</label>
              <input id="ngn_premium" name="ngn_premium" inputMode="decimal" required defaultValue={minorToInputString(ngn.premium, 'NGN')} className="input" />
            </div>
            <div>
              <label htmlFor="ngn_per_agreement" className="label">Per agreement · one-time, no subscription (₦)</label>
              <input id="ngn_per_agreement" name="ngn_per_agreement" inputMode="decimal" required defaultValue={minorToInputString(cfg?.per_agreement_ngn ?? PER_AGREEMENT_NGN_MINOR, 'NGN')} className="input" />
            </div>
            <div>
              <label htmlFor="trial_agreements" className="label">Trial · free agreements, total</label>
              <input id="trial_agreements" name="trial_agreements" inputMode="numeric" required defaultValue={String(cfg?.trial_agreements ?? PLAN_CONFIG.free.activeAgreements)} className="input" />
            </div>
            <div>
              <label htmlFor="ngn_extra_revision" className="label">Extra revision fee · per revision, naira (₦)</label>
              <input id="ngn_extra_revision" name="ngn_extra_revision" inputMode="decimal" required defaultValue={minorToInputString(cfg?.extra_revision_ngn ?? EXTRA_REVISION_NGN_MINOR, 'NGN')} className="input" />
            </div>
          </div>
          <p className="hint">The prices customers see and pay by card through Paystack, in naira. New prices apply to new payments only. Trial is the number of free agreements in total, ever. The extra revision fee is added to a change&apos;s new total when it uses a revision beyond the included count (naira agreements only).</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="support_email" className="label">Support email</label>
              <input id="support_email" name="support_email" type="email" maxLength={254} defaultValue={cfg?.support_email ?? ''} className="input" />
            </div>
            <div>
              <label htmlFor="support_whatsapp" className="label">Support WhatsApp</label>
              <input id="support_whatsapp" name="support_whatsapp" type="tel" maxLength={30} defaultValue={cfg?.support_whatsapp ?? ''} className="input" />
              <p className="hint">With country code, for example +234...</p>
            </div>
          </div>
          <SubmitButton pendingText="Saving..." className="w-full sm:w-auto">Save prices</SubmitButton>
          <p className="text-xs text-muted">Showing the current live prices.</p>
        </form>
        <div className="border-t border-line bg-page p-5 sm:p-6">
          <h3 className="text-base font-semibold text-navy">What customers see</h3>
          <ul className="mt-3 space-y-1.5 text-sm text-navy">
            <li className="flex justify-between gap-2"><span>Trial</span><strong>₦0 · {cfg?.trial_agreements ?? PLAN_CONFIG.free.activeAgreements} agreements</strong></li>
            <li className="flex justify-between gap-2"><span>Pro</span><strong>{nairaShort(ngn.pro)}/month</strong></li>
            <li className="flex justify-between gap-2"><span>Premium</span><strong>{nairaShort(ngn.premium)}/month</strong></li>
            <li className="flex justify-between gap-2"><span>Per agreement</span><strong>{nairaShort(cfg?.per_agreement_ngn ?? PER_AGREEMENT_NGN_MINOR)}</strong></li>
            <li className="flex justify-between gap-2"><span>Extra revision</span><strong>{nairaShort(cfg?.extra_revision_ngn ?? EXTRA_REVISION_NGN_MINOR)}</strong></li>
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/" className="btn-secondary">View homepage</Link>
            <Link href="/dashboard/admin/affiliates" className="btn-secondary"><Users size={16} aria-hidden="true" /> Affiliate applications</Link>
            <Link href="/dashboard/billing" className="btn-secondary">Billing page</Link>
          </div>
        </div>
        <div className="border-t border-line bg-page p-5 sm:p-6">
          <h3 className="text-base font-semibold text-navy">WhatsApp notifications</h3>
          <p className="mt-1 text-sm text-muted">
            {whatsappConnected
              ? 'Connected'
              : 'Not connected — add your WhatsApp Business phone number ID and access token in Vercel, then switch this on.'}
          </p>
          <form action={updateWhatsAppConfigAction} className="mt-3 space-y-3">
            <input type="hidden" name="back" value={here} />
            <label htmlFor="whatsapp_enabled" className="flex cursor-pointer items-start gap-2 text-sm text-navy">
              <input id="whatsapp_enabled" name="whatsapp_enabled" type="checkbox" defaultChecked={cfg?.whatsapp_enabled === true} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1769FF]" />
              <span>Send WhatsApp notifications</span>
            </label>
            <div>
              <label htmlFor="whatsapp_phone_number_id" className="label">WhatsApp Business phone number ID</label>
              <input id="whatsapp_phone_number_id" name="whatsapp_phone_number_id" inputMode="numeric" maxLength={100} autoComplete="off" defaultValue={cfg?.whatsapp_phone_number_id ?? ''} className="input" />
              <p className="hint">Digits only. Find it in Meta Business Suite under your WhatsApp Business number.</p>
            </div>
            <p className="hint">The access token is not entered here. Add WHATSAPP_ACCESS_TOKEN in Vercel env vars.</p>
            <SubmitButton pendingText="Saving..." className="w-full sm:w-auto">Save WhatsApp settings</SubmitButton>
          </form>
        </div>
      </section>

      <section id="requests" className="scroll-mt-4 space-y-3" aria-label="Requests">
        <p className="text-sm text-muted">Requests from before card-only sales are shown for record-keeping. New sales are by card through Paystack only.</p>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-2 text-lg">Requests</h2>
          {FILTERS.map((f) => (
            <Link key={f} href={`${back(f, userId, range)}#requests`} aria-current={f === status ? 'page' : undefined}
              className={`rounded-full px-3 py-1.5 text-sm font-medium capitalize ${f === status ? 'bg-brand text-white' : 'border border-line bg-white text-navy'}`}>{f}</Link>
          ))}
        </div>
        {requests.length === 0 ? <p className="card text-sm text-muted">No {status === 'all' ? '' : `${status} `}requests.</p> : null}
        {requests.map((r) => (
          <article key={r.id} id={`req-${r.id}`} className="card scroll-mt-4 space-y-3 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-navy">{r.name || 'Unnamed'} <span className="font-normal text-muted">{r.email}</span></p>
                <p className="text-navy">{planLabel(r.plan)}, {r.months} month{r.months === 1 ? '' : 's'}{r.expected_amount_minor != null ? `, expected ${formatMinorSafe(r.expected_amount_minor, r.currency)}` : ''}</p>
              </div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${BADGE[r.status]}`}>{r.status}</span>
            </div>
            <dl className="grid gap-1 text-xs text-muted sm:grid-cols-2">
              <div className="sm:col-span-2">Payment reference (AgreedLink): <strong className="break-all text-base text-navy">{refs[r.id] ?? 'none (older request)'}</strong></div>
              <div>Payment transaction ID: <span className="break-all text-ink">{r.payment_reference || 'none given'}</span></div>
              <div>Sent: {formatDateTime(r.created_at, tz)}</div>
              {r.reviewed_at ? <div>Decided: {formatDateTime(r.reviewed_at, tz)}</div> : null}
              {r.customer_notes ? <div className="sm:col-span-2">Subscriber note: <span className="whitespace-pre-wrap text-ink">{r.customer_notes}</span></div> : null}
              {r.rejection_reason ? <div className="sm:col-span-2">Rejection reason: <span className="text-ink">{r.rejection_reason}</span></div> : null}
              {r.admin_notes ? <div className="sm:col-span-2">Admin note: <span className="text-ink">{r.admin_notes}</span></div> : null}
            </dl>

            {r.status === 'pending' ? (
              <div className="grid gap-3 lg:grid-cols-2">
                <details className="rounded-xl border border-line p-3" open={focusId === r.id && focusAct === 'approve'}>
                  <summary className="cursor-pointer font-semibold text-navy">Approve</summary>
                  <form action={approveRequestAction} className="mt-3 space-y-3">
                    <input type="hidden" name="back" value={here} />
                    <input type="hidden" name="request_id" value={r.id} />
                    <input type="hidden" name="currency" value={r.currency} />
                    <p className="hint">Confirm you received the payment first, and check it shows the payment reference above. Each payment transaction ID can be used once.</p>
                    <div><label htmlFor={`ref-${r.id}`} className="label">Payment transaction ID</label><input id={`ref-${r.id}`} name="payment_reference" defaultValue={r.payment_reference} minLength={3} maxLength={120} required className="input" /></div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label htmlFor={`amt-${r.id}`} className="label">Amount received ({r.currency})</label><input id={`amt-${r.id}`} name="amount" inputMode="decimal" defaultValue={r.expected_amount_minor != null ? minorToInputString(r.expected_amount_minor, r.currency as CurrencyCode) : ''} className="input" /></div>
                      <div><label htmlFor={`mo-${r.id}`} className="label">Months</label><input id={`mo-${r.id}`} name="months" type="number" min={1} max={12} defaultValue={r.months} className="input" /></div>
                    </div>
                    <div><label htmlFor={`note-${r.id}`} className="label">Admin note (optional)</label><input id={`note-${r.id}`} name="notes" maxLength={1000} className="input" /></div>
                    <SubmitButton pendingText="Approving..." className="w-full">Approve request</SubmitButton>
                  </form>
                </details>
                <details className="rounded-xl border border-line p-3" open={focusId === r.id && focusAct === 'reject'}>
                  <summary className="cursor-pointer font-semibold text-bad">Reject</summary>
                  <form action={rejectRequestAction} className="mt-3 space-y-3">
                    <input type="hidden" name="back" value={here} />
                    <input type="hidden" name="request_id" value={r.id} />
                    <div><label htmlFor={`why-${r.id}`} className="label">Reason (the subscriber will see this)</label><input id={`why-${r.id}`} name="reason" required minLength={3} maxLength={500} className="input" /></div>
                    <SubmitButton variant="danger" pendingText="Rejecting..." className="w-full">Reject request</SubmitButton>
                  </form>
                </details>
              </div>
            ) : null}
            <Link href={`${back(status, r.user_id, range)}#manage`} className="inline-block font-semibold text-brand">Manage this account&apos;s subscription</Link>
          </article>
        ))}
      </section>

      <section id="manage" className="card scroll-mt-4 space-y-4" aria-label="Manage an account subscription">
        <h2 className="text-lg">Manage an account subscription</h2>
        <form method="get" action={BASE} className="flex flex-wrap items-end gap-2">
          {status !== 'pending' ? <input type="hidden" name="status" value={status} /> : null}
          <div className="min-w-0 flex-1">
            <label htmlFor="user" className="label">Account ID</label>
            <input id="user" name="user" defaultValue={userId ?? ''} placeholder="Paste an account ID, or use a request above" className="input" autoComplete="off" />
            <p className="hint">Subscribers can copy their account ID from the bottom of their Billing page.</p>
          </div>
          <button className="btn-secondary">Open</button>
        </form>
        {searchParams.user && !userId ? <p role="alert" className="text-sm text-bad">That is not a valid account ID.</p> : null}

        {userId ? (
          <div className="space-y-4">
            <p className="break-all text-xs text-muted">Account {userId}</p>
            {subs.length === 0 ? <p className="text-sm text-muted">No past subscriptions for this account yet.</p> : (
              <ul className="divide-y divide-line">
                {subs.map((s) => {
                  const live = s.status === 'active' && new Date(s.expires_at).getTime() > now;
                  return (
                    <li key={s.id} className="space-y-2 py-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-navy">{planLabel(s.plan)}{s.kind === 'complimentary' ? ' (complimentary)' : ` - ${formatMinorSafe(s.amount_minor, s.currency || 'NGN')}`}</p>
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${s.status === 'cancelled' ? 'bg-bad-bg text-bad' : live ? 'bg-ok-bg text-ok' : 'bg-slate-100 text-slate-700'}`}>{s.status === 'cancelled' ? 'Cancelled' : live ? 'Active or queued' : 'Ended'}</span>
                      </div>
                      <p className="text-xs text-muted">{formatDateTime(s.starts_at, tz)} to {formatDateTime(s.expires_at, tz)}{s.payment_reference ? `. Reference: ${s.payment_reference}` : ''}{s.admin_notes ? `. Note: ${s.admin_notes}` : ''}{s.cancel_reason ? `. Cancelled: ${s.cancel_reason}` : ''}</p>
                      {live ? (
                        <details className="rounded-xl border border-line p-3">
                          <summary className="cursor-pointer font-semibold text-bad">Cancel subscription</summary>
                          <form action={cancelSubscriptionAction} className="mt-3 space-y-3">
                            <input type="hidden" name="back" value={here} />
                            <input type="hidden" name="subscription_id" value={s.id} />
                            <p className="hint">Cancels the current period and any renewal already queued. The customer returns to Trial (used up) at once. History is kept.</p>
                            <div><label htmlFor={`cr-${s.id}`} className="label">Reason</label><input id={`cr-${s.id}`} name="reason" required minLength={3} maxLength={500} className="input" /></div>
                            <SubmitButton variant="danger" pendingText="Cancelling..." className="w-full">Cancel subscription</SubmitButton>
                          </form>
                        </details>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="grid gap-3 lg:grid-cols-2">
              {subs.length > 0 && subs[0].status === 'active' ? (
                <details className="rounded-xl border border-line p-3">
                  <summary className="cursor-pointer font-semibold text-navy">Renew ({planLabel(subs[0].plan)})</summary>
                  <form action={renewSubscriptionAction} className="mt-3 space-y-3">
                    <input type="hidden" name="back" value={here} />
                    <input type="hidden" name="subscription_id" value={subs[0].id} />
                    <p className="hint">Add paid time after the current period. Needs a new, unused payment reference.</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label htmlFor="rn-months" className="label">Months</label><input id="rn-months" name="months" type="number" min={1} max={12} defaultValue={1} required className="input" /></div>
                      <div><label htmlFor="rn-amount" className="label">Amount (₦)</label><input id="rn-amount" name="amount" inputMode="decimal" required defaultValue={minorToInputString(ngn[subs[0].plan], 'NGN')} className="input" /></div>
                    </div>
                    <div><label htmlFor="rn-ref" className="label">Payment reference</label><input id="rn-ref" name="payment_reference" required minLength={3} maxLength={120} className="input" /></div>
                    <div><label htmlFor="rn-note" className="label">Admin note (optional)</label><input id="rn-note" name="notes" maxLength={1000} className="input" /></div>
                    <SubmitButton pendingText="Renewing..." className="w-full">Renew subscription</SubmitButton>
                  </form>
                </details>
              ) : null}
              <details className="rounded-xl border border-line p-3" open={subs.length === 0}>
                <summary className="cursor-pointer font-semibold text-navy">Grant complimentary access</summary>
                <form action={grantComplimentaryAction} className="mt-3 space-y-3">
                  <input type="hidden" name="back" value={here} />
                  <input type="hidden" name="user_id" value={userId} />
                  <p className="hint">Complimentary access, labelled complimentary in the history.{hasActive ? ' This account has an active plan, so only the same plan can be added.' : ''}</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div><label htmlFor="gr-plan" className="label">Plan</label><select id="gr-plan" name="plan" defaultValue="pro" className="input"><option value="pro">Pro</option><option value="premium">Premium</option></select></div>
                    <div><label htmlFor="gr-months" className="label">Months</label><input id="gr-months" name="months" type="number" min={1} max={12} defaultValue={1} required className="input" /></div>
                  </div>
                  <div><label htmlFor="gr-reason" className="label">Reason</label><input id="gr-reason" name="reason" required minLength={3} maxLength={1000} className="input" /></div>
                  <SubmitButton pendingText="Granting..." className="w-full">Grant access</SubmitButton>
                </form>
              </details>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
