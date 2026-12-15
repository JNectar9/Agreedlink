import Link from 'next/link';
import { BellOff } from 'lucide-react';
import { requireSession } from '@/lib/data';
import { formatDateTime } from '@/lib/time';
import { sortNewestFirst, tagPlanUpdates, type NoteRow } from '@/lib/plan-status';
import { SubmitButton } from '@/components/SubmitButton';
import { CurrentPlanLine } from '@/components/CurrentPlanLine';
import { markNotificationsReadAction } from '../actions';

export const metadata = { title: 'Notifications' };

/** Filter groups for the ?type= query param. Types not listed here only show under All. */
const FILTERS = {
  all: { label: 'All', types: null as string[] | null },
  progress: { label: 'Progress', types: ['progress_update', 'deadline'] },
  payments: { label: 'Payments', types: ['deposit', 'balance_due', 'payment', 'subscription'] },
  affiliate: { label: 'Affiliate', types: ['affiliate_click', 'affiliate_signup', 'affiliate_payment'] },
  platform: { label: 'Platform', types: ['platform_update'] }
} as const;
type FilterKey = keyof typeof FILTERS;
const FILTER_KEYS = Object.keys(FILTERS) as FilterKey[];

/** One short WhatsApp status line for a notification, from its outbox row. No phone numbers. */
function whatsappLine(status: string | undefined): string | null {
  if (!status) return null;
  if (status === 'sent') return 'WhatsApp: sent';
  if (status === 'failed') return 'WhatsApp: failed — in-app notification kept';
  return 'WhatsApp: pending — will send once WhatsApp is connected';
}

export default async function NotificationsPage({ searchParams }: { searchParams: { type?: string } }) {
  const { supabase, user, profile } = await requireSession();
  const filterKey: FilterKey = (FILTER_KEYS as readonly string[]).includes(searchParams.type ?? '') ? (searchParams.type as FilterKey) : 'all';
  const { data } = await supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50);
  const notes = sortNewestFirst((data ?? []) as NoteRow[]);
  const tags = tagPlanUpdates(notes);
  const unread = notes.filter((n) => !n.read_at).length;
  const types = FILTERS[filterKey].types;
  const shown = types ? notes.filter((n) => (types as readonly string[]).includes(String(n.type ?? '').toLowerCase())) : notes;

  // WhatsApp delivery for this user's notifications, matched by agreement.
  // The outbox table arrives with the notification migration; until then the query
  // fails and no status line is shown. Only the newest row per agreement is used.
  const outboxRes = await supabase.from('whatsapp_outbox').select('agreement_id, status, created_at').eq('recipient_id', user.id).order('created_at', { ascending: false }).limit(200);
  const waByAgreement = new Map<string, string>();
  for (const row of (outboxRes.data ?? []) as { agreement_id: string | null; status: string }[]) {
    if (row.agreement_id && !waByAgreement.has(row.agreement_id)) waByAgreement.set(row.agreement_id, row.status);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl sm:text-3xl">Notifications</h1>
        {unread > 0 ? (
          <form action={markNotificationsReadAction}>
            <input type="hidden" name="to" value="/dashboard/notifications" />
            <SubmitButton variant="secondary">Mark all as read</SubmitButton>
          </form>
        ) : null}
      </div>

      <section className="card space-y-1" aria-label="Current plan">
        <CurrentPlanLine />
        <p className="text-xs text-muted">This is your plan right now. The updates below are history, newest first.</p>
      </section>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter notifications">
        {FILTER_KEYS.map((key) => (
          <Link key={key} href={key === 'all' ? '/dashboard/notifications' : `/dashboard/notifications?type=${key}`} aria-current={key === filterKey ? 'true' : undefined}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${key === filterKey ? 'bg-brand text-white' : 'border border-line bg-white text-navy'}`}>{FILTERS[key].label}</Link>
        ))}
      </div>

      {notes.length === 0 ? (
        <div className="card text-center">
          <BellOff className="mx-auto text-brand" size={36} aria-hidden="true" />
          <p className="mt-3 font-semibold text-navy">No notifications yet</p>
          <p className="mt-1 text-sm text-muted">You will see approvals, declines, and questions from your customers here.</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="card text-center">
          <BellOff className="mx-auto text-brand" size={36} aria-hidden="true" />
          <p className="mt-3 font-semibold text-navy">No {FILTERS[filterKey].label.toLowerCase()} notifications yet</p>
          <p className="mt-1 text-sm text-muted">Try another filter, or check back later.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((n) => {
            const tag = tags.get(n.id);
            const wa = n.agreement_id ? whatsappLine(waByAgreement.get(n.agreement_id)) : null;
            return (
              <li key={n.id}>
                <Link href={n.agreement_id ? `/dashboard/agreements/${n.agreement_id}` : '/dashboard'} className={`card block !p-4 hover:border-brand ${n.read_at ? '' : 'border-brand/40 bg-brand-soft/40'} ${tag === 'history' ? 'opacity-80' : ''}`}>
                  {tag ? (
                    <span className={`mb-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${tag === 'latest' ? 'bg-ok-bg text-ok' : 'bg-slate-100 text-slate-700'}`}>
                      {tag === 'latest' ? 'Latest plan update' : 'Earlier update (history)'}
                    </span>
                  ) : null}
                  <p className="flex items-center gap-2 font-semibold text-navy">{!n.read_at ? <span className="h-2 w-2 shrink-0 rounded-full bg-brand" aria-label="Unread" /> : null}{n.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{n.body}</p>
                  <p className="mt-1 text-xs text-muted">{formatDateTime(n.created_at, profile.timezone)}</p>
                  {wa ? <p className="mt-1 text-xs text-muted">{wa}</p> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
