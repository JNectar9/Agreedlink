import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ExternalLink, History, Image as ImageIcon, MessageSquare, RefreshCw, ShieldOff, TrendingUp } from 'lucide-react';
import { requireSession, displayStatus, OPEN_CHANGE, type AgreementRow, type ChangeRow } from '@/lib/data';
import { customerUrl } from '@/lib/links';
import { compareTerms, priceDifference, pricingLabel, type Terms } from '@/lib/terms';
import { formatMinorSafe } from '@/lib/money';
import { MAX_FILES_PER_AGREEMENT, parseLimits, toAttachment, type Attachment } from '@/lib/attachments';
import { fileKind } from '@/lib/attachment-visibility';
import { randomUUID } from 'node:crypto';
import { describeIdentity } from '@/lib/identity';
import { buildChangeShareMessage } from '@/lib/share-change';
import { ChangeCalculator } from '@/components/ChangeCalculator';
import { ChangeHistory } from '@/components/ChangeHistory';
import { PictureGallery, type GalleryPicture } from '@/components/ImageLightbox';
import { AttachmentUploader } from '@/components/AttachmentUploader';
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
  cancelAgreementAction, completeAgreementAction, proposeChangeAction, regenerateLinkAction, revokeLinkAction, withdrawChangeAction
} from '../../actions';

export const dynamic = 'force-dynamic';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type EventRow = { id: number; event_type: string; actor_name: string | null; source_label: string; message: string | null; version_number: number | null; created_at: string };
type MessageRow = { id: string; body: string; author_name: string; created_at: string };

export default async function AgreementPage({ params, searchParams }: { params: { id: string }; searchParams: { error?: string; ok?: string } }) {
  if (!UUID.test(params.id)) notFound();
  const { supabase, profile } = await requireSession();
  const { data: row } = await supabase.from('agreements').select('*').eq('id', params.id).maybeSingle();
  if (!row) notFound();
  const a = row as AgreementRow;

  const [versionsRes, changesRes, eventsRes, linkRes, approvalsRes, messagesRes, attachmentsRes, limitsRes] = await Promise.all([
    supabase.from('agreement_versions').select('version_number, terms, change_request_id').eq('agreement_id', a.id),
    supabase.from('change_requests').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_events').select('*').eq('agreement_id', a.id).order('id', { ascending: false }),
    supabase.from('share_links').select('*').eq('agreement_id', a.id).is('revoked_at', null).maybeSingle(),
    supabase.from('version_approvals').select('*').eq('agreement_id', a.id),
    supabase.from('customer_messages').select('*').eq('agreement_id', a.id).order('created_at', { ascending: false }),
    supabase.from('agreement_attachments').select('id, file_name, mime_type, size_bytes, created_at, customer_visible, storage_path').eq('agreement_id', a.id).eq('status', 'ready').order('created_at', { ascending: false }),
    supabase.rpc('my_attachment_limits')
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
  const money = (m: number) => formatMinorSafe(m, a.currency);

  // Summary strip. Deposit is 50% of the total; balance is the rest, due on delivery.
  // DEPOSIT STATUS: no deposit payment is recorded in the database, so "Not paid yet" is the honest
  // default. Do not show a deposit as paid without real payment data.
  const depositMinor = Math.round(a.current_amount_minor / 2);
  const balanceMinor = a.current_amount_minor - depositMinor;
  // Revisions used = approved change requests, capped at what the terms include.
  const revisionsUsed = Math.min(current.included_revisions, changes.filter((c) => c.status === 'approved').length);
  const revisionsLeft = current.included_revisions - revisionsUsed;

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
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Deposit (50%)</p><p className="mt-1 text-xl font-bold text-navy">{money(depositMinor)}</p><p className="text-xs text-muted">Not paid yet</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Balance due on delivery</p><p className="mt-1 text-xl font-bold text-navy">{money(balanceMinor)}</p></div>
        <div className="card"><p className="text-xs font-semibold uppercase tracking-wide text-muted">Revisions left</p><p className="mt-1 text-xl font-bold text-navy">{revisionsLeft} of {current.included_revisions}</p><p className="text-xs text-muted">{revisionsUsed} used · live count</p></div>
      </section>
      <AgreementTools agreementId={a.id} />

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
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Description</dt><dd className="whitespace-pre-wrap">{current.description}</dd></div>
          <div className="sm:col-span-2"><dt className="font-medium text-navy">Deliverables</dt><dd className="whitespace-pre-wrap">{current.deliverables}</dd></div>
          {current.excluded_work ? <div className="sm:col-span-2"><dt className="font-medium text-navy">Work not included</dt><dd className="whitespace-pre-wrap">{current.excluded_work}</dd></div> : null}
          {current.payment_terms_text ? <div className="sm:col-span-2"><dt className="font-medium text-navy">Payment terms (information only)</dt><dd className="whitespace-pre-wrap">{current.payment_terms_text}</dd></div> : null}
        </dl>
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
          <div className="flex items-center justify-between text-sm"><span className="font-medium text-navy">Work progress</span><span className="text-muted">0%</span></div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0} aria-label="Work progress">
            <div className="h-full rounded-full bg-brand" style={{ width: '0%' }} />
          </div>
        </div>
        {/*
          PROGRESS UPDATES ARE NOT SAVED YET: there is no progress-updates table in the database, so this
          form is disabled on purpose. Saving needs a database update first — do not wire it to
          customer_messages (wrong table, would mislabel updates as customer messages).
        */}
        <fieldset disabled className="mt-4 space-y-2">
          <label htmlFor="progress-update" className="label">Update</label>
          <textarea id="progress-update" className="input" rows={2} placeholder="What has changed since the last update?" />
          <label htmlFor="progress-percent" className="label">Progress</label>
          <select id="progress-percent" className="input" defaultValue="25">
            <option value="25">25% — started</option>
            <option value="50">50% — halfway</option>
            <option value="75">75% — almost done</option>
            <option value="100">100% — delivered</option>
          </select>
          <button type="button" disabled className="btn-primary">Post update</button>
        </fieldset>
        <p className="mt-2 text-sm text-muted">Progress updates are not saved yet — this needs a database update before clients can see them.</p>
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
              {built ? (
                <ShareButtons idPrefix="change-share" url={built.url} subject={`Change proposed: ${a.project_name}`}
                  defaultMessage={buildChangeShareMessage({ creator: creatorName, project: a.project_name, url: built.url, currency: a.currency, currentMinor: current.amount_minor, newMinor: open.proposed_terms.amount_minor, deltaMinor: open.price_delta_minor, currentDate: current.delivery_date, newDate: open.proposed_terms.delivery_date, description: open.description })} />
              ) : <p className="text-sm text-muted">Create a customer link above to share this change.</p>}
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
                currentDeliverables={current.deliverables} currentExcluded={current.excluded_work} currentVersion={a.current_version} />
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
          <p className="mt-1 text-sm text-muted">Cancelling stops the customer link and frees a place under your plan limit. The agreement and its history are kept.</p>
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
