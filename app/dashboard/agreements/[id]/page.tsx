import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, FileText, History, Image as ImageIcon, MessageSquare, RefreshCw, ShieldCheck, ShieldOff, TrendingUp } from 'lucide-react';
import { requireSession, displayStatus, OPEN_CHANGE, type AgreementRow, type ChangeRow } from '@/lib/data';
import { customerUrl } from '@/lib/links';
import { compareTerms, priceDifference, pricingLabel, type Terms } from '@/lib/terms';
import { formatMinorSafe } from '@/lib/money';
import { MAX_FILES_PER_AGREEMENT, parseLimits, toAttachment, type Attachment } from '@/lib/attachments';
import { fileKind } from '@/lib/attachment-visibility';
import { randomUUID } from 'node:crypto';
import { EXTRA_REVISION_NGN_MINOR } from '@/lib/plans';
import { describeIdentity } from '@/lib/identity';
import { buildChangeShareMessage } from '@/lib/share-change';
import { compromisedChain, maskPhone, proofEventLabel, type ProofRecord } from '@/lib/proof';
import { proofHashShort } from '@/lib/proof-pdf';
import { ChangeCalculator } from '@/components/ChangeCalculator';
import { ChangeHistory } from '@/components/ChangeHistory';
import { PictureGallery, type GalleryPicture } from '@/components/ImageLightbox';
import { AttachmentUploader } from '@/components/AttachmentUploader';
import { buildWhatsAppLink, isValidWhatsAppNumber, toWhatsAppDigits } from '@/lib/site';
import { formatDateTime, formatPlainDate } from '@/lib/time';
import { en } from '@/messages/en';
import { StatusBadge } from '@/components/StatusBadge';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { ShareButtons } from '@/components/ShareButtons';
import { AgreementTools } from '@/components/AgreementTools';
import { ShareReview } from '@/components/ShareReview';
import { ComparisonTable } from '@/components/ComparisonTable';
import {
  acceptSettlementAction, cancelAgreementAction, completeAgreementAction, declineCancellationRequestAction, postProgressUpdateAction, proposeChangeAction, proposeSettlementAction, raiseDisputeAction, regenerateLinkAction, rejectSettlementAction, resolveDisputeAction, reverifyProofAction, retryDepositRefundAction, revokeLinkAction, withdrawChangeAction
} from '../../actions';
import { balanceDueState, cancellationTermsLabel, depositMinorFor, DISPUTE_REASONS, disputeReasonLabel, financialTermsOf, suggestedRefund, type DisputeRow, type SettlementRow } from '@/lib/flexible-payments';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type EventRow = { id: number; event_type: string; actor_name: string | null; source_label: string; message: string | null; version_number: number | null; created_at: string };
type MessageRow = { id: string; body: string; author_name: string; created_at: string };
type DepositRow = { amount_minor: number; currency: string; paid_at: string };
type RefundRow = { amount_minor: number; currency: string; status: string; error: string | null; processed_at: string | null };
type ProgressRow = { id: string; body: string; percent: number; created_at: string };

/** Propose a settlement figure: refund, work done and expenses, with the message behind the figure. Amounts are typed in the agreement's currency. */
function OwnerSettlementForm({ agreementId, currency, depositPaidMinor, totalMinor, progressPercent, title }: {
  agreementId: string;
  currency: string;
  depositPaidMinor: number;
  totalMinor: number;
  progressPercent: number;
  title: string;
}) {
  const workMinor = Math.round(totalMinor * progressPercent / 100);
  const suggested = suggestedRefund(depositPaidMinor, workMinor, 0);
  return (
    <form action={proposeSettlementAction.bind(null, agreementId)} className="mt-3 space-y-3 border-t border-line pt-3">
      <p className="text-sm font-semibold text-navy">{title}</p>
      <p className="text-sm text-muted">A fair starting point: deposit minus work done minus expenses. Suggested refund: {formatMinorSafe(suggested, currency)}.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label htmlFor="o-refund" className="label">Refund</label><input id="o-refund" name="refund" inputMode="decimal" required placeholder="0.00" defaultValue={(suggested / 100).toString()} className="input" /></div>
        <div><label htmlFor="o-work" className="label">Work done</label><input id="o-work" name="work" inputMode="decimal" required placeholder="0.00" defaultValue={(workMinor / 100).toString()} className="input" /></div>
        <div><label htmlFor="o-expenses" className="label">Expenses</label><input id="o-expenses" name="expenses" inputMode="decimal" required placeholder="0.00" defaultValue="0" className="input" /></div>
      </div>
      <div><label htmlFor="o-message" className="label">Message</label><textarea id="o-message" name="message" rows={2} maxLength={2000} required className="input" placeholder="Why this figure is fair." /></div>
      <SubmitButton>Propose this settlement</SubmitButton>
    </form>
  );
}

export default async function AgreementPage({ params, searchParams }: { params: { id: string }; searchParams: { error?: string; ok?: string } }) {
  if (!UUID.test(params.id)) notFound();
  const { supabase, profile } = await requireSession();
  const { data: row } = await supabase.from('agreements').select('*').eq('id', params.id).maybeSingle();
  if (!row) notFound();
  const a = row as AgreementRow;

  const [versionsRes, changesRes, eventsRes, linkRes, approvalsRes, messagesRes, attachmentsRes, limitsRes, depositRes, progressRes, refundRes, proofRes, customerRes, settlementsRes, disputesRes, balanceRes] = await Promise.all([
    supabase.from('agreement_versions').select('version_number, terms, change_request_id').eq('agreement_id', a.id),
    supabase.from('change_requests').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_events').select('*').eq('agreement_id', a.id).order('id', { ascending: false }),
    supabase.from('share_links').select('*').eq('agreement_id', a.id).is('revoked_at', null).maybeSingle(),
    supabase.from('version_approvals').select('*').eq('agreement_id', a.id),
    supabase.from('customer_messages').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_attachments').select('id, file_name, mime_type, size_bytes, created_at, customer_visible, storage_path').eq('agreement_id', a.id).eq('status', 'ready').order('created_at', { ascending: false }),
    supabase.rpc('my_attachment_limits'),
    supabase.from('agreement_deposits').select('amount_minor, currency, paid_at').eq('agreement_id', a.id).maybeSingle(),
    supabase.from('agreement_progress_updates').select('id, body, percent, created_at').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_deposit_refunds').select('amount_minor, currency, status, error, processed_at').eq('agreement_id', a.id).maybeSingle(),
    // The proof table arrives with migration 20261122; before it runs this
    // query fails and the proof section shows no records, never an error page.
    supabase.from('proof_records').select('*').eq('agreement_id', a.id).order('id', { ascending: true }),
    // The linked customer's phone, for the direct wa.me send buttons below.
    // A missing customer or number simply hides the buttons.
    supabase.from('customers').select('phone').eq('id', a.customer_id ?? '00000000-0000-0000-0000-000000000000').maybeSingle(),
    // Settlement thread, disputes and the paid balance. These tables arrive
    // with migration 20261124; before it runs these queries fail and the
    // settlement section shows nothing, never an error page.
    supabase.from('agreement_settlements').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_disputes').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_balance_payments').select('amount_minor, currency, paid_at').eq('agreement_id', a.id).maybeSingle()
  ]);

  const current = (versionsRes.data ?? []).find((v) => v.version_number === a.current_version)?.terms as Terms | undefined;
  if (!current) notFound();
  const original = ((versionsRes.data ?? []).find((v) => v.version_number === 1)?.terms ?? current) as Terms;
  const versionByChange: Record<string, number> = {};
  for (const v of versionsRes.data ?? []) if (v.change_request_id) versionByChange[v.change_request_id as string] = v.version_number as number;
  const changes = (changesRes.data ?? []) as ChangeRow[];
  const open = changes.find((c) => OPEN_CHANGE.includes(c.status));
  const events = (eventsRes.data ?? []) as EventRow[];
  const messages = (messagesRes.data ?? []) as MessageRow[];
  const approval = (approvalsRes.data ?? []).find((p) => p.version_number === a.current_version);
  const link = linkRes.data;
  const built = link ? customerUrl(link.token_ciphertext) : null;
  const tz = profile.timezone;
  const shown = displayStatus(a.status, Boolean(open));
  const creatorName = profile.business_name || profile.display_name || 'I';
  // The customer's WhatsApp number, for the direct wa.me send buttons. Works
  // with no WhatsApp Business setup: the chat opens in the freelancer's own
  // WhatsApp. The buttons only show when a usable number is stored.
  const customerPhoneDigits = (() => {
    const digits = toWhatsAppDigits(String((customerRes.data as { phone?: string } | null)?.phone ?? ''));
    return isValidWhatsAppNumber(digits) ? digits : null;
  })();
  const money = (m: number) => formatMinorSafe(m, a.currency);

  // Summary strip. The deposit is depositPercent of the total; the balance is
  // the rest, due when the agreed trigger is met. The paid deposit comes from
  // the agreement_deposits table, written only by the server after Paystack
  // verifies the payment. "Not paid yet" is shown until then.
  // The balance card shows the AGREED balance (total minus the agreed
  // deposit), like the customer page does — not total minus what has been
  // paid. Before the deposit is paid, total-minus-paid would count the
  // deposit itself as "due on completion", which is wrong: the deposit is
  // due now, the balance is due on completion.
  const deposit = (depositRes.data ?? null) as DepositRow | null;
  const refund = (refundRes.data ?? null) as RefundRow | null;
  const fin = financialTermsOf(current);
  const depositMinor = depositMinorFor(a.current_amount_minor, fin.depositPercent);
  const depositPaidMinor = deposit ? deposit.amount_minor : 0;
  const balancePaidMinor = (balanceRes.data as DepositRow | null)?.amount_minor ?? 0;
  const balanceMinor = a.current_amount_minor - depositMinor;
  const balanceDueMinor = Math.max(0, balanceMinor - balancePaidMinor);
  const due = balanceDueState({
    status: a.status,
    totalMinor: a.current_amount_minor,
    depositPaidMinor,
    balancePaidMinor,
    trigger: fin.balanceDueTrigger,
    dueDate: fin.balanceDueDate,
    deliveryDate: a.current_delivery_date
  });
  const settlements = ((settlementsRes.data ?? []) as SettlementRow[]);
  const settlement = settlements[0] ?? null;
  const settlementOpen = settlement !== null && (settlement.status === 'open' || settlement.status === 'disputed');
  const disputes = ((disputesRes.data ?? []) as DisputeRow[]);
  const dispute = disputes[0] ?? null;
  const disputeOpen = dispute !== null && dispute.status === 'open';
  // Revisions used is the STORED counter (migration 20261112), incremented when a
  // change is approved — not derived from the change list on this page.
  const revisionsUsed = a.revisions_used ?? 0;
  const revisionsLeft = Math.max(0, current.included_revisions - revisionsUsed);
  const revisionsExtra = Math.max(0, revisionsUsed - current.included_revisions);
  // Work progress: the latest posted update, or 0% when there are none.
  const progressUpdates = (progressRes.data ?? []) as ProgressRow[];
  const progressPercent = progressUpdates.length > 0 ? progressUpdates[0].percent : 0;
  const canPostProgress = a.status === 'approved' || a.status === 'completed';

  // Verified proof: the hash-chained ledger for this agreement. The chain is
  // recomputed on every load, so the status shown here is always fresh.
  const proofRecords = (proofRes.data ?? []) as ProofRecord[];
  const chain = compromisedChain(proofRecords);

  // Pictures: same query as the attachments page. Private files are loaded here (owner view) but are
  // never counted as visible to the client.
  const attachRows = (attachmentsRes.data ?? []) as (Record<string, unknown> & { storage_path: string })[];
  const attachItems = attachRows.map((r) => ({ file: toAttachment(r), path: r.storage_path })).filter((x): x is { file: Attachment; path: string } => x.file !== null);
  const imagePaths = attachItems.filter((x) => fileKind(x.file.mimeType) === 'image').map((x) => x.path);
  const signed = imagePaths.length > 0 ? await supabase.storage.from('attachments').createSignedUrls(imagePaths, 600) : null;
  const thumb = new Map<string, string>((signed?.data ?? []).map((s) => [s.path ?? '', s.signedUrl] as [string, string]));
  const pictures: GalleryPicture[] = attachItems.filter((x) => fileKind(x.file.mimeType) === 'image').map((x) => ({
    id: x.file.id, fileName: x.file.fileName, mimeType: x.file.mimeType, sizeBytes: x.file.sizeBytes, createdAt: x.file.createdAt,
    customerVisible: x.file.customerVisible, viewUrl: `/dashboard/attachments/${x.file.id}/download?inline=1`,
    downloadUrl: `/dashboard/attachments/${x.file.id}/download`, thumbUrl: thumb.get(x.path) ?? null
  }));
  const otherFilesCount = attachItems.length - pictures.length;
  const limits = parseLimits(limitsRes.data);
  const slotsLeft = Math.max(0, MAX_FILES_PER_AGREEMENT - attachItems.length);
  const canUpload = Boolean(limits && limits.maxFileBytes > 0 && slotsLeft > 0);

  return (
    <div className="space-y-6">
      <Link href="/dashboard" className="inline-flex items-center gap-1 text-sm font-medium text-brand"><ArrowLeft size={16} aria-hidden="true" /> All agreements</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl">{a.project_name}</h1>
          <p className="text-muted">For {a.client_name}</p>
          <p className="text-xs text-muted">Created {formatDateTime(a.created_at, tz)}</p>
        </div>
        <StatusBadge status={shown} />
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Agreement summary">
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Total</p><p className="mt-1 text-xl font-bold text-navy">{money(a.current_amount_minor)}</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Delivery</p><p className="mt-1 text-xl font-bold text-navy">{formatPlainDate(a.current_delivery_date)}</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Deposit ({fin.depositPercent}%)</p><p className="mt-1 text-xl font-bold text-navy">{money(depositMinor)}</p><p className="text-xs text-muted">{deposit ? `Paid ${money(deposit.amount_minor)} on ${formatDateTime(deposit.paid_at, tz)}` : 'Not paid yet'}</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">{due.label}</p><p className="mt-1 text-xl font-bold text-navy">{money(balanceDueMinor)}</p><p className="text-xs text-muted">{balancePaidMinor > 0 ? `Paid ${money(balancePaidMinor)}` : due.due ? 'Due now — the customer can pay from their link' : 'Not due yet'}</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Revisions left</p><p className="mt-1 text-xl font-bold text-navy">{revisionsLeft} of {current.included_revisions}</p><p className="text-xs text-muted">{revisionsUsed} used · live count{revisionsExtra > 0 ? ` · ${revisionsExtra} extra` : ''}</p></div>
      </section>
      {due.due && customerPhoneDigits && built ? (
        <p><a className="btn-secondary inline-flex items-center gap-2" target="_blank" rel="noopener noreferrer" href={buildWhatsAppLink(customerPhoneDigits, `Hi ${a.client_name}, the balance of ${money(balanceDueMinor)} for "${a.project_name}" is now due. Pay it here: ${built.url}`)}><MessageSquare size={16} aria-hidden="true" /> Remind customer on WhatsApp — balance due {money(balanceDueMinor)}</a></p>
      ) : null}
      <AgreementTools agreementId={a.id} />

      {refund ? (
        <section className={`card ${refund.status === 'refunded' ? 'border-ok/40 bg-ok-bg' : refund.status === 'failed' ? 'border-bad/40 bg-bad-bg' : 'border-warn/40 bg-warn-bg'}`} aria-label="Deposit refund">
          <h2 className="text-lg">Deposit refund</h2>
          {refund.status === 'refunded' ? (
            <p className="mt-1 text-sm">{formatMinorSafe(refund.amount_minor, refund.currency)} was refunded to the customer&apos;s card{refund.processed_at ? ` on ${formatDateTime(refund.processed_at, tz)}` : ''}.</p>
          ) : refund.status === 'failed' ? (
            <>
              <p className="mt-1 text-sm">Refund failed — do it manually in Paystack. The customer was told the same thing on their page.</p>
              <form action={retryDepositRefundAction.bind(null, a.id)} className="mt-3"><SubmitButton variant="secondary">Retry refund</SubmitButton></form>
            </>
          ) : (
            <p className="mt-1 text-sm">{formatMinorSafe(refund.amount_minor, refund.currency)} is being sent back to the customer&apos;s card. Paystack confirms it when it lands.</p>
          )}
        </section>
      ) : null}

      <section className="card" aria-labelledby="terms-h">
        <h2 id="terms-h" className="text-lg">Current terms (version {a.current_version})</h2>
        <p className="mt-1 text-sm text-muted">
          {approval
            ? `Approved by ${approval.approved_by_name} on ${formatDateTime(approval.approved_at, tz)}. ${describeIdentity(approval).label}: ${describeIdentity(approval).detail}`
            : a.status === 'awaiting_approval' ? 'Waiting for the customer to approve this version.' : 'This version has no recorded approval.'}
        </p>
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div><dt className="font-medium text-navy">Total price</dt><dd>{money(a.current_amount_minor)}{a.current_amount_minor !== a.original_amount_minor ? ` (originally ${money(a.original_amount_minor)})` : ''}</dd></div>
          <div><dt className="font-medium text-navy">Delivery date</dt><dd>{formatPlainDate(a.current_delivery_date)}</dd></div>
          <div><dt className="font-medium text-navy">Included revisions</dt><dd>{current.included_revisions}{current.revision_definition ? ` - ${current.revision_definition}` : ''}</dd></div>
          <div><dt className="font-medium text-navy">Extra work</dt><dd>{pricingLabel(current)}</dd></div>
          <div><dt className="font-medium text-navy">Deposit</dt><dd>{fin.depositPercent}% of the total ({money(depositMinor)})</dd></div>
          <div><dt className="font-medium text-navy">Balance due</dt><dd>{due.label}</dd></div>
          <div><dt className="font-medium text-navy">If cancelled</dt><dd>{cancellationTermsLabel(fin)}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Description</dt><dd className="whitespace-pre-wrap">{current.description}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Deliverables</dt><dd className="whitespace-pre-wrap">{current.deliverables}</dd></div>
          {current.excluded_work ? <div className="sm:col-span-2"><dt className="font-medium text-navy">Work not included</dt><dd className="whitespace-pre-wrap">{current.excluded_work}</dd></div> : null}
          {current.payment_terms_text ? <div className="sm:col-span-2"><dt className="font-medium text-navy">Payment terms (information only)</dt><dd className="whitespace-pre-wrap">{current.payment_terms_text}</dd></div> : null}
        </dl>
      </section>

      {(a.status === 'approved' || a.status === 'cancelled' || a.status === 'completed') && (deposit || settlement || dispute) ? (
        <section className="card" aria-labelledby="settlement-h">
          <h2 id="settlement-h" className="text-lg">Cancellation and settlement</h2>
          <p className="mt-1 text-sm text-muted">Agreed cancellation terms: {cancellationTermsLabel(fin)}. No refund moves until both sides agree the same figure.</p>
          {settlement && settlement.status === 'accepted' ? (
            <p className="mt-3 text-sm">Settlement agreed — refund {settlement.refund_minor !== null ? money(settlement.refund_minor) : '—'}. {refund ? (refund.status === 'refunded' ? 'Refunded to the customer’s card.' : refund.status === 'failed' ? 'Refund failed — do it manually in Paystack.' : 'Refund on its way.') : settlement.refund_minor === 0 ? 'No refund — the business keeps the deposit, as agreed.' : ''}</p>
          ) : settlementOpen && settlement.kind === 'request' ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm">The customer asked to cancel: “{settlement.message}”</p>
              <OwnerSettlementForm agreementId={a.id} currency={a.currency} depositPaidMinor={depositPaidMinor} totalMinor={a.current_amount_minor} progressPercent={progressPercent} title="Propose a refund figure" />
              <form action={declineCancellationRequestAction.bind(null, a.id, settlement.id)}><SubmitButton variant="secondary">Decline the request — the agreement continues</SubmitButton></form>
            </div>
          ) : settlementOpen && settlement.kind === 'proposal' && settlement.proposed_by === 'customer' ? (
            <div className="mt-3 space-y-3">
              <p className="text-sm">The customer proposed a settlement: refund <strong>{settlement.refund_minor !== null ? money(settlement.refund_minor) : '—'}</strong> (work {money(settlement.work_completed_minor)}, expenses {money(settlement.expenses_minor)}).</p>
              <p className="text-sm text-muted">“{settlement.message}”</p>
              {settlement.status === 'disputed' ? (
                <p className="rounded-xl bg-warn-bg p-3 text-sm text-warn">This proposal is frozen while the dispute is open. It cannot be accepted — propose a new figure below instead.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <form action={acceptSettlementAction.bind(null, a.id, settlement.id)}><SubmitButton>Accept this settlement</SubmitButton></form>
                  <form action={rejectSettlementAction.bind(null, a.id, settlement.id)}><SubmitButton variant="secondary">Reject this proposal</SubmitButton></form>
                </div>
              )}
              <OwnerSettlementForm agreementId={a.id} currency={a.currency} depositPaidMinor={depositPaidMinor} totalMinor={a.current_amount_minor} progressPercent={progressPercent} title="Or counter with your own figure" />
            </div>
          ) : settlementOpen && settlement.kind === 'proposal' && settlement.proposed_by === 'creator' ? (
            <p className="mt-3 text-sm">You proposed a refund of <strong>{settlement.refund_minor !== null ? money(settlement.refund_minor) : '—'}</strong>. Waiting for the customer to accept, counter or reject it on their link.</p>
          ) : settlement && (settlement.status === 'rejected' || settlement.status === 'superseded') ? (
            <p className="mt-3 text-sm text-muted">The last settlement proposal was rejected. The existing terms stay in place.</p>
          ) : a.status === 'cancelled' ? (
            <OwnerSettlementForm agreementId={a.id} currency={a.currency} depositPaidMinor={depositPaidMinor} totalMinor={a.current_amount_minor} progressPercent={progressPercent} title="Propose a refund figure" />
          ) : (
            <p className="mt-3 text-sm text-muted">No settlement open. The customer can ask to cancel from their link, and you can propose a figure once they do — or cancel the agreement yourself below.</p>
          )}
          {disputeOpen && dispute ? (
            <div className="mt-4 space-y-3 border-t border-line pt-4">
              <p className="text-sm"><span className="font-semibold text-navy">Dispute open</span> — {disputeReasonLabel(dispute.reason)}, raised by {dispute.raised_by === 'creator' ? 'you' : 'the customer'}.</p>
              <p className="text-sm text-muted">“{dispute.statement}”</p>
              <form action={resolveDisputeAction.bind(null, a.id, dispute.id)} className="space-y-3">
                <div><label htmlFor="resolve-text" className="label">How was it resolved? (no money moves here — a refund goes through an accepted settlement)</label><textarea id="resolve-text" name="resolution" rows={2} maxLength={2000} required className="input" /></div>
                <SubmitButton variant="secondary">Record the resolution</SubmitButton>
              </form>
            </div>
          ) : dispute && dispute.status === 'resolved' ? (
            <p className="mt-4 text-sm text-muted">Dispute resolved: {dispute.resolution ?? 'Recorded.'}</p>
          ) : (settlement || a.status === 'cancelled' || a.status === 'completed') ? (
            <form action={raiseDisputeAction.bind(null, a.id)} className="mt-4 space-y-3 border-t border-line pt-4">
              <p className="text-sm font-semibold text-navy">Raise a dispute</p>
              <p className="text-sm text-muted">If you cannot agree on a settlement, raise a dispute. Both sides state their case against the same record, and no refund moves until it is resolved.</p>
              <div>
                <label htmlFor="dispute-reason" className="label">What is the dispute about?</label>
                <select id="dispute-reason" name="reason" required className="input">
                  {DISPUTE_REASONS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div><label htmlFor="dispute-statement" className="label">Your side, in your own words</label><textarea id="dispute-statement" name="statement" rows={3} maxLength={2000} required className="input" /></div>
              <SubmitButton variant="secondary">Raise a dispute</SubmitButton>
            </form>
          ) : null}
        </section>
      ) : null}

      <section className="card" aria-labelledby="proof-h">
        <h2 id="proof-h" className="flex items-center gap-2 text-lg"><ShieldCheck size={18} aria-hidden="true" /> Verified proof</h2>
        <p className="mt-1 text-sm text-muted">Every approval, change and payment is locked into a fingerprint chain. If a record is changed after the fact, the chain check fails.</p>
        {proofRecords.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No locked records yet. This agreement was created before verified proof was added — the PDF below is built from the agreement history instead.</p>
        ) : (
          <>
            <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Verification</dt><dd className="font-semibold text-navy">{chain.verified ? 'Verified by WhatsApp code' : 'Not verified by code'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Chain check</dt><dd className={`font-semibold ${chain.ok ? 'text-ok' : 'text-bad'}`}>{chain.ok ? 'Intact' : 'FAILED — a record was changed'}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Changes detected</dt><dd className="font-semibold text-navy">{chain.changeCount}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Proof strength</dt><dd className="font-semibold text-navy">{chain.strength}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-muted">Final fingerprint: <code className="break-all">{chain.lastHash ?? '—'}</code></p>
            <ol className="mt-4 space-y-3 border-l-2 border-line pl-4">
              {[...proofRecords].reverse().slice(0, 8).map((r) => (
                <li key={r.id} className="text-sm">
                  <p className="font-semibold text-navy">{proofEventLabel(r.event_type)}{r.version_number !== null ? ` (v${r.version_number})` : ''}</p>
                  <p className="text-muted">{formatDateTime(r.created_at, tz)}{r.actor_name ? ` · ${r.actor_name}` : ''}{r.verification_method === 'whatsapp_code' ? ` · WhatsApp code to ${maskPhone(r.verified_phone)}` : ''}</p>
                  <p className="text-xs text-muted">Fingerprint {proofHashShort(r.hash)}</p>
                </li>
              ))}
            </ol>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`/dashboard/agreements/${a.id}/proof`} className="btn-secondary inline-flex items-center gap-2"><FileText size={16} aria-hidden="true" /> Download proof PDF</a>
          <form action={reverifyProofAction.bind(null, a.id)}><SubmitButton variant="secondary"><RefreshCw size={16} aria-hidden="true" /> Re-check all records</SubmitButton></form>
        </div>
        <p className="mt-2 text-xs text-muted">This is proof of approval, not a legal signature or an identity-document check. The PDF is available on all plans, including trial.</p>
      </section>

      <section className="card" aria-labelledby="pictures-h">
        <h2 id="pictures-h" className="flex items-center gap-2 text-lg"><ImageIcon size={18} aria-hidden="true" /> Pictures</h2>
        {pictures.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No pictures yet. Add one below — the first picture is shown large.</p>
        ) : (
          <PictureGallery pictures={pictures} ownerName={creatorName} agreementId={a.id} otherFilesCount={otherFilesCount} />
        )}
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-navy">Add a picture</h3>
          {canUpload && limits ? (
            <div className="mt-2"><AttachmentUploader agreementId={a.id} limits={limits} slotsLeft={slotsLeft} /></div>
          ) : (
            <p className="mt-1 text-sm text-muted">Pictures are part of the Pro and Premium plans. <Link href={`/dashboard/agreements/${a.id}/attachments`} className="font-semibold text-brand">Manage attachments</Link>.</p>
          )}
          <p className="mt-1 text-xs text-muted">JPG or PNG, up to 10 MB each on Pro. Private pictures are never shown to the client.</p>
        </div>
      </section>

      <section className="card" aria-labelledby="progress-h">
        <h2 id="progress-h" className="flex items-center gap-2 text-lg"><TrendingUp size={18} aria-hidden="true" /> Work progress</h2>
        <div className="mt-3">
          <div className="flex items-center justify-between text-sm"><span className="font-medium text-navy">Work progress</span><span className="text-muted">{progressPercent}%</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPercent} aria-label="Work progress">
            <div className="h-full rounded-full bg-brand" style={{ width: `${progressPercent}%` }} />
          </div>
        </div>
        {canPostProgress ? (
          <form action={postProgressUpdateAction.bind(null, a.id)} className="mt-4 space-y-2">
            <label htmlFor="progress-update" className="label">Update</label>
            <textarea id="progress-update" name="body" className="input" rows={2} maxLength={2000} required placeholder="What has changed since the last update?" />
            <label htmlFor="progress-percent" className="label">Progress</label>
            <select id="progress-percent" name="percent" className="input" defaultValue={String(progressPercent >= 75 ? 100 : progressPercent >= 50 ? 75 : progressPercent >= 25 ? 50 : 25)}>
              <option value="25">25% — started</option>
              <option value="50">50% — halfway</option>
              <option value="75">75% — almost done</option>
              <option value="100">100% — delivered</option>
            </select>
            <SubmitButton>Post update</SubmitButton>
          </form>
        ) : (
          <p className="mt-2 text-sm text-muted">Progress updates open once the agreement is approved.</p>
        )}
        {a.customer_id ? (
          <p className="mt-3 text-sm text-muted">Your customer is notified here and on WhatsApp (if they opted in) when you post an update.</p>
        ) : null}
        {progressUpdates.length > 0 ? (
          <ol className="mt-4 space-y-3 border-l-2 border-line pl-4">
            {progressUpdates.slice(0, 5).map((u) => (
              <li key={u.id} className="text-sm">
                <p className="font-semibold text-navy">{u.percent}%</p>
                <p className="whitespace-pre-wrap text-muted">{u.body}</p>
                <p className="text-xs text-muted">{formatDateTime(u.created_at, tz)}</p>
              </li>
            ))}
          </ol>
        ) : null}
        {events.length > 0 ? (
          <ol className="mt-4 space-y-2 border-l-2 border-line pl-4">
            {events.slice(0, 5).map((e) => (
              <li key={e.id} className="text-sm">
                <p className="font-semibold text-navy">{en.events[e.event_type] ?? e.event_type}{e.version_number ? ` (version ${e.version_number})` : ''}</p>
                <p className="text-xs text-muted">{formatDateTime(e.created_at, tz)}</p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-muted">Agreement created · link sent to client</p>
        )}
      </section>

      <section className="card" aria-labelledby="share-h">
        <h2 id="share-h" className="text-lg">Customer link</h2>
        {link && built ? (
          <div className="mt-3 space-y-4">
            <ShareReview agreementId={a.id}>
              <ShareButtons url={built.url} subject={en.share.subject(a.project_name)} defaultMessage={en.share.body(creatorName, a.project_name, built.url)} />
            </ShareReview>
            <p className="text-sm text-muted">
              {link.first_opened_at
                ? `Link opened: first on ${formatDateTime(link.first_opened_at, tz)}, most recently on ${formatDateTime(link.last_opened_at!, tz)} (${link.open_count} time${link.open_count === 1 ? '' : 's'}). An open does not prove the customer read or understood the agreement.`
                : 'No open recorded yet.'}
              {link.expires_at ? ` The link expires on ${formatDateTime(link.expires_at, tz)}.` : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              <a className="btn-secondary" href={`/a/${built.token}?preview=1`} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Preview as customer</a>
              {customerPhoneDigits ? (
                <a className="btn-secondary" target="_blank" rel="noopener noreferrer" href={buildWhatsAppLink(customerPhoneDigits, en.share.body(creatorName, a.project_name, built.url))}><MessageSquare size={16} aria-hidden="true" /> Send on WhatsApp</a>
              ) : null}
              <form action={regenerateLinkAction.bind(null, a.id)}><SubmitButton variant="secondary"><RefreshCw size={16} aria-hidden="true" /> New link</SubmitButton></form>
              <form action={revokeLinkAction.bind(null, a.id)}><SubmitButton variant="danger"><ShieldOff size={16} aria-hidden="true" /> Revoke link</SubmitButton></form>
            </div>
            <p className="text-xs text-muted">Creating a new link or revoking it stops the old link from working immediately.</p>
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-muted">{link ? 'The link could not be shown. Check SHARE_TOKEN_SECRET, or create a new link.' : 'There is no active customer link.'}</p>
            <form action={regenerateLinkAction.bind(null, a.id)}><SubmitButton>Create a new link</SubmitButton></form>
          </div>
        )}
      </section>

      {a.status === 'approved' || changes.length > 0 ? (
        <section className="card" aria-labelledby="change-h">
          <h2 id="change-h" className="text-lg">Change requests</h2>
          {open ? (
            <div className="mt-3 space-y-4">
              <p className="text-sm"><span className="font-semibold text-navy">{open.status === 'clarification_requested' ? 'Pending: the customer asked a question.' : 'Pending: waiting for the customer.'}</span> {open.description}</p>
              <ComparisonTable rows={compareTerms(current, open.proposed_terms, original)} difference={priceDifference(current, open.proposed_terms)} />
              {(open.extra_revision_fee_minor ?? 0) > 0 ? (
                <p className="text-sm text-muted">Includes an extra revision fee of {money(open.extra_revision_fee_minor as number)}, added to the new total. The customer pays it as part of the project total.</p>
              ) : null}
              {built ? (
                <ShareButtons idPrefix="change-share" url={built.url} subject={`Change proposed: ${a.project_name}`}
                  defaultMessage={buildChangeShareMessage({ creator: creatorName, project: a.project_name, url: built.url, currency: a.currency, currentMinor: current.amount_minor, newMinor: open.proposed_terms.amount_minor, deltaMinor: open.price_delta_minor, currentDate: current.delivery_date, newDate: open.proposed_terms.delivery_date, description: open.description })} />
              ) : <p className="text-sm text-muted">Create a customer link above to share this change.</p>}
              {built && customerPhoneDigits ? (
                <a className="btn-secondary" target="_blank" rel="noopener noreferrer" href={buildWhatsAppLink(customerPhoneDigits, buildChangeShareMessage({ creator: creatorName, project: a.project_name, url: built.url, currency: a.currency, currentMinor: current.amount_minor, newMinor: open.proposed_terms.amount_minor, deltaMinor: open.price_delta_minor, currentDate: current.delivery_date, newDate: open.proposed_terms.delivery_date, description: open.description }))}><MessageSquare size={16} aria-hidden="true" /> Send to customer on WhatsApp</a>
              ) : null}
              <form action={withdrawChangeAction.bind(null, a.id, open.id)}><SubmitButton variant="secondary">Withdraw this proposal</SubmitButton></form>
              {open.status === 'clarification_requested' ? <p className="text-sm text-muted">To answer, submit a revised proposal below. It replaces this one.</p> : null}
            </div>
          ) : null}
          {a.status === 'approved' && (!open || open.status === 'clarification_requested') ? (
            <details className="mt-4 rounded-xl border border-line p-4" open={!open && changes.length === 0}>
              <summary className="cursor-pointer text-sm font-semibold text-brand">{open ? 'Send a revised proposal' : 'Propose a change'}</summary>
              <ChangeCalculator action={proposeChangeAction.bind(null, a.id)} idempotencyKey={randomUUID()} currency={a.currency}
                originalAmountMinor={original.amount_minor} originalDeliveryDate={original.delivery_date}
                currentAmountMinor={a.current_amount_minor} currentDeliveryDate={a.current_delivery_date} currentRevisions={current.included_revisions}
                currentDeliverables={current.deliverables} currentExcluded={current.excluded_work} currentVersion={a.current_version}
                revisionsUsed={revisionsUsed} extraRevisionFeeMinor={EXTRA_REVISION_NGN_MINOR} />
            </details>
          ) : null}
          <ChangeHistory changes={changes} versionByChange={versionByChange} currency={a.currency} timeZone={tz} />
        </section>
      ) : null}

      {a.status === 'approved' && !open ? (
        <section className="card" aria-labelledby="complete-h">
          <h2 id="complete-h" className="text-lg">Finish the project</h2>
          <p className="mt-1 text-sm text-muted">Recorded as reported by you — it does not mean the customer confirmed receipt.</p>
          <form action={completeAgreementAction.bind(null, a.id)} className="mt-3"><SubmitButton variant="secondary">Mark as completed</SubmitButton></form>
        </section>
      ) : null}

      {['awaiting_approval', 'approved'].includes(a.status) && !open ? (
        <section className="card" aria-labelledby="cancel-h">
          <h2 id="cancel-h" className="text-lg">Cancel this agreement</h2>
          <p className="mt-1 text-sm text-muted">Cancelling stops the customer link. For paid plans it frees a place under your plan limit. A trial agreement still counts toward your 3 trial agreements in total. The agreement and its history are kept. Before work starts the deposit is refunded in full automatically; once work has started there is no automatic refund — the refund is agreed as a settlement instead.</p>
          <details className="mt-3">
            <summary className="btn-danger inline-flex cursor-pointer list-none">Cancel agreement</summary>
            <form action={cancelAgreementAction.bind(null, a.id)} className="mt-3 space-y-2">
              <p className="text-sm text-ink">Are you sure? This cannot be undone.</p>
              <SubmitButton variant="danger" pendingText="Cancelling…">Yes, cancel this agreement</SubmitButton>
            </form>
          </details>
        </section>
      ) : null}

      {messages.length > 0 ? (
        <section className="card" aria-labelledby="msg-h">
          <h2 id="msg-h" className="flex items-center gap-2 text-lg"><MessageSquare size={18} aria-hidden="true" /> Customer messages</h2>
          <ul className="mt-3 divide-y divide-line text-sm">
            {messages.map((m) => (
              <li key={m.id} className="py-3"><p className="whitespace-pre-wrap">{m.body}</p><p className="text-xs text-muted">{m.author_name} (name entered by customer) · {formatDateTime(m.created_at, tz)}</p></li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card" aria-labelledby="hist-h">
        <h2 id="hist-h" className="flex items-center gap-2 text-lg"><History size={18} aria-hidden="true" /> History</h2>
        <p className="mt-1 text-sm text-muted">History is append-only. Times are shown in {tz} and stored in UTC.</p>
        <ol className="mt-4 space-y-4 border-l-2 border-line pl-4">
          {events.map((e) => (
            <li key={e.id} className="text-sm">
              <p className="font-semibold text-navy">{en.events[e.event_type] ?? e.event_type}{e.version_number ? ` (version ${e.version_number})` : ''}</p>
              {e.message ? <p className="whitespace-pre-wrap text-muted">{e.message}</p> : null}
              <p className="text-xs text-muted">{e.actor_name ? `${e.actor_name} · ` : ''}{en.sources[e.source_label] ?? e.source_label} · {formatDateTime(e.created_at, tz)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
