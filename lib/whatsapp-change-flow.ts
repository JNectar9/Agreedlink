// WhatsApp-native change flow — server orchestration for the inbound webhook,
// the change-proposal send, and the deposit confirmation.
//
// WhatsApp only carries the messages. Every decision is recorded the same way
// as the link flow: the same customer_decide_change database function, the
// same OTP codes, the same hash-chained proof ledger. Approving in WhatsApp
// and approving on the agreement page end up in exactly the same place.
//
// Nothing here throws to the caller: every send and every lookup is
// best-effort and logged. The webhook always answers 200, and the link flow
// keeps working when WhatsApp is not configured.
import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { customerUrl } from '@/lib/links';
import { isValidWhatsAppNumber, toWhatsAppDigits } from '@/lib/site';
import {
  appendProofRecord,
  consumeProofOtp,
  otpStatus,
  requestProofOtp,
  whatsappProofReady,
  type OtpRow
} from '@/lib/proof';
import {
  sendWhatsAppInteractive,
  sendWhatsAppTemplate,
  sendWhatsAppText
} from '@/lib/whatsapp';
import {
  buildBalanceDueBody,
  buildBalancePaidBody,
  buildButtonId,
  buildChangeApprovedBody,
  buildChangeProposalBody,
  buildChangeProposalInteractiveBody,
  buildChangeRejectedBody,
  buildCodeExpiredText,
  buildCodeOnPageText,
  buildCodeSentText,
  buildDepositReceivedBody,
  buildDisputeRaisedBody,
  buildMessageReceivedText,
  buildSettlementAgreedBody,
  buildSettlementProposedBody,
  buildWrongCodeText,
  extractCode,
  parseButtonAction,
  type InboundMessage
} from '@/lib/whatsapp-inbound';

type AdminDb = ReturnType<typeof createAdminClient>;

type ChangeRow = {
  id: string;
  agreement_id: string;
  status: string;
  description: string;
  proposed_terms: { amount_minor?: number; delivery_date?: string };
};

type AgreementRow = {
  id: string;
  project_name: string;
  client_name: string;
  client_email: string | null;
  customer_id: string | null;
  owner_id: string;
  status: string;
  currency: string;
  current_amount_minor: number;
  current_version: number;
  revisions_used: number;
};

const OPEN_CHANGE = ['pending', 'clarification_requested'];

// ---------------------------------------------------------------- lookups
/** The customer's WhatsApp number for an agreement: the linked customer record first, then the number a code was last sent to. */
export async function resolveCustomerPhone(agreementId: string, db: AdminDb = createAdminClient()): Promise<string | null> {
  const { data: agreement } = await db.from('agreements').select('customer_id').eq('id', agreementId).maybeSingle();
  const customerId = (agreement as { customer_id?: string | null } | null)?.customer_id ?? null;
  if (customerId) {
    const { data: customer } = await db.from('customers').select('phone').eq('id', customerId).maybeSingle();
    const digits = toWhatsAppDigits(String((customer as { phone?: string } | null)?.phone ?? ''));
    if (isValidWhatsAppNumber(digits)) return digits;
  }
  const { data: otp } = await db
    .from('proof_otp_codes')
    .select('phone')
    .eq('agreement_id', agreementId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const digits = toWhatsAppDigits(String((otp as { phone?: string } | null)?.phone ?? ''));
  return isValidWhatsAppNumber(digits) ? digits : null;
}

/** The customer's agreement link, or null when there is no active link. */
export async function customerUrlForAgreement(agreementId: string, db: AdminDb = createAdminClient()): Promise<string | null> {
  const { data: link } = await db
    .from('share_links')
    .select('token_ciphertext')
    .eq('agreement_id', agreementId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const ciphertext = (link as { token_ciphertext?: string } | null)?.token_ciphertext;
  if (!ciphertext) return null;
  return customerUrl(ciphertext)?.url ?? null;
}

async function loadAgreement(agreementId: string, db: AdminDb): Promise<AgreementRow | null> {
  const { data } = await db
    .from('agreements')
    .select('id, project_name, client_name, client_email, customer_id, owner_id, status, currency, current_amount_minor, current_version, revisions_used')
    .eq('id', agreementId)
    .maybeSingle();
  return (data ?? null) as AgreementRow | null;
}

async function loadChange(changeId: string, db: AdminDb): Promise<ChangeRow | null> {
  const { data } = await db
    .from('change_requests')
    .select('id, agreement_id, status, description, proposed_terms')
    .eq('id', changeId)
    .maybeSingle();
  return (data ?? null) as ChangeRow | null;
}

async function latestOtp(
  filter: { agreementId?: string; phone?: string; purpose?: string; changeRequestId?: string },
  db: AdminDb
): Promise<OtpRow | null> {
  let q = db.from('proof_otp_codes').select('*').order('created_at', { ascending: false }).limit(1);
  if (filter.agreementId) q = q.eq('agreement_id', filter.agreementId);
  if (filter.phone) q = q.eq('phone', filter.phone);
  if (filter.purpose) q = q.eq('purpose', filter.purpose);
  if (filter.changeRequestId) q = q.eq('change_request_id', filter.changeRequestId);
  const { data } = await q.maybeSingle();
  return (data ?? null) as OtpRow | null;
}

/** The agreement a WhatsApp number belongs to: a code sent to that number first, then the linked customer record. */
async function agreementForPhone(phone: string, db: AdminDb): Promise<AgreementRow | null> {
  const otp = await latestOtp({ phone }, db);
  if (otp) {
    const agreement = await loadAgreement(otp.agreement_id, db);
    if (agreement && (agreement.status === 'approved' || agreement.status === 'awaiting_approval')) return agreement;
  }
  const { data: customers } = await db.from('customers').select('id, phone').neq('phone', '').limit(500);
  const ids = ((customers ?? []) as { id: string; phone: string }[])
    .filter((c) => toWhatsAppDigits(c.phone ?? '') === phone)
    .map((c) => c.id);
  if (ids.length === 0) return null;
  const { data: agreements } = await db
    .from('agreements')
    .select('id, project_name, client_name, client_email, customer_id, owner_id, status, currency, current_amount_minor, current_version, revisions_used')
    .in('customer_id', ids)
    .in('status', ['approved', 'awaiting_approval'])
    .order('updated_at', { ascending: false })
    .limit(1);
  const rows = (agreements ?? []) as AgreementRow[];
  return rows[0] ?? null;
}

// ---------------------------------------------------------------- proposal send
export type ProposalSendResult =
  | { ok: true; channel: 'interactive' | 'template' }
  | { ok: false; reason: 'whatsapp_not_configured' | 'no_phone' | 'no_link' | 'send_failed'; message?: string };

/**
 * Send a proposed change to the customer on WhatsApp, with Approve / See
 * details / Reject buttons. Tries the interactive message first; when Meta
 * refuses it (usually the 24-hour window has closed) it falls back to the
 * template message with the same text and the link. When WhatsApp is not
 * configured, or the customer's number or link is unknown, it quietly does
 * nothing and the link flow still works — the caller never fails on this.
 */
export async function sendChangeProposalWhatsApp(
  input: {
    agreementId: string;
    changeId: string;
    projectName: string;
    description: string;
    currency: string;
    currentMinor: number;
    newMinor: number;
    deltaMinor: number;
    currentDate: string;
    newDate: string;
  },
  db: AdminDb = createAdminClient()
): Promise<ProposalSendResult> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const url = await customerUrlForAgreement(input.agreementId, db);
  if (!url) return { ok: false, reason: 'no_link' };

  const interactive = await sendWhatsAppInteractive(
    phone,
    buildChangeProposalInteractiveBody({
      creator: 'AgreedLink',
      project: input.projectName,
      description: input.description,
      currency: input.currency,
      currentMinor: input.currentMinor,
      newMinor: input.newMinor,
      deltaMinor: input.deltaMinor
    }),
    [
      { id: buildButtonId('approve', input.changeId), title: 'Approve change' },
      { id: buildButtonId('details', input.changeId), title: 'See details' },
      { id: buildButtonId('reject', input.changeId), title: 'Reject' }
    ]
  );
  if (interactive.ok) return { ok: true, channel: 'interactive' };
  console.error('[whatsapp-change] interactive proposal failed, falling back to template', interactive.error);

  const templated = await sendWhatsAppTemplate(
    phone,
    'agreedlink_change_proposal',
    buildChangeProposalBody({
      creator: 'AgreedLink',
      project: input.projectName,
      description: input.description,
      currency: input.currency,
      currentMinor: input.currentMinor,
      newMinor: input.newMinor,
      deltaMinor: input.deltaMinor,
      currentDate: input.currentDate,
      newDate: input.newDate,
      url
    })
  );
  if (templated.ok) return { ok: true, channel: 'template' };
  console.error('[whatsapp-change] template proposal failed', templated.error);
  return { ok: false, reason: 'send_failed', message: templated.error };
}

// ---------------------------------------------------------------- decide via WhatsApp
export type DecideViaWhatsAppResult =
  | {
      ok: true;
      decision: 'approve' | 'reject';
      projectName: string;
      amountMinor: number;
      currency: string;
      version: number;
      revisionsUsed: number;
      revisionsIncluded: number;
    }
  | { ok: false; error: string };

/**
 * Decide a change exactly the way the agreement page does: the same
 * customer_decide_change database function, so the version move, the
 * revision counter and the terms update identically. Then lock the decision
 * into the proof chain, with verification_method 'whatsapp_code' on an
 * approval. A failed append is logged, never allowed to undo the decision.
 */
export async function decideChangeViaWhatsApp(
  input: { agreementId: string; changeId: string; decision: 'approve' | 'reject'; name: string; phone: string },
  db: AdminDb = createAdminClient()
): Promise<DecideViaWhatsAppResult> {
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, error: 'not_found' };
  const { data: link } = await db
    .from('share_links')
    .select('token_hash')
    .eq('agreement_id', input.agreementId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const tokenHash = (link as { token_hash?: string } | null)?.token_hash;
  if (!tokenHash) return { ok: false, error: 'no_link' };

  const { data, error } = await db.rpc('customer_decide_change', {
    p_token_hash: tokenHash,
    p_change: input.changeId,
    p_decision: input.decision,
    p_name: input.name,
    p_email: agreement.client_email ?? '',
    p_message: '',
    p_user_id: null,
    p_verified_email: null,
    ...(input.decision === 'approve' ? { p_auth_method: 'whatsapp_code' } : {})
  });
  if (error) {
    console.error('[whatsapp-change] decide failed', error.message);
    return { ok: false, error: 'default' };
  }
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (!result.ok) return { ok: false, error: String(result.error ?? 'default') };

  const fresh = await loadAgreement(input.agreementId, db);
  const amountMinor = fresh?.current_amount_minor ?? agreement.current_amount_minor;
  const currency = fresh?.currency ?? agreement.currency;
  const version = fresh?.current_version ?? agreement.current_version;
  const revisionsUsed = fresh?.revisions_used ?? agreement.revisions_used;
  let revisionsIncluded = 0;
  if (fresh) {
    const { data: versionRow } = await db
      .from('agreement_versions')
      .select('terms')
      .eq('agreement_id', input.agreementId)
      .eq('version_number', version)
      .maybeSingle();
    revisionsIncluded = Number((versionRow as { terms?: { included_revisions?: number } } | null)?.terms?.included_revisions ?? 0);
  }
  if (input.decision === 'approve') {
    await appendProofRecord({
      agreementId: input.agreementId,
      eventType: 'change_approved',
      versionNumber: version,
      actorType: 'customer',
      actorName: input.name,
      verificationMethod: 'whatsapp_code',
      verifiedPhone: input.phone || null,
      device: 'WhatsApp',
      detail: { amount_minor: amountMinor, currency, version, change_id: input.changeId }
    }, db);
  } else {
    await appendProofRecord({
      agreementId: input.agreementId,
      eventType: 'change_rejected',
      versionNumber: version,
      actorType: 'customer',
      actorName: input.name,
      device: 'WhatsApp',
      detail: { amount_minor: amountMinor, currency, version, change_id: input.changeId }
    }, db);
  }
  return {
    ok: true,
    decision: input.decision,
    projectName: agreement.project_name,
    amountMinor,
    currency,
    version,
    revisionsUsed,
    revisionsIncluded
  };
}

// ---------------------------------------------------------------- client-started change
/** Store a customer's WhatsApp message as a change request and tell the freelancer in-app. */
export async function recordClientMessage(
  input: { agreementId: string; body: string; authorName: string },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean }> {
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false };
  const { error } = await db.from('customer_messages').insert({
    agreement_id: input.agreementId,
    change_request_id: null,
    body: input.body.slice(0, 2000),
    author_name: input.authorName.slice(0, 120)
  });
  if (error) {
    console.error('[whatsapp-change] could not store customer message', error.message);
    return { ok: false };
  }
  // Best-effort: the message row is the record; the notification is a nudge.
  const { error: notifyError } = await db.rpc('_notify', {
    p_owner: agreement.owner_id,
    p_agreement: input.agreementId,
    p_type: 'customer_message',
    p_title: 'WhatsApp message',
    p_body: `${input.authorName}: ${input.body.slice(0, 200)}`
  });
  if (notifyError) console.error('[whatsapp-change] could not notify owner', notifyError.message);
  return { ok: true };
}

// ---------------------------------------------------------------- deposit confirmation
/**
 * Tell the customer on WhatsApp that a deposit was received, with the balance
 * left. Called from the Paystack webhook after a deposit is recorded. Quietly
 * does nothing when WhatsApp is not configured or the number is unknown.
 */
export async function sendDepositConfirmationWhatsApp(
  input: { agreementId: string; paidMinor: number; currency: string },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const balanceMinor = Math.max(0, agreement.current_amount_minor - input.paidMinor);
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_deposit_received',
    buildDepositReceivedBody({
      project: agreement.project_name,
      currency: input.currency,
      paidMinor: input.paidMinor,
      balanceMinor
    })
  );
  if (!sent.ok) console.error('[whatsapp-change] deposit confirmation failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

// ---------------------------------------------------------------- flexible payments
/**
 * Tell the customer on WhatsApp that the balance was paid. Best-effort only:
 * quietly does nothing when WhatsApp is not configured or the number is
 * unknown. Never throws to the caller.
 */
export async function sendBalancePaidWhatsApp(
  input: { agreementId: string; paidMinor: number; currency: string; totalMinor: number },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_balance_paid',
    buildBalancePaidBody({ project: agreement.project_name, currency: input.currency, paidMinor: input.paidMinor, totalMinor: input.totalMinor })
  );
  if (!sent.ok) console.error('[whatsapp-change] balance paid confirmation failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

/** Tell the customer on WhatsApp that the balance is due, with the Pay link. Best-effort only; never throws. */
export async function sendBalanceDueWhatsApp(
  input: { agreementId: string; balanceMinor: number; currency: string; dueLabel: string },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const url = await customerUrlForAgreement(input.agreementId, db);
  if (!url) return { ok: false, reason: 'no_link' };
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_balance_due',
    buildBalanceDueBody({ project: agreement.project_name, currency: input.currency, balanceMinor: input.balanceMinor, dueLabel: input.dueLabel, url })
  );
  if (!sent.ok) console.error('[whatsapp-change] balance due reminder failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

/** Tell the other side on WhatsApp that a settlement was proposed, with the refund figure and the link. Best-effort only; never throws. */
export async function sendSettlementProposedWhatsApp(
  input: { agreementId: string; refundMinor: number; workMinor: number; expensesMinor: number; currency: string; toCustomer: boolean },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const url = await customerUrlForAgreement(input.agreementId, db);
  if (!url) return { ok: false, reason: 'no_link' };
  if (!input.toCustomer) return { ok: false, reason: 'no_phone' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_settlement_proposed',
    buildSettlementProposedBody({
      project: agreement.project_name,
      currency: input.currency,
      refundMinor: input.refundMinor,
      workMinor: input.workMinor,
      expensesMinor: input.expensesMinor,
      url
    })
  );
  if (!sent.ok) console.error('[whatsapp-change] settlement proposal failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

/** Tell the customer on WhatsApp that a settlement was agreed, with the refund figure. Best-effort only; never throws. */
export async function sendSettlementAgreedWhatsApp(
  input: { agreementId: string; refundMinor: number; currency: string },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_settlement_agreed',
    buildSettlementAgreedBody({ project: agreement.project_name, currency: input.currency, refundMinor: input.refundMinor })
  );
  if (!sent.ok) console.error('[whatsapp-change] settlement agreed confirmation failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

/** Tell the other side on WhatsApp that a dispute was raised. Best-effort only; never throws. */
export async function sendDisputeRaisedWhatsApp(
  input: { agreementId: string; reason: string; toCustomer: boolean },
  db: AdminDb = createAdminClient()
): Promise<{ ok: boolean; reason?: string }> {
  if (!(await whatsappProofReady(db))) return { ok: false, reason: 'whatsapp_not_configured' };
  const agreement = await loadAgreement(input.agreementId, db);
  if (!agreement) return { ok: false, reason: 'not_found' };
  const url = await customerUrlForAgreement(input.agreementId, db);
  if (!url) return { ok: false, reason: 'no_link' };
  if (!input.toCustomer) return { ok: false, reason: 'no_phone' };
  const phone = await resolveCustomerPhone(input.agreementId, db);
  if (!phone) return { ok: false, reason: 'no_phone' };
  const sent = await sendWhatsAppTemplate(
    phone,
    'agreedlink_dispute_raised',
    buildDisputeRaisedBody({ project: agreement.project_name, reason: input.reason, url })
  );
  if (!sent.ok) console.error('[whatsapp-change] dispute raised failed', sent.error);
  return { ok: sent.ok, reason: sent.ok ? undefined : 'send_failed' };
}

// ---------------------------------------------------------------- inbound router
export type InboundHandleResult = { handled: boolean; reason: string };

async function replyText(phone: string, text: string): Promise<void> {
  try {
    const sent = await sendWhatsAppText(phone, text);
    if (!sent.ok) console.error('[whatsapp-change] reply failed', sent.error);
  } catch (err) {
    console.error('[whatsapp-change] reply threw', err instanceof Error ? err.message : 'unknown error');
  }
}

async function logInbound(msg: InboundMessage, db: AdminDb): Promise<boolean> {
  try {
    const { error } = await db.from('whatsapp_inbound_messages').insert({
      message_id: msg.messageId,
      phone: msg.from,
      kind: msg.kind,
      body: msg.kind === 'button_reply' ? (msg.buttonId ?? '') : msg.text.slice(0, 2000)
    });
    if (error) {
      if (error.code === '23505') return false; // already handled
      // Table missing (migration not run yet) or another write problem:
      // log and carry on without dedupe, never block the message.
      console.error('[whatsapp-change] could not log inbound message', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.error('[whatsapp-change] could not log inbound message', err instanceof Error ? err.message : 'unknown error');
    return true;
  }
}

/**
 * Act on one incoming WhatsApp message. Never throws: every branch ends in a
 * result, and a failed send is logged, never retried here. The route always
 * answers 200 so Meta stops retrying.
 */
export async function handleWhatsAppInboundMessage(
  msg: InboundMessage,
  db: AdminDb = createAdminClient()
): Promise<InboundHandleResult> {
  if (msg.kind === 'unsupported') return { handled: true, reason: 'unsupported' };
  const isNew = await logInbound(msg, db);
  if (!isNew) return { handled: false, reason: 'duplicate' };

  if (msg.kind === 'button_reply') return handleButtonReply(msg, db);
  return handleTextMessage(msg, db);
}

async function handleButtonReply(msg: InboundMessage, db: AdminDb): Promise<InboundHandleResult> {
  const parsed = parseButtonAction(msg.buttonId);
  if (!parsed) return { handled: true, reason: 'unknown_button' };
  const change = await loadChange(parsed.changeId, db);
  if (!change) return { handled: true, reason: 'change_not_found' };
  const agreement = await loadAgreement(change.agreement_id, db);
  if (!agreement) return { handled: true, reason: 'agreement_not_found' };
  const name = agreement.client_name;
  const url = await customerUrlForAgreement(agreement.id, db);

  if (parsed.action === 'details') {
    await replyText(msg.from, url ? `Review the full proposal here: ${url}` : 'Open your agreement link to review the full proposal.');
    return { handled: true, reason: 'details_sent' };
  }

  if (parsed.action === 'reject') {
    if (!OPEN_CHANGE.includes(change.status)) {
      await replyText(msg.from, 'This proposal is no longer open.');
      return { handled: true, reason: 'change_not_open' };
    }
    const decided = await decideChangeViaWhatsApp({ agreementId: agreement.id, changeId: change.id, decision: 'reject', name, phone: msg.from }, db);
    if (!decided.ok) {
      await replyText(msg.from, 'This proposal is no longer open.');
      return { handled: true, reason: 'decide_failed' };
    }
    await replyText(msg.from, buildChangeRejectedBody({ project: agreement.project_name }));
    return { handled: true, reason: 'change_rejected' };
  }

  // Approve: send the 6-digit code on WhatsApp, the same code as the link flow.
  if (!OPEN_CHANGE.includes(change.status)) {
    await replyText(msg.from, 'This proposal is no longer open.');
    return { handled: true, reason: 'change_not_open' };
  }
  const existing = await latestOtp({ agreementId: agreement.id, purpose: 'change_approval', changeRequestId: change.id }, db);
  if (existing && otpStatus(existing) === 'active') {
    await replyText(msg.from, 'Your code was already sent. Reply with the 6 digits.');
    return { handled: true, reason: 'code_already_sent' };
  }
  const requested = await requestProofOtp({ agreementId: agreement.id, changeRequestId: change.id, purpose: 'change_approval', phone: msg.from, db });
  if (requested.ok) {
    const newMinor = Number(change.proposed_terms?.amount_minor ?? agreement.current_amount_minor);
    await replyText(msg.from, buildCodeSentText({ project: agreement.project_name, currency: agreement.currency, newMinor }));
    return { handled: true, reason: 'code_sent' };
  }
  if (requested.error === 'too_soon') {
    await replyText(msg.from, 'A code was just sent. Reply with the 6 digits.');
    return { handled: true, reason: 'code_too_soon' };
  }
  if (requested.error === 'too_many') {
    await replyText(msg.from, 'Too many codes were sent. Try again in an hour.');
    return { handled: true, reason: 'code_too_many' };
  }
  // WhatsApp not set up, or the send failed: fall back to the link flow.
  await replyText(msg.from, url ? `WhatsApp codes are not set up. Approve here: ${url}` : 'WhatsApp codes are not set up. Approve on your agreement link.');
  return { handled: true, reason: `code_${requested.error}` };
}

async function handleTextMessage(msg: InboundMessage, db: AdminDb): Promise<InboundHandleResult> {
  const code = extractCode(msg.text);
  if (!code) {
    // A plain message starts a change request: store it and tell the freelancer.
    const agreement = await agreementForPhone(msg.from, db);
    if (!agreement) return { handled: true, reason: 'unknown_sender' };
    await recordClientMessage({ agreementId: agreement.id, body: msg.text, authorName: agreement.client_name }, db);
    await replyText(msg.from, buildMessageReceivedText());
    return { handled: true, reason: 'change_request_stored' };
  }

  // A 6-digit reply is a code attempt — but only for a change code. A code
  // for the first approval belongs on the agreement page, never here.
  const latest = await latestOtp({ phone: msg.from }, db);
  if (!latest || otpStatus(latest) !== 'active') {
    const agreement = await agreementForPhone(msg.from, db);
    if (!agreement) return { handled: true, reason: 'unknown_sender' };
    await replyText(msg.from, 'There is no code waiting right now. Tap Approve change on the proposal and a new code will be sent.');
    return { handled: true, reason: 'no_active_code' };
  }
  if (latest.purpose !== 'change_approval') {
    await replyText(msg.from, buildCodeOnPageText());
    return { handled: true, reason: 'code_belongs_on_page' };
  }
  const consumed = await consumeProofOtp({
    agreementId: latest.agreement_id,
    changeRequestId: latest.change_request_id,
    purpose: 'change_approval',
    code,
    db
  });
  if (!consumed.ok) {
    if (consumed.error === 'wrong_code') {
      await replyText(msg.from, buildWrongCodeText(consumed.attemptsLeft));
      return { handled: true, reason: 'wrong_code' };
    }
    await replyText(msg.from, buildCodeExpiredText());
    return { handled: true, reason: `code_${consumed.error}` };
  }
  const agreement = await loadAgreement(latest.agreement_id, db);
  if (!agreement || !latest.change_request_id) {
    return { handled: true, reason: 'agreement_not_found' };
  }
  const decided = await decideChangeViaWhatsApp({
    agreementId: agreement.id,
    changeId: latest.change_request_id,
    decision: 'approve',
    name: agreement.client_name,
    phone: consumed.phone
  }, db);
  if (!decided.ok) {
    const url = await customerUrlForAgreement(agreement.id, db);
    await replyText(msg.from, url ? `That change is no longer open. See the current terms here: ${url}` : 'That change is no longer open.');
    return { handled: true, reason: 'decide_failed' };
  }
  const confirmed = await sendWhatsAppTemplate(
    msg.from,
    'agreedlink_change_approved',
    buildChangeApprovedBody({
      project: decided.projectName,
      currency: decided.currency,
      newMinor: decided.amountMinor,
      revisionsUsed: decided.revisionsUsed,
      revisionsIncluded: decided.revisionsIncluded
    })
  );
  if (!confirmed.ok) {
    // The change is approved and locked; the confirmation is a courtesy.
    // Fall back to a plain text reply inside the open window.
    await replyText(msg.from, buildChangeApprovedBody({
      project: decided.projectName,
      currency: decided.currency,
      newMinor: decided.amountMinor,
      revisionsUsed: decided.revisionsUsed,
      revisionsIncluded: decided.revisionsIncluded
    }));
  }
  return { handled: true, reason: 'change_approved' };
}
