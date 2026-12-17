import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '@/lib/supabase/server';
import { StatusBadge } from '@/components/StatusBadge';
import { changeStatusLabel } from '@/components/ChangeHistory';
import { describeIdentity } from '@/lib/identity';
import { formatDeltaMinor, formatMinorSafe } from '@/lib/money';
import { formatDateTime, formatPlainDate } from '@/lib/time';
import { pricingLabel, type Terms } from '@/lib/terms';
import { balanceDueLabel, depositMinorFor, financialTermsOf } from '@/lib/flexible-payments';
import type { DisplayStatus } from '@/lib/data';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Version = { version: number; created_at: string; approved_at: string | null; approved_by_name: string | null; auth_method: string | null; verified_email: string | null; email_matches_customer: boolean | null; terms: Terms };
type Change = { id: string; status: string; description: string; reason: string; price_delta_minor: number; extra_revision_fee_minor?: number; new_amount_minor: number; new_delivery_date: string; created_at: string; decided_at: string | null; decided_by_name: string | null; auth_method: string | null; verified_email: string | null; email_matches_customer: boolean | null };

export default async function PortalAgreementPage({ params }: { params: { id: string } }) {
  if (!UUID.test(params.id)) notFound();
  const supabase = createClient();
  const { data } = await supabase.rpc('portal_agreement', { p_agreement: params.id });
  if (!data) notFound();
  const { data: profile } = await supabase.from('profiles').select('timezone').maybeSingle();
  const tz = profile?.timezone ?? 'Africa/Lagos';
  // WhatsApp opt-in for this claimed client, from their own profile row. The column
  // arrives with the notification migration; if it is missing the query fails and
  // the prompt below is shown, which is the safe side.
  const { data: optInRow } = await supabase.from('profiles').select('whatsapp_opt_in').maybeSingle();
  const whatsappOptedIn = (optInRow as { whatsapp_opt_in?: boolean } | null)?.whatsapp_opt_in === true;
  const a = data as { project_name: string; status: string; currency: string; amount_minor: number; delivery_date: string; version: number; terms: Terms; versions: Version[]; changes: Change[]; business: { name: string; email: string | null; phone: string | null; website: string | null; address: string | null }; deposit?: { amount_minor: number; currency: string; paid_at: string } | null; refund?: { amount_minor: number; currency: string; status: string; refunded_at: string | null } | null; progress?: { body: string; percent: number; created_at: string }[]; progress_percent?: number; revisions_used?: number };
  const open = a.changes.some((c) => c.status === 'pending' || c.status === 'clarification_requested');
  const t = a.terms;
  const contact = [a.business.email, a.business.phone, a.business.website, a.business.address].filter(Boolean).join(' · ');
  const revisionsUsed = a.revisions_used ?? 0;
  const revisionsLeft = Math.max(0, t.included_revisions - revisionsUsed);
  const revisionsExtra = Math.max(0, revisionsUsed - t.included_revisions);
  const fin = financialTermsOf(t);
  const depositMinor = depositMinorFor(a.amount_minor, fin.depositPercent);
  const progressPercent = a.progress_percent ?? 0;
  const progressUpdates = a.progress ?? [];

  return (
    <div className="space-y-5">
      <Link href="/portal" className="inline-flex items-center gap-1 text-sm font-medium text-brand"><ArrowLeft size={16} aria-hidden="true" /> All agreements</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><h1 className="text-2xl sm:text-3xl">{a.project_name}</h1><p className="text-muted">From {a.business.name}</p>{contact ? <p className="break-words text-xs text-muted">{contact}</p> : null}</div>
        <StatusBadge status={(a.status === 'approved' && open ? 'changes_pending' : a.status) as DisplayStatus} />
      </div>

      <section className="card" aria-label="Current terms">
        <h2 className="text-lg">Current terms (version {a.version})</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="font-medium text-navy">Total price</dt><dd>{formatMinorSafe(a.amount_minor, a.currency)}</dd></div>
          <div><dt className="font-medium text-navy">Delivery date</dt><dd>{formatPlainDate(a.delivery_date)}</dd></div>
          <div><dt className="font-medium text-navy">Included revisions</dt><dd>{t.included_revisions}</dd></div>
          <div><dt className="font-medium text-navy">Extra work</dt><dd>{pricingLabel(t)}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Description</dt><dd className="whitespace-pre-wrap">{t.description}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Deliverables</dt><dd className="whitespace-pre-wrap">{t.deliverables}</dd></div>
          {t.excluded_work ? <div className="sm:col-span-2"><dt className="font-medium text-navy">Work not included</dt><dd className="whitespace-pre-wrap">{t.excluded_work}</dd></div> : null}
        </dl>
        <p className="mt-3 text-sm text-muted">Revisions: {revisionsLeft} of {t.included_revisions} left ({revisionsUsed} used){revisionsExtra > 0 ? ` · ${revisionsExtra} extra beyond what is included` : ''}.</p>
      </section>

      <section className="card" aria-label="Deposit">
        <h2 className="text-lg">Deposit</h2>
        {a.deposit ? (
          <p className="mt-2 text-sm">Deposit paid: <span className="font-semibold text-navy">{formatMinorSafe(a.deposit.amount_minor, a.deposit.currency)}</span> on {formatDateTime(a.deposit.paid_at, tz)}. {balanceDueLabel(fin.balanceDueTrigger, fin.balanceDueDate, a.delivery_date)}: <span className="font-semibold text-navy">{formatMinorSafe(a.amount_minor - a.deposit.amount_minor, a.currency)}</span>.</p>
        ) : (
          <p className="mt-2 text-sm text-muted">Deposit due ({fin.depositPercent}%): {formatMinorSafe(depositMinor, a.currency)}. {balanceDueLabel(fin.balanceDueTrigger, fin.balanceDueDate, a.delivery_date)}: {formatMinorSafe(a.amount_minor - depositMinor, a.currency)}. Use the private link the business sent you to pay the deposit by card.</p>
        )}
      </section>

      <section className="card" aria-label="Work progress">
        <h2 className="text-lg">Work progress</h2>
        <div className="mt-3">
          <div className="flex items-center justify-between text-sm"><span className="font-medium text-navy">Work progress</span><span className="text-muted">{progressPercent}%</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} aria-label="Work progress">
            <div className="h-full rounded-full bg-brand" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
        {progressUpdates.length > 0 ? (
          <ol className="mt-4 space-y-3 border-l-2 border-line pl-4">
            {progressUpdates.map((u, i) => (
              <li key={`${u.created_at}-${i}`} className="text-sm">
                <p className="font-semibold text-navy">{u.percent}%</p>
                <p className="whitespace-pre-wrap">{u.body}</p>
                <p className="text-xs text-muted">{formatDateTime(u.created_at, tz)}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-muted">No progress updates yet.</p>
        )}
        {!whatsappOptedIn ? (
          <p className="mt-3 text-sm text-muted">Want progress updates on WhatsApp? Turn it on in <Link href="/dashboard/settings" className="font-semibold text-brand">Settings</Link>.</p>
        ) : null}
      </section>

      <section className="card" aria-label="Version history">
        <h2 className="text-lg">Version history</h2>
        <ul className="mt-3 space-y-3 text-sm">
          {a.versions.map((v) => {
            const id = describeIdentity({ auth_method: v.auth_method, verified_email: v.verified_email, email_matches_customer: v.email_matches_customer });
            return (
              <li key={v.version} className="rounded-xl border border-line p-3">
                <p className="font-semibold text-navy">Version {v.version}: {formatMinorSafe(v.terms.amount_minor, a.currency)}, due {formatPlainDate(v.terms.delivery_date)}</p>
                <p className="text-muted">{v.approved_at ? `Approved by ${v.approved_by_name} on ${formatDateTime(v.approved_at, tz)}. ${id.label}: ${id.detail}` : 'Not approved.'}</p>
              </li>
            );
          })}
        </ul>
      </section>

      {a.refund ? (
        <p className="text-sm">{a.refund.status === 'refunded' ? `Deposit refunded: ${formatMinorSafe(a.refund.amount_minor, a.refund.currency)} was sent back to the card it was paid with.` : a.refund.status === 'failed' ? 'Refund failed — contact the sender on WhatsApp so they can refund it manually in Paystack.' : `Deposit refund on its way: ${formatMinorSafe(a.refund.amount_minor, a.refund.currency)} is being sent back to the card it was paid with.`}</p>
      ) : null}
      {a.changes.length > 0 ? (
        <section className="card" aria-label="Change requests">
          <h2 className="text-lg">Change requests</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {a.changes.map((c) => (
              <li key={c.id} className="rounded-xl border border-line p-3">
                <p className="font-semibold text-navy">{changeStatusLabel(c.status)}: {c.description}</p>
                <p className="text-muted">{formatDeltaMinor(c.price_delta_minor, a.currency)} · new total {formatMinorSafe(c.new_amount_minor, a.currency)} · deadline {formatPlainDate(c.new_delivery_date)}</p>
                {(c.extra_revision_fee_minor ?? 0) > 0 ? <p className="text-muted">Includes an extra revision fee of {formatMinorSafe(c.extra_revision_fee_minor as number, a.currency)}, added to the new total.</p> : null}
                <p className="text-xs text-muted">Proposed {formatDateTime(c.created_at, tz)}{c.decided_at ? `. Decided by ${c.decided_by_name} on ${formatDateTime(c.decided_at, tz)}. ${describeIdentity({ auth_method: c.auth_method, verified_email: c.verified_email, email_matches_customer: c.email_matches_customer }).label}.` : ''}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <p className="text-sm text-muted">To approve or reject a change, use the private link {a.business.name} sent you. This page is for viewing your records.</p>
    </div>
  );
}
