import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, CalendarClock, CreditCard, Mail, Settings, Users, Wallet, Bell, TrendingUp } from 'lucide-react';
import { requireSession } from '@/lib/data';
import { formatDateTime } from '@/lib/time';
import { SITE } from '@/lib/site';
import { RevenueChart } from '@/components/RevenueChart';
import { parseDashboard, parseRange } from '@/lib/admin-dashboard';
import { formatMinorSafe, minorToInputString, type CurrencyCode } from '@/lib/money';
import { ngnPricesFromConfig } from '@/lib/pricing-format';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { isUuid, planLabel, subscriptionErrorCopy, usd, type PaidPlan, type PublicConfig, type RequestStatus } from '@/lib/subscriptions';
import {
  approveRequestAction, cancelSubscriptionAction, grantComplimentaryAction, rejectRequestAction, renewSubscriptionAction, updateConfigAction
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
  id: string; plan: PaidPlan; kind: 'payment' | 'complimentary'; amount_minor: number; payment_reference: string | null; starts_at: string;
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
  const refIds = Array.from(new Set([...pendingAll, ...requests].map((r) => r.id)));
  const refRes = refIds.length > 0 ? await supabase.rpc('admin_request_references', { p_ids: refIds }) : null;
  const refs = ((refRes && !refRes.error ? refRes.data : null) ?? {}) as Record<string, string>;
  const stats = parseDashboard(dashRes.data);
  const statsMissing = dashRes.error?.code === 'PGRST202' || dashRes.error?.code === '42883';
  const pendingPanel = [...pendingAll].reverse().slice(0, 5);
  const cfg = (cfgRes.data ?? null) as PublicConfig | null;
  const ngn = ngnPricesFromConfig(cfgRes.data);
  const subs = (subsRes.data ?? []) as AdminSub[];
  const loadError = pendingRes.error ?? reqRes?.error ?? cfgRes.error ?? subsRes.error ?? null;
  const now = Date.now();
  const hasActive = subs.some((s) => s.status === 'active' && new Date(s.expires_at).getTime() > now);

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-muted">Subscriptions, revenue and requests — prices in US dollars, paid by card through Paystack.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/dashboard/admin/affiliates" className="btn-primary"><Users size={16} aria-hidden="true" /> Affiliates</Link>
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
        <div className="flex items-center gap-2 text-sm font-medium text-navy"><Wallet size={18} aria-hidden="true" /> Total revenue (lifetime)</div>
        <p className="mt-2 text-3xl font-bold text-navy">{formatMinorSafe(stats.revenueLifetimeMinor, stats.currency)}</p>
        <p className="mt-3 border-t border-green-100 pt-3 text-xs text-muted">
          Card {formatMinorSafe(stats.revenueCardLifetimeMinor, stats.currency)} | Past manual payments {formatMinorSafe(stats.revenueBankLifetimeMinor, stats.currency)}. Complimentary grants are not counted.
          {stats.revenueUsdLifetimeMinor > 0 ? ` Earlier payments recorded in dollars, not included above: ${formatMinorSafe(stats.revenueUsdLifetimeMinor, 'USD')}.` : ''}
        </p>
      </div>
      <div className="rounded-2xl border border-purple-100 bg-purple-50 p-5">
        <div className="flex items-center gap-2 text-sm font-medium text-navy"><TrendingUp size={18} aria-hidden="true" /> This month revenue</div>
        <p className="mt-2 text-3xl font-bold text-navy">{formatMinorSafe(stats.revenueMonthMinor, stats.currency)}</p>
        <div className="mt-3 border-t border-purple-100 pt-3">
          <p className="text-xs text-muted">Pending expected</p>
          <p className="text-2xl font-bold text-warn">{formatMinorSafe(stats.pendingExpectedMinor, stats.currency)}</p>
          <p className="text-xs text-muted">From {stats.requestsPending} request{stats.requestsPending === 1 ? '' : 's'} waiting for review</p>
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
      </section>
      <section className="card" aria-label="Quick actions">
        <h2 className="text-lg">Quick actions</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 text-sm font-semibold text-navy">
          <Link href="#manage" className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><CreditCard size={20} className="text-brand" aria-hidden="true" /> Manage subscriptions</Link>
          <Link href="#settings" className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><Settings size={20} className="text-ok" aria-hidden="true" /> Update settings</Link>
          <Link href={`${back('pending', userId, range)}#requests`} className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><Bell size={20} className="text-warn" aria-hidden="true" /> Review requests</Link>
          <a href={`mailto:${cfg?.support_email?.trim() || SITE.email}`} className="flex min-h-[72px] flex-col items-start justify-center gap-1 rounded-xl border border-line p-3 hover:bg-brand-soft"><Mail size={20} className="text-brand" aria-hidden="true" /> Contact support</a>
        </div>
      </section>
    </div>
