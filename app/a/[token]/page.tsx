import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Calendar, Check, CheckCircle2, FileText, Lock, MessageCircle, ShieldCheck, Wallet, XCircle } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { ComparisonTable } from '@/components/ComparisonTable';
import { LocalTime } from '@/components/LocalTime';
import { OpenBeacon } from '@/components/OpenBeacon';
import { CustomerFiles, type CustomerFile } from '@/components/CustomerFiles';
import Link from 'next/link';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { describeIdentity } from '@/lib/identity';
import { isServerConfigured, isSupabaseConfigured } from '@/lib/env';
import { hashToken, TOKEN_PATTERN } from '@/lib/tokens';
import { compareTerms, priceDifference, pricingLabel, type Terms } from '@/lib/terms';
import { formatMinorSafe } from '@/lib/money';
import { formatPlainDate } from '@/lib/time';
import { compactMoney, reviewSubtitle, splitDeliverables } from '@/lib/review-layout';
import { buildWhatsAppLink, isValidWhatsAppNumber, toWhatsAppDigits, whatsappLink } from '@/lib/site';
import { errorCopy } from '@/messages/en';
import { compromisedChain, loadProofRecords, maskPhone, proofEventLabel, readProofTicket, whatsappProofReady, type ProofPurpose, type ProofTicket } from '@/lib/proof';
import { proofHashShort } from '@/lib/proof-pdf';
import { continueWithoutCodeAction, decideAgreementAction, decideChangeAction, requestApprovalCodeAction, startDepositCheckoutAction, verifyApprovalCodeAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Review agreement', robots: { index: false, follow: false }, referrer: 'no-referrer' };

type View = {
  link_state: 'ok' | 'invalid' | 'revoked' | 'expired';
  creator_name?: string;
  business?: { email?: string | null; phone?: string | null; website?: string | null; address?: string | null } | null;
  status?: 'awaiting_approval' | 'approved' | 'declined' | 'completed' | 'expired' | 'draft' | 'cancelled';
  version?: number;
  terms?: Terms;
  original_terms?: Terms;
  approval?: { approved_at: string; approved_by_name: string; auth_method?: string | null; verified_email?: string | null; email_matches_customer?: boolean | null } | null;
  change?: { id: string; status: string; description: string; reason: string; notes_for_customer: string; proposed_terms: Terms; extra_revision_fee_minor?: number } | null;
  deposit?: { amount_minor: number; currency: string; paid_at: string } | null;
  refund?: { amount_minor: number; currency: string; status: string; refunded_at: string | null } | null;
  progress?: { body: string; percent: number; created_at: string }[];
  progress_percent?: number;
  revisions_used?: number;
};

const DONE: Record<string, string> = {
  agreement_approve: 'Thank you. Your approval was recorded.',
  agreement_decline: 'Your decision to decline was recorded. The sender has been notified in the app.',
  agreement_decline_refunded: 'Your decision to decline was recorded. Your deposit was refunded to the card you paid with.',
  agreement_decline_refund_processing: 'Your decision to decline was recorded. Your deposit refund is on its way back to the card you paid with.',
  agreement_decline_refund_failed: 'Your decision to decline was recorded. The deposit refund failed — please contact the sender on WhatsApp so they can refund it manually in Paystack.',
  agreement_clarify: 'Your question was sent. The sender can reply to you directly.',
  change_approve: 'Thank you. You approved the change and the new terms are now recorded.',
  change_reject: 'Your decision was recorded. The existing approved terms stay in place.',
  change_clarify: 'Your question was sent. The proposal stays open until you decide.',
  deposit_paid: 'Thank you. Your deposit was received. Work can now start.'
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-page">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          <Logo />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-bg px-3 py-1 text-xs font-semibold text-ok"><Lock size={13} aria-hidden="true" /> Secure link</span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-2xl px-4 pb-10 text-xs text-muted">
        <p className="flex items-center justify-center gap-1.5 text-sm text-ink"><ShieldCheck size={16} aria-hidden="true" /> Agreement managed with AgreedLink</p>
        <p className="mt-3">AgreedLink records the agreement details and decisions entered on this page. It does not verify identities, hold payments, or guarantee legal enforceability.</p>
        <p className="mt-1">Created by JNectar</p>
      </footer>
    </div>
  );
}

function IdentityNote({ token, email }: { token: string; email: string | null }) {
  return email ? (
    <p className="rounded-xl bg-ok-bg p-3 text-sm text-ok">You are signed in as <strong>{email}</strong> (email confirmed). This will be recorded with your decision. You still type your name below.</p>
  ) : (
    <p className="rounded-xl bg-brand-soft p-3 text-sm text-navy">
      Your decision is recorded with the name you type and the time. Your identity is not verified.{' '}
      <Link href={`/signin?next=/a/${token}`} className="font-semibold text-brand">Log in</Link> or{' '}
      <Link href="/signup" className="font-semibold text-brand">create an account</Link> to attach a confirmed email, which is optional.
    </p>
  );
}

const STACK = 'flex flex-col gap-2';
const OUTLINE = 'w-full !border !border-ink/70 !bg-white !text-ink hover:!bg-page';
const SOFT = 'w-full !border !border-line !bg-slate-100 !text-ink hover:!bg-slate-200';

function DecisionFields({ clarifyHint }: { clarifyHint: string }) {
  return (
    <div className="space-y-3">
      <div><label htmlFor="name" className="label">Your name</label><input id="name" name="name" required maxLength={120} autoComplete="name" className="input" /><p className="hint">Recorded as the name entered by you. It is not verified.</p></div>
      <div><label htmlFor="email" className="label">Your email (optional)</label><input id="email" name="email" type="email" maxLength={254} autoComplete="email" className="input" /></div>
      <div><label htmlFor="message" className="label">Message</label><textarea id="message" name="message" rows={3} maxLength={2000} className="input" /><p className="hint">{clarifyHint}</p></div>
    </div>
  );
}

/**
 * The verification step before an approval: a 6-digit code on WhatsApp, or a
 * plain statement when WhatsApp is not set up yet. The code is required for
 * the first approval and again for every change approval.
 */
function VerificationCard({ token, purpose, changeId, whatsappReady, codeSent, ticket }: {
  token: string;
  purpose: ProofPurpose;
  changeId: string | null;
  whatsappReady: boolean;
  codeSent: boolean;
  ticket: ProofTicket | null;
}) {
  if (ticket) {
    return ticket.m === 'whatsapp_code' ? (
      <p className="rounded-xl bg-ok-bg p-3 text-sm text-ok">Verified by WhatsApp code sent to {maskPhone(ticket.w)}. This approval will be locked with a fingerprint.</p>
    ) : (
      <p className="rounded-xl bg-warn-bg p-3 text-sm text-warn">WhatsApp verification is not set up yet. You can still approve, but the proof will show this approval was not verified by code.</p>
    );
  }
  if (codeSent) {
    return (
      <div className="space-y-3 rounded-xl border border-line bg-white p-3">
        <p className="text-sm font-semibold text-navy">Enter the 6-digit code we sent to your WhatsApp</p>
        <p className="text-sm text-muted">The code expires in 10 minutes. After 5 wrong tries it stops working and you will need a new one.</p>
        <form action={verifyApprovalCodeAction.bind(null, token)} className="space-y-3">
          <input type="hidden" name="purpose" value={purpose} />
          {changeId ? <input type="hidden" name="change_id" value={changeId} /> : null}
          <div><label htmlFor={`code-${purpose}`} className="label">6-digit code</label><input id={`code-${purpose}`} name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete="one-time-code" className="input" placeholder="123456" /></div>
          <SubmitButton className="w-full">Verify code and continue</SubmitButton>
        </form>
        <form action={requestApprovalCodeAction.bind(null, token)} className="space-y-3 border-t border-line pt-3">
          <input type="hidden" name="purpose" value={purpose} />
          {changeId ? <input type="hidden" name="change_id" value={changeId} /> : null}
          <div><label htmlFor={`phone-resend-${purpose}`} className="label">Your WhatsApp number</label><input id={`phone-resend-${purpose}`} name="whatsapp_phone" type="tel" required autoComplete="tel" className="input" placeholder="+234 802 000 0000" /></div>
          <SubmitButton variant="secondary" className={OUTLINE}>Send the code again</SubmitButton>
        </form>
      </div>
    );
  }
  if (whatsappReady) {
    return (
      <div className="space-y-3 rounded-xl border border-line bg-white p-3">
        <p className="text-sm font-semibold text-navy">Verify with WhatsApp before you approve</p>
        <p className="text-sm text-muted">We send a 6-digit code to your WhatsApp. It proves the approval came from the person who has that number.</p>
        <form action={requestApprovalCodeAction.bind(null, token)} className="space-y-3">
          <input type="hidden" name="purpose" value={purpose} />
          {changeId ? <input type="hidden" name="change_id" value={changeId} /> : null}
          <div><label htmlFor={`phone-${purpose}`} className="label">Your WhatsApp number</label><input id={`phone-${purpose}`} name="whatsapp_phone" type="tel" required autoComplete="tel" className="input" placeholder="+234 802 000 0000" /></div>
          <SubmitButton className="w-full">Send me the code</SubmitButton>
        </form>
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-xl border border-line bg-white p-3">
      <p className="text-sm font-semibold text-navy">Verification codes are not set up yet</p>
      <p className="text-sm text-muted">The sender is still setting up WhatsApp, so no code can be sent right now. You can still approve, but the proof will show this approval was not verified by code.</p>
      <form action={continueWithoutCodeAction.bind(null, token)}>
        <input type="hidden" name="purpose" value={purpose} />
        {changeId ? <input type="hidden" name="change_id" value={changeId} /> : null}
        <SubmitButton variant="secondary" className={OUTLINE}>Continue without a code</SubmitButton>
      </form>
    </div>
  );
}

export default async function CustomerPage({ params, searchParams }: { params: { token: string }; searchParams: { error?: string; done?: string; preview?: string; code?: string; purpose?: string; change?: string; verified?: string; ticket?: string } }) {
  const { token } = params;
  if (!TOKEN_PATTERN.test(token)) notFound();
  if (!isServerConfigured()) {
    return <Shell><Notice error="This service is not configured yet. Please contact the sender." /></Shell>;
  }
  const { data, error } = await createAdminClient().rpc('customer_get', { p_token_hash: hashToken(token) });
  if (error || !data) return <Shell><Notice error={errorCopy('default')} /></Shell>;
  const view = data as View;
  if (view.link_state !== 'ok' || !view.terms) {
    const msg = view.link_state === 'expired' ? errorCopy('expired') : errorCopy('invalid_link');
    return <Shell><div className="card"><h1 className="text-xl">This link cannot be used</h1><p className="mt-2 text-muted">{msg}</p></div></Shell>;
  }

  const t = view.terms;

  // Files the freelancer chose to show. The database returns only ready, customer-visible files for THIS link's agreement.
  // If anything goes wrong the page simply shows no files; it never falls back to showing everything.
  type FileRow = { id: string; file_name: string; mime_type: string; size_bytes: number | string; created_at: string };
  const filesRes = await createAdminClient().rpc('customer_files', { p_token_hash: hashToken(token) });
  const files: CustomerFile[] = filesRes.error || !Array.isArray(filesRes.data) ? [] : (filesRes.data as FileRow[]).map((f) => ({
    id: f.id, fileName: f.file_name, mimeType: f.mime_type, sizeBytes: Number(f.size_bytes), createdAt: f.created_at,
    viewUrl: `/a/${token}/files/${f.id}?inline=1`, downloadUrl: `/a/${token}/files/${f.id}`
  }));

  let viewerEmail: string | null = null;
  let whatsappOptedIn = false;
  if (isSupabaseConfigured()) {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.email && user.email_confirmed_at) {
      viewerEmail = user.email;
      // WhatsApp opt-in lives on the signed-in user's own profile row. The column
      // arrives with the notification migration; if it is missing the query fails
      // and the prompt below is shown, which is the safe side.
      const { data: me } = await supabase.from('profiles').select('whatsapp_opt_in').eq('id', user.id).maybeSingle();
      whatsappOptedIn = (me as { whatsapp_opt_in?: boolean | null })?.whatsapp_opt_in === true;
    }
  }
  const preview = searchParams.preview === '1';
  const pendingAgreement = view.status === 'awaiting_approval';
  const money = (m: number) => formatMinorSafe(m, t.currency);
  const doneText = searchParams.done ? DONE[searchParams.done] : undefined;
  const deliverableItems = splitDeliverables(t.deliverables);
  // Deposit is 50% of the agreed total, in the agreement's own currency. The two halves always add back to the total.
  const depositMinor = Math.round(t.amount_minor / 2);
  const balanceMinor = t.amount_minor - depositMinor;
  // Change requests go to the business on WhatsApp; fall back to the AgreedLink contact number only if the business has no usable phone.
  const businessPhoneDigits = view.business?.phone ? toWhatsAppDigits(view.business.phone) : '';
  const changeWhatsAppHref = isValidWhatsAppNumber(businessPhoneDigits)
    ? buildWhatsAppLink(businessPhoneDigits, `Hi ${view.creator_name ?? 'there'}, about "${t.project_name}": I'd like to request a change.`)
    : whatsappLink(`Hi, about "${t.project_name}": I'd like to request a change.`);

  // Verified proof: the locked record for this agreement, and whether WhatsApp
  // codes can be sent right now. A missing proof table (migration not run yet)
  // shows as no records, never as an error page.
  const { data: linkRow } = await createAdminClient().from('share_links').select('agreement_id').eq('token_hash', hashToken(token)).maybeSingle();
  const agreementId = linkRow ? String((linkRow as { agreement_id: string }).agreement_id) : null;
  const proofRecords = agreementId ? await loadProofRecords(agreementId) : [];
  const chain = compromisedChain(proofRecords);
  const whatsappReady = await whatsappProofReady();
  const rawTicket = searchParams.ticket ? readProofTicket(searchParams.ticket) : null;
  const agreementTicket = rawTicket && rawTicket.p === 'agreement_approval' && rawTicket.a === agreementId ? rawTicket : null;
  const changeTicket = rawTicket && rawTicket.p === 'change_approval' && rawTicket.a === agreementId && view.change && rawTicket.c === view.change.id ? rawTicket : null;
  const codeSent = searchParams.code === 'sent';
  const codePurpose = searchParams.purpose === 'change_approval' ? 'change_approval' : 'agreement_approval';
  const codeChange = searchParams.change ?? null;

  return (
    <Shell>
      {!preview ? <OpenBeacon token={token} /> : <Notice info="Preview mode: the buttons are turned off and this view is not recorded as an open." />}
      <Notice error={searchParams.error} ok={doneText} />
      {doneText && !viewerEmail ? (
        <p className="rounded-xl border border-line bg-white p-3 text-sm text-muted">
          Want to keep every agreement you receive in one place?{' '}
          <Link href="/signup" className="font-semibold text-brand">Create a free account</Link> or{' '}
          <Link href="/signin?next=/portal" className="font-semibold text-brand">log in</Link>. Use the same email the business has for you, and confirm it.
        </p>
      ) : null}

      <div>
        <h1 className="text-3xl font-bold">Review your agreement</h1>
        <p className="mt-1 text-muted">{reviewSubtitle(files.length)}</p>
      </div>

      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="How this works">
        {[
          { step: 'AGREE', line: 'Review the terms.' },
          { step: 'VERIFY', line: 'Approve with a WhatsApp code.' },
          { step: 'WORK', line: 'Pay deposit. Work starts.' },
          { step: 'PAY', line: 'Balance on delivery.' }
        ].map((s, i) => (
          <li key={s.step} className="rounded-2xl border border-line bg-white p-3 shadow-sm">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-navy text-xs font-bold text-white" aria-hidden="true">{i + 1}</span>
            <p className="mt-2 text-xs font-bold tracking-wide text-navy">{s.step}</p>
            <p className="text-xs text-muted">{s.line}</p>
          </li>
        ))}
      </ol>

      <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="project-info-h">
        <h2 id="project-info-h" className="flex items-center gap-2 text-lg font-bold text-navy"><FileText size={20} className="text-brand" aria-hidden="true" /> Project information</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Project</dt>
            <dd className="break-words text-base font-semibold text-navy">{t.project_name}</dd>
          </div>
          <div className="min-w-0 border-l border-line pl-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Status</dt>
            <dd className="mt-1">
              {view.status === 'awaiting_approval' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-bg px-2.5 py-1 text-xs font-semibold text-warn"><span className="h-2 w-2 rounded-full bg-current" aria-hidden="true" /> Awaiting approval</span>
              ) : view.status === 'declined' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-bad-bg px-2.5 py-1 text-xs font-semibold text-bad"><XCircle size={14} aria-hidden="true" /> Declined</span>
              ) : view.status === 'expired' ? (
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">Expired</span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">
                  <CheckCircle2 size={14} aria-hidden="true" /> {view.status === 'completed' ? 'Approved and marked completed by the sender' : 'Approved'}</span>
              )}
              <span className="mt-1 block text-xs text-muted">Version {view.version}</span>
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Service provider</dt>
            <dd className="break-words text-base font-semibold text-navy">{view.creator_name}</dd>
          </div>
          <div className="min-w-0 border-l border-line pl-4">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Agreed price</dt>
            <dd className="text-lg font-bold text-navy">{compactMoney(t.amount_minor, t.currency)}</dd>
          </div>
          <div className="col-span-2 flex items-center gap-3">
            <Calendar size={22} className="shrink-0 text-muted" aria-hidden="true" />
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-muted">Delivery date</dt>
              <dd className="text-base font-semibold text-navy">{formatPlainDate(t.delivery_date)}</dd>
            </div>
          </div>
        </dl>
        <div className="mt-4 border-t border-line pt-4">
          <h2 id="work-h" className="text-lg font-bold text-navy">Work and deliverables</h2>
          <ul className="mt-3 space-y-2.5">
            {deliverableItems.map((item, i) => (
              <li key={`${i}-${item}`} className="flex items-start gap-3 text-sm text-ink">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white" aria-hidden="true"><Check size={13} strokeWidth={3} /></span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        </div>
        {view.approval ? <p className="mt-4 text-sm text-muted">Approved by {view.approval.approved_by_name} on <LocalTime iso={view.approval.approved_at} />. {describeIdentity(view.approval).label}: {describeIdentity(view.approval).detail}</p> : null}
        {view.business?.phone ? (
          <p className="mt-3 text-sm text-muted">Contact {view.creator_name}: <a className="font-medium text-brand" href={`tel:${view.business.phone.replace(/[^+\d]/g, '')}`}>{view.business.phone}</a></p>
        ) : null}
      </section>

      {(pendingAgreement || view.status === 'approved' || view.refund) ? (
        <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="deposit-h">
          <h2 id="deposit-h" className="flex items-center gap-2 text-lg font-bold text-navy"><Wallet size={20} className="text-brand" aria-hidden="true" /> {view.refund ? 'Deposit' : 'Pay your deposit'}</h2>
          <p className="mt-1 text-sm text-muted">{view.refund ? 'Card · Paystack · 50% of ' + money(t.amount_minor) + '.' : 'Card · Paystack · 50% of ' + money(t.amount_minor) + ' · work starts after payment.'}</p>
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted">Total</dt><dd className="font-semibold text-navy">{money(t.amount_minor)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Deposit due now (50%)</dt><dd className="font-semibold text-navy">{money(depositMinor)}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Balance on delivery</dt><dd className="font-semibold text-navy">{money(balanceMinor)}</dd></div>
          </dl>
          {view.deposit ? (
            <div className="mt-4 space-y-1 rounded-xl bg-ok-bg p-3 text-sm text-ok">
              <p className="font-semibold">Deposit paid: {money(view.deposit.amount_minor)} on <LocalTime iso={view.deposit.paid_at} />.</p>
              <p>Balance due on delivery: {money(t.amount_minor - view.deposit.amount_minor)}.</p>
            </div>
          ) : (
            <form action={startDepositCheckoutAction.bind(null, token)} className="mt-4 space-y-3">
              <div>
                <label htmlFor="deposit-email" className="label">Your email for the Paystack receipt</label>
                <input id="deposit-email" name="email" type="email" required maxLength={254} autoComplete="email" defaultValue={viewerEmail ?? ''} className="input" />
              </div>
              <button type="submit" className="btn-primary w-full">Pay {money(depositMinor)} deposit</button>
              <p className="text-xs text-muted">You pay on Paystack&apos;s secure page. The deposit is recorded only after Paystack confirms the payment.</p>
            </form>
          )}
          {view.refund ? (
            <div className={`mt-3 rounded-xl p-3 text-sm ${view.refund.status === 'refunded' ? 'bg-ok-bg text-ok' : view.refund.status === 'failed' ? 'bg-bad-bg text-bad' : 'bg-warn-bg text-warn'}`}>
              {view.refund.status === 'refunded' ? (
                <p className="font-semibold">Deposit refunded: {money(view.refund.amount_minor)}{view.refund.refunded_at ? <> on <LocalTime iso={view.refund.refunded_at} /></> : null}. It goes back to the card you paid with.</p>
              ) : view.refund.status === 'failed' ? (
                <p className="font-semibold">Refund failed — please contact the sender on WhatsApp so they can refund it manually in Paystack.</p>
              ) : (
                <p className="font-semibold">Deposit refund on its way: {money(view.refund.amount_minor)} is being sent back to the card you paid with.</p>
              )}
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="terms-h">
        <h2 id="terms-h" className="text-lg font-bold text-navy">Terms and details</h2>
        <dl className="mt-3 space-y-4 text-sm">
          <div><dt className="font-medium text-navy">Description</dt><dd className="whitespace-pre-wrap break-words">{t.description}</dd></div>
          <div className="grid grid-cols-2 gap-4">
            <div><dt className="font-medium text-navy">Included revisions</dt><dd>{t.included_revisions}</dd></div>
            <div><dt className="font-medium text-navy">Extra work</dt><dd className="break-words">{pricingLabel(t)}</dd></div>
          </div>
          {t.revision_definition ? <div><dt className="font-medium text-navy">What counts as a revision</dt><dd className="whitespace-pre-wrap break-words">{t.revision_definition}</dd></div> : null}
          {t.excluded_work ? <div><dt className="font-medium text-navy">Work not included</dt><dd className="whitespace-pre-wrap break-words">{t.excluded_work}</dd></div> : null}
          {t.payment_terms_text ? <div><dt className="font-medium text-navy">Payment terms (information only)</dt><dd className="whitespace-pre-wrap break-words">{t.payment_terms_text}</dd></div> : null}
        </dl>
      </section>

      <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="revisions-h">
        <h2 id="revisions-h" className="text-lg font-bold text-navy">Revisions</h2>
        {(() => {
          const used = view.revisions_used ?? 0;
          const left = Math.max(0, t.included_revisions - used);
          const extra = Math.max(0, used - t.included_revisions);
          return (
            <>
              <p className="mt-2 text-sm"><span className="font-semibold text-navy">{left} of {t.included_revisions} revision{t.included_revisions === 1 ? '' : 's'} left ({used} used).</span> {pricingLabel(t)}.</p>
              {extra > 0 ? <p className="mt-1 text-sm text-muted">{extra} extra revision{extra === 1 ? '' : 's'} beyond what is included — priced in the change you approved.</p> : null}
            </>
          );
        })()}
        <a href={changeWhatsAppHref} target="_blank" rel="noopener noreferrer" className="btn-secondary mt-3 inline-flex items-center gap-2"><MessageCircle size={16} aria-hidden="true" /> Request change on WhatsApp</a>
      </section>

      <CustomerFiles files={files} />

      <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="proof-h">
        <h2 id="proof-h" className="flex items-center gap-2 text-lg font-bold text-navy"><ShieldCheck size={20} className="text-brand" aria-hidden="true" /> Verified proof</h2>
        {view.approval ? (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted">Approved by</dt><dd className="font-semibold text-navy">{view.approval.approved_by_name}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Date and time</dt><dd className="font-semibold text-navy"><LocalTime iso={view.approval.approved_at} /></dd></div>
            <div><dt className="text-muted">Identity</dt><dd className="font-semibold text-navy">{describeIdentity(view.approval).label}</dd><dd className="text-muted">{describeIdentity(view.approval).detail}</dd></div>
          </dl>
        ) : (
          <dl className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-muted">Approved</dt><dd className="font-semibold text-navy">Waiting for approval</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-muted">Date and time saved</dt><dd className="text-muted">—</dd></div>
            <div><dt className="text-muted">Identity</dt><dd className="text-muted">—</dd></div>
          </dl>
        )}
        <div className="mt-4 border-t border-line pt-4">
          {proofRecords.length === 0 ? (
            <p className="text-sm text-muted">No locked records yet. This agreement was created before verified proof was added, so the timeline below comes from the agreement record.</p>
          ) : (
            <>
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Verification</dt><dd className="font-semibold text-navy">{chain.verified ? 'Verified by WhatsApp code' : 'Not verified by code'}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Chain check</dt><dd className={`font-semibold ${chain.ok ? 'text-ok' : 'text-bad'}`}>{chain.ok ? 'Intact' : 'FAILED — a record was changed'}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Changes detected</dt><dd className="font-semibold text-navy">{chain.changeCount}</dd></div>
                <div><dt className="text-xs font-semibold uppercase tracking-wide text-muted">Proof strength</dt><dd className="font-semibold text-navy">{chain.strength}</dd></div>
              </dl>
              <p className="mt-3 text-xs text-muted">Final fingerprint: <code className="break-all">{chain.lastHash ?? '—'}</code></p>
              <ol className="mt-3 space-y-2 border-l-2 border-line pl-4">
                {[...proofRecords].reverse().map((r) => (
                  <li key={r.id} className="text-sm">
                    <p className="font-semibold text-navy">{proofEventLabel(r.event_type)}{r.version_number !== null ? ` (v${r.version_number})` : ''}</p>
                    <p className="text-muted"><LocalTime iso={r.created_at} />{r.actor_name ? ` · ${r.actor_name}` : ''}{r.verification_method === 'whatsapp_code' ? ` · WhatsApp code to ${maskPhone(r.verified_phone)}` : ''}</p>
                    <p className="text-xs text-muted">Fingerprint {proofHashShort(r.hash)}</p>
                  </li>
                ))}
              </ol>
            </>
          )}
          <a href={`/a/${token}/proof`} className="btn-secondary mt-4 inline-flex items-center gap-2"><FileText size={16} aria-hidden="true" /> Download my PDF proof</a>
          <p className="mt-2 text-xs text-muted">This is proof of approval, not a legal signature or an identity-document check. No account needed.</p>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="progress-h">
        <h2 id="progress-h" className="text-lg font-bold text-navy">Work progress</h2>
        {(() => {
          const pct = view.progress_percent ?? 0;
          const updates = view.progress ?? [];
          return (
            <>
              <div className="mt-3">
                <div className="flex items-center justify-between text-sm"><span className="font-medium text-navy">Work progress</span><span className="text-muted">{pct}%</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Work progress">
                  <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                </div>
              </div>
              {updates.length > 0 ? (
                <ol className="mt-4 space-y-3 border-l-2 border-line pl-4">
                  {updates.map((u, i) => (
                    <li key={`${u.created_at}-${i}`} className="text-sm">
                      <p className="font-semibold text-navy">{u.percent}%</p>
                      <p className="whitespace-pre-wrap text-ink">{u.body}</p>
                      <p className="text-xs text-muted"><LocalTime iso={u.created_at} /></p>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-2 text-sm text-muted">No progress updates yet. The sender posts updates here as the work moves.</p>
              )}
              {viewerEmail && !whatsappOptedIn ? (
                <p className="mt-3 text-sm text-muted">Want progress updates on WhatsApp? Turn it on in <Link href="/dashboard/settings" className="font-semibold text-brand">Settings</Link>.</p>
              ) : null}
              <p className="mt-3 text-sm text-muted">Register to follow this work and get every update. <Link href="/signup" className="font-semibold text-brand">Create a free account</Link> or <Link href="/signin?next=/portal" className="font-semibold text-brand">log in</Link> with the same email the business has for you to keep this agreement in one place.</p>
            </>
          );
        })()}
      </section>

      {pendingAgreement ? (
        <section className="space-y-4 rounded-2xl border border-brand/20 bg-brand-soft/60 p-4">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 size={24} className="mt-0.5 shrink-0 text-navy" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-navy">Your decision</h2>
              <p className="text-sm text-muted">Please confirm whether you agree with these details.</p>
            </div>
          </div>
          {/* Verification sits OUTSIDE the decision form: a form inside a form
              is invalid HTML, and the browser silently drops the inner one, so
              the "Continue without a code" button did nothing. */}
          <VerificationCard
            token={token}
            purpose="agreement_approval"
            changeId={null}
            whatsappReady={whatsappReady}
            codeSent={codeSent && codePurpose === 'agreement_approval'}
            ticket={agreementTicket}
          />
          <form action={decideAgreementAction.bind(null, token)} className="space-y-4">
            <input type="hidden" name="version" value={view.version} />
            {searchParams.ticket ? <input type="hidden" name="otp_ticket" value={searchParams.ticket} /> : null}
            <IdentityNote token={token} email={viewerEmail} />
            <DecisionFields clarifyHint="Required if you request changes or ask a question. Optional if you decline." />
            {preview ? null : (
              <div className={STACK}>
                <SubmitButton name="decision" value="approve" className="w-full">Approve agreement</SubmitButton>
                <SubmitButton name="decision" value="clarify" variant="secondary" className={OUTLINE}>Request changes</SubmitButton>
                <SubmitButton name="decision" value="decline" variant="secondary" className={SOFT}>Decline agreement</SubmitButton>
              </div>
            )}
            <p className="text-center text-xs text-muted">Nothing is final until you choose.</p>
          </form>
        </section>
      ) : null}

      {view.status === 'approved' && view.change ? (
        <div className="card space-y-4">
          <h2 className="text-lg">A change was proposed</h2>
          <p className="text-sm"><span className="font-medium text-navy">What is changing:</span> {view.change.description}</p>
          <p className="text-sm"><span className="font-medium text-navy">Reason:</span> {view.change.reason}</p>
          {view.change.notes_for_customer ? <p className="text-sm"><span className="font-medium text-navy">Note:</span> {view.change.notes_for_customer}</p> : null}
          <ComparisonTable rows={compareTerms(t, view.change.proposed_terms, view.original_terms)} difference={priceDifference(t, view.change.proposed_terms)} />
          {(view.change.extra_revision_fee_minor ?? 0) > 0 ? (
            <p className="text-sm text-muted">Includes an extra revision fee of {money(view.change.extra_revision_fee_minor as number)}. It is added to the new total above — you pay it as part of the project total, not as a separate charge.</p>
          ) : null}
          <p className="text-sm text-muted">The terms above under &quot;Current approved&quot; stay in force unless you approve this change.</p>
          <VerificationCard
            token={token}
            purpose="change_approval"
            changeId={view.change.id}
            whatsappReady={whatsappReady}
            codeSent={codeSent && codePurpose === 'change_approval' && codeChange === view.change.id}
            ticket={changeTicket}
          />
          <form action={decideChangeAction.bind(null, token)} className="space-y-4">
            <input type="hidden" name="change_id" value={view.change.id} />
            {searchParams.ticket ? <input type="hidden" name="otp_ticket" value={searchParams.ticket} /> : null}
            <IdentityNote token={token} email={viewerEmail} />
            <DecisionFields clarifyHint="Required if you ask for clarification. Optional if you reject." />
            {preview ? null : (
              <div className={STACK}>
                <SubmitButton name="decision" value="approve" className="w-full">Approve change</SubmitButton>
                <SubmitButton name="decision" value="clarify" variant="secondary" className={OUTLINE}>Request clarification</SubmitButton>
                <SubmitButton name="decision" value="reject" variant="secondary" className={SOFT}>Reject change</SubmitButton>
              </div>
            )}
          </form>
        </div>
      ) : null}
    </Shell>
  );
}
