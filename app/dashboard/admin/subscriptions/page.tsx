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
