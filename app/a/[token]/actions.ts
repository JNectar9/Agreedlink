'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { isServerConfigured, isSupabaseConfigured, siteUrl } from '@/lib/env';
import { hashToken, TOKEN_PATTERN } from '@/lib/tokens';
import { parseDecision, parseDisputeForm, parseNameMessage, parseSettlementProposal } from '@/lib/validation';
import { checkoutErrorCopy, initializePaystackTransaction, newPaystackReference } from '@/lib/paystack-checkout';
import { PAYSTACK_CURRENCIES } from '@/lib/money';
import { processPendingDepositRefund } from '@/lib/deposit-refunds';
import { errorCopy } from '@/messages/en';
import {
  appendProofRecord,
  consumeProofOtp,
  mintProofTicket,
  proofDevice,
  readProofTicket,
  requestProofOtp,
  whatsappProofReady,
  PROOF_TICKET_TTL_MINUTES,
  type ProofPurpose,
  type ProofTicket,
  type VerificationMethod
} from '@/lib/proof';
import { toWhatsAppDigits } from '@/lib/site';
import { sendSettlementAgreedWhatsApp } from '@/lib/whatsapp-change-flow';

type RpcResult = { ok: boolean; error?: string; decision?: string; refund_requested?: boolean };

function back(token: string, kind: 'error' | 'done', value: string): never {
  redirect(`/a/${token}?${kind}=${encodeURIComponent(value)}`);
}

/** Back to the code step, keeping the code form on screen. */
function otpBack(token: string, purpose: ProofPurpose, changeId: string | null, error: string, settlementId: string | null = null): never {
  const change = changeId ? `&change=${encodeURIComponent(changeId)}` : '';
  const settlement = settlementId ? `&settlement=${encodeURIComponent(settlementId)}` : '';
  redirect(`/a/${token}?code=sent&purpose=${purpose}${change}${settlement}&error=${encodeURIComponent(error)}`);
}

async function agreementForToken(token: string) {
  const db = createAdminClient();
  const { data: link } = await db
    .from('share_links')
    .select('agreement_id')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (!link) return null;
  const agreementId = String((link as { agreement_id: string }).agreement_id);
  const { data: agreement } = await db
    .from('agreements')
    .select('id, status, current_version, current_amount_minor, currency')
    .eq('id', agreementId)
    .maybeSingle();
  return (agreement ?? null) as {
    id: string;
    status: string;
    current_version: number;
    current_amount_minor: number;
    currency: string;
  } | null;
}

/**
 * If the customer is signed in with a CONFIRMED email, their identity is recorded with the decision. The identity comes
 * from the server-verified session, never from the form. Anyone else decides through the secure link with a typed name.
 * Email verification only means something while "Confirm email" stays switched on in Supabase.
 */
async function signedInIdentity(): Promise<{ p_user_id: string | null; p_verified_email: string | null }> {
  if (!isSupabaseConfigured()) return { p_user_id: null, p_verified_email: null };
  const {
    data: { user }
  } = await createClient().auth.getUser();
  if (user && user.email && user.email_confirmed_at) return { p_user_id: user.id, p_verified_email: user.email };
  return { p_user_id: null, p_verified_email: null };
}

async function call(token: string, fn: 'customer_decide_agreement' | 'customer_decide_change', args: Record<string, unknown>) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  if (!isServerConfigured()) back(token, 'error', 'This service is not configured yet.');
  const who = await signedInIdentity();
  const { data, error } = await createAdminClient().rpc(fn, { p_token_hash: hashToken(token), ...args, ...who });
  if (error) back(token, 'error', errorCopy('default'));
  return data as RpcResult;
}

// ---------------------------------------------------------------- verified proof: codes
function proofPurpose(formData: FormData): { purpose: ProofPurpose; changeId: string | null; settlementId: string | null } {
  const purpose = String(formData.get('purpose') ?? 'agreement_approval');
  const changeId = String(formData.get('change_id') ?? '').trim() || null;
  const settlementId = String(formData.get('settlement_id') ?? '').trim() || null;
  if (purpose === 'change_approval' && changeId && /^[0-9a-f-]{36}$/i.test(changeId)) {
    return { purpose: 'change_approval', changeId, settlementId: null };
  }
  if (purpose === 'settlement_approval' && settlementId && /^[0-9a-f-]{36}$/i.test(settlementId)) {
    return { purpose: 'settlement_approval', changeId: null, settlementId };
  }
  return { purpose: 'agreement_approval', changeId: null, settlementId: null };
}

/**
 * Send a 6-digit verification code to the customer's WhatsApp number. The code
 * is required before an approval, and again before a change approval. When
 * WhatsApp is not set up yet, this says so plainly and sends nothing — it
 * never invents a code and never pretends one was sent.
 */
export async function requestApprovalCodeAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const { purpose, changeId, settlementId } = proofPurpose(formData);
  const phone = toWhatsAppDigits(String(formData.get('whatsapp_phone') ?? ''));
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  const result = await requestProofOtp({ agreementId: agreement.id, changeRequestId: changeId, settlementId, purpose, phone });
  if (!result.ok) {
    if (result.error === 'whatsapp_not_configured') {
      back(
        token,
        'error',
        'Verification codes are not set up yet — the sender is still setting up WhatsApp. You can still approve, but the proof will show it was not verified by code.'
      );
    }
    if (result.error === 'too_soon') {
      otpBack(token, purpose, changeId, `A code was just sent. Wait ${result.cooldownSeconds ?? 30} seconds before asking for a new one.`, settlementId);
    }
    if (result.error === 'invalid_phone') back(token, 'error', 'Enter a valid WhatsApp number, starting with the country code.');
    if (result.error === 'too_many') back(token, 'error', 'Too many codes requested. Please wait a little while and try again.');
    back(token, 'error', 'The code could not be sent. Please try again in a moment.');
  }
  const change = changeId ? `&change=${encodeURIComponent(changeId)}` : '';
  const settlement = settlementId ? `&settlement=${encodeURIComponent(settlementId)}` : '';
  redirect(`/a/${token}?code=sent&purpose=${purpose}${change}${settlement}`);
}

/** Check the code the customer typed. On success the decision form gets a short-lived verification ticket. */
export async function verifyApprovalCodeAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const { purpose, changeId, settlementId } = proofPurpose(formData);
  const code = String(formData.get('code') ?? '');
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  const result = await consumeProofOtp({ agreementId: agreement.id, changeRequestId: changeId, settlementId, purpose, code });
  if (!result.ok) {
    if (result.error === 'wrong_code') {
      otpBack(
        token,
        purpose,
        changeId,
        result.attemptsLeft > 0
          ? `That code is wrong. ${result.attemptsLeft} ${result.attemptsLeft === 1 ? 'try' : 'tries'} left.`
          : 'That code is wrong, and there are no tries left. Ask for a new code.',
        settlementId
      );
    }
    if (result.error === 'expired') otpBack(token, purpose, changeId, 'That code expired. Ask for a new one.', settlementId);
    if (result.error === 'locked') otpBack(token, purpose, changeId, 'Too many wrong tries. Ask for a new code.', settlementId);
    if (result.error === 'used') otpBack(token, purpose, changeId, 'That code was already used. Ask for a new one.', settlementId);
    otpBack(token, purpose, changeId, 'No code was sent for this approval yet. Ask for one first.', settlementId);
  }
  const ticket: ProofTicket = {
    a: agreement.id,
    p: purpose,
    c: changeId ?? settlementId,
    w: result.phone,
    m: 'whatsapp_code',
    exp: Date.now() + PROOF_TICKET_TTL_MINUTES * 60 * 1000
  };
  redirect(`/a/${token}?verified=1&ticket=${encodeURIComponent(mintProofTicket(ticket))}`);
}

/**
 * WhatsApp is not set up yet, so no code can be sent. The customer may still
 * approve — the proof record says plainly that it was not verified by code.
 * This is not a bypass code: no code is accepted and nothing is claimed.
 */
export async function continueWithoutCodeAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const { purpose, changeId, settlementId } = proofPurpose(formData);
  if (await whatsappProofReady()) {
    back(token, 'error', 'Verification codes are set up. Please use the code instead.');
  }
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  const ticket: ProofTicket = {
    a: agreement.id,
    p: purpose,
    c: changeId ?? settlementId,
    w: '',
    m: 'none',
    exp: Date.now() + PROOF_TICKET_TTL_MINUTES * 60 * 1000
  };
  redirect(`/a/${token}?verified=1&ticket=${encodeURIComponent(mintProofTicket(ticket))}`);
}

/** An approval needs a valid verification ticket (code, or the honest not-verified one). Declines and questions do not. */
function requireProofTicket(token: string, formData: FormData, agreementId: string, purpose: ProofPurpose, changeId: string | null, settlementId: string | null = null): { method: VerificationMethod; phone: string } {
  const raw = String(formData.get('otp_ticket') ?? '');
  const ticket = raw ? readProofTicket(raw) : null;
  if (
    !ticket ||
    ticket.a !== agreementId ||
    ticket.p !== purpose ||
    (ticket.c ?? null) !== ((changeId ?? settlementId) ?? null)
  ) {
    back(token, 'error', 'Approve with a verification code first. If WhatsApp is not set up yet, continue without a code and the proof will show it was not verified.');
  }
  return { method: ticket.m, phone: ticket.w };
}

export async function decideAgreementAction(token: string, formData: FormData) {
  const parsed = parseDecision(Object.fromEntries(formData), ['approve', 'decline', 'clarify'] as const);
  if (!parsed.ok) back(token, 'error', parsed.error);
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  // Approvals need a verification ticket. The ticket is checked here, before
  // the decision is recorded, so an approval can never slip through unverified
  // without the proof saying so.
  let method: VerificationMethod = 'none';
  let phone = '';
  if (parsed.decision === 'approve') {
    const ticket = requireProofTicket(token, formData, agreement.id, 'agreement_approval', null);
    method = ticket.method;
    phone = ticket.phone;
  }
  const result = await call(token, 'customer_decide_agreement', {
    p_decision: parsed.decision,
    p_name: parsed.name,
    p_email: parsed.email,
    p_message: parsed.message,
    p_version: Number(formData.get('version')),
    ...(method === 'whatsapp_code' ? { p_auth_method: 'whatsapp_code' } : {})
  });
  if (!result.ok) back(token, 'error', errorCopy(result.error));
  // Lock the decision into the proof chain. A failed append is logged, never
  // shown to the customer as a failed decision: the approval already happened.
  const fresh = await agreementForToken(token);
  if (parsed.decision === 'approve' && fresh) {
    await appendProofRecord({
      agreementId: fresh.id,
      eventType: 'approved',
      versionNumber: fresh.current_version,
      actorType: 'customer',
      actorName: parsed.name,
      verificationMethod: method,
      verifiedPhone: phone || null,
      device: proofDevice(),
      detail: { amount_minor: fresh.current_amount_minor, currency: fresh.currency, version: fresh.current_version }
    });
  } else if (parsed.decision === 'decline' && fresh) {
    await appendProofRecord({
      agreementId: fresh.id,
      eventType: 'declined',
      versionNumber: fresh.current_version,
      actorType: 'customer',
      actorName: parsed.name,
      device: proofDevice(),
      detail: { amount_minor: fresh.current_amount_minor, currency: fresh.currency, version: fresh.current_version }
    });
  }
  // A decline with a paid deposit refunds it automatically, back to the same
  // card. The database already recorded the request, atomically with the
  // decline; this is the server call to Paystack that actually sends it.
  if (parsed.decision === 'decline' && result.refund_requested) {
    const db = createAdminClient();
    const { data: link } = await db
      .from('share_links')
      .select('agreement_id')
      .eq('token_hash', hashToken(token))
      .maybeSingle();
    const agreementId = link ? String((link as { agreement_id: string }).agreement_id) : '';
    const outcome = agreementId ? await processPendingDepositRefund(agreementId) : { status: 'failed', message: 'Refund failed — do it manually in Paystack.' } as const;
    if (outcome.status === 'refunded' || outcome.status === 'already_refunded') back(token, 'done', 'agreement_decline_refunded');
    if (outcome.status === 'processing') back(token, 'done', 'agreement_decline_refund_processing');
    back(token, 'done', 'agreement_decline_refund_failed');
  }
  back(token, 'done', `agreement_${parsed.decision}`);
}

export async function decideChangeAction(token: string, formData: FormData) {
  const parsed = parseDecision(Object.fromEntries(formData), ['approve', 'reject', 'clarify'] as const);
  if (!parsed.ok) back(token, 'error', parsed.error);
  const changeId = String(formData.get('change_id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(changeId)) back(token, 'error', errorCopy('not_pending'));
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  // Change approvals need a fresh code, just like the first approval.
  let method: VerificationMethod = 'none';
  let phone = '';
  if (parsed.decision === 'approve') {
    const ticket = requireProofTicket(token, formData, agreement.id, 'change_approval', changeId);
    method = ticket.method;
    phone = ticket.phone;
  }
  const result = await call(token, 'customer_decide_change', {
    p_change: changeId,
    p_decision: parsed.decision,
    p_name: parsed.name,
    p_email: parsed.email,
    p_message: parsed.message,
    ...(method === 'whatsapp_code' ? { p_auth_method: 'whatsapp_code' } : {})
  });
  if (!result.ok) back(token, 'error', errorCopy(result.error));
  const fresh = await agreementForToken(token);
  if (fresh && parsed.decision === 'approve') {
    await appendProofRecord({
      agreementId: fresh.id,
      eventType: 'change_approved',
      versionNumber: fresh.current_version,
      actorType: 'customer',
      actorName: parsed.name,
      verificationMethod: method,
      verifiedPhone: phone || null,
      device: proofDevice(),
      detail: { amount_minor: fresh.current_amount_minor, currency: fresh.currency, version: fresh.current_version, change_id: changeId }
    });
  } else if (fresh && parsed.decision === 'reject') {
    await appendProofRecord({
      agreementId: fresh.id,
      eventType: 'change_rejected',
      versionNumber: fresh.current_version,
      actorType: 'customer',
      actorName: parsed.name,
      device: proofDevice(),
      detail: { amount_minor: fresh.current_amount_minor, currency: fresh.currency, version: fresh.current_version, change_id: changeId }
    });
  }
  back(token, 'done', `change_${parsed.decision}`);
}

/**
 * The address Paystack sends the customer back to. Same rule as the Billing checkout:
 * it must be the address the customer is browsing on right now.
 */
function returnBase(): string {
  const h = headers();
  const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim().toLowerCase();
  if (/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d{1,5})?$/.test(host)) {
    const local = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    return `${local ? 'http' : 'https'}://${host}`;
  }
  return siteUrl();
}

/**
 * Starts a Paystack card checkout for the 50% deposit on this agreement. The customer
 * types their own email (Paystack sends the receipt there). The amount is computed
 * server-side in the database from the agreement's current total — never from the
 * browser. Nothing here records a payment: only a verified payment does (webhook or
 * the deposit return page). The deposit is the client's money for the freelancer,
 * not AgreedLink revenue, so no affiliate commission is recorded for it — and it is
 * paid straight to the freelancer's bank through their Paystack subaccount, so
 * AgreedLink never holds it. The card fee comes out of the freelancer's share.
 */
export async function startDepositCheckoutAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  if (!isServerConfigured()) back(token, 'error', 'This service is not configured yet.');

  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    back(token, 'error', 'Enter your email address so Paystack can send your receipt.');
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) back(token, 'error', 'Card payments are not set up yet. Please contact support.');

  const db = createAdminClient();
  const { data: link } = await db
    .from('share_links')
    .select('agreement_id, revoked_at, expires_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (!link || link.revoked_at) back(token, 'error', errorCopy('invalid_link'));
  if (link.expires_at && new Date(link.expires_at as string) < new Date()) back(token, 'error', errorCopy('expired'));

  const { data: agreement } = await db
    .from('agreements')
    .select('id, owner_id, status, current_amount_minor, currency')
    .eq('id', link.agreement_id as string)
    .maybeSingle();
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));

  // Paystack only takes NGN, USD, GHS, KES and ZAR. Anything else (e.g. GBP) can
  // never be charged, so say so plainly instead of failing with "Something went wrong"
  // when the database refuses the transaction.
  const currency = String(agreement.currency ?? 'NGN').toUpperCase();
  if (!(PAYSTACK_CURRENCIES as readonly string[]).includes(currency)) {
    back(token, 'error', `Deposit payment isn't available in ${currency} yet — Paystack only accepts NGN, USD, GHS, KES and ZAR.`);
  }

  const { data: paid } = await db
    .from('agreement_deposits')
    .select('id')
    .eq('agreement_id', agreement.id as string)
    .maybeSingle();
  if (paid) back(token, 'error', 'The deposit for this agreement has already been paid.');

  // The deposit goes straight to the freelancer's bank through their Paystack
  // subaccount. No subaccount, no deposit: never fall back to AgreedLink's
  // own account, or the money would sit with AgreedLink instead of the freelancer.
  const { data: owner } = await db
    .from('profiles')
    .select('paystack_subaccount_code, payout_currency')
    .eq('id', agreement.owner_id as string)
    .maybeSingle();
  const ownerProfile = (owner ?? {}) as { paystack_subaccount_code?: string; payout_currency?: string };
  const subaccountCode = String(ownerProfile.paystack_subaccount_code ?? '').trim();
  if (!subaccountCode) {
    back(token, 'error', "The freelancer hasn't set up bank payouts yet — deposits can't be collected until they add bank details in Settings.");
  }
  const payoutCurrency = String(ownerProfile.payout_currency ?? '').trim().toUpperCase();
  if (payoutCurrency && payoutCurrency !== currency) {
    back(token, 'error', `The freelancer's bank payouts are set up in ${payoutCurrency}, but this agreement is in ${currency}. Ask them to update their bank details in Settings.`);
  }

  const site = returnBase();
  if (process.env.VERCEL && /localhost|127\.0\.0\.1/.test(site)) {
    back(token, 'error', 'Card payments are not configured correctly yet. Please contact support.');
  }

  const reference = newPaystackReference();
  const { data: created, error } = await db.rpc('paystack_create_transaction', {
    p_user: agreement.owner_id,
    p_plan: 'deposit',
    p_reference: reference,
    p_agreement: agreement.id
  });
  if (error) back(token, 'error', checkoutErrorCopy(error));
  const amountMinor = Number((created as { amount_minor?: number } | null)?.amount_minor);
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) back(token, 'error', 'Something went wrong. Please try again.');

  const init = await initializePaystackTransaction({
    secret,
    email,
    amountMinor,
    currency,
    reference,
    callbackUrl: `${site}/a/${token}/paystack/return`,
    metadata: { agreement_id: String(agreement.id), kind: 'deposit', source: 'agreedlink' },
    subaccount: subaccountCode,
    bearer: 'subaccount'
  });
  if (!init.ok) {
    await db.rpc('paystack_mark_status', { p_reference: reference, p_status: 'failed' });
    console.error('[deposit-checkout] initialize failed', init.message);
    back(token, 'error', 'We could not start the payment. Please try again in a moment.');
  }
  redirect(init.authorizationUrl);
}

/**
 * Starts a Paystack card checkout for the outstanding balance on this
 * agreement. Same rules as the deposit checkout: the amount is computed
 * server-side in the database from the agreement's current total less the
 * deposit paid — never from the browser — and the payment goes straight to
 * the freelancer's bank through their Paystack subaccount. No subaccount,
 * no balance payment: never fall back to AgreedLink's own account.
 */
export async function startBalanceCheckoutAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  if (!isServerConfigured()) back(token, 'error', 'This service is not configured yet.');

  const email = String(formData.get('email') ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    back(token, 'error', 'Enter your email address so Paystack can send your receipt.');
  }

  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) back(token, 'error', 'Card payments are not set up yet. Please contact support.');

  const db = createAdminClient();
  const { data: link } = await db
    .from('share_links')
    .select('agreement_id, revoked_at, expires_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (!link || link.revoked_at) back(token, 'error', errorCopy('invalid_link'));
  if (link.expires_at && new Date(link.expires_at as string) < new Date()) back(token, 'error', errorCopy('expired'));

  const { data: agreement } = await db
    .from('agreements')
    .select('id, owner_id, status, current_amount_minor, currency')
    .eq('id', link.agreement_id as string)
    .maybeSingle();
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));

  const currency = String(agreement.currency ?? 'NGN').toUpperCase();
  if (!(PAYSTACK_CURRENCIES as readonly string[]).includes(currency)) {
    back(token, 'error', `Balance payment isn't available in ${currency} yet — Paystack only accepts NGN, USD, GHS, KES and ZAR.`);
  }

  const { data: paid } = await db
    .from('agreement_balance_payments')
    .select('id')
    .eq('agreement_id', agreement.id as string)
    .maybeSingle();
  if (paid) back(token, 'error', 'The balance for this agreement has already been paid.');

  const { data: owner } = await db
    .from('profiles')
    .select('paystack_subaccount_code, payout_currency')
    .eq('id', agreement.owner_id as string)
    .maybeSingle();
  const ownerProfile = (owner ?? {}) as { paystack_subaccount_code?: string; payout_currency?: string };
  const subaccountCode = String(ownerProfile.paystack_subaccount_code ?? '').trim();
  if (!subaccountCode) {
    back(token, 'error', "The freelancer hasn't set up bank payouts yet — balance payments can't be collected until they add bank details in Settings.");
  }
  const payoutCurrency = String(ownerProfile.payout_currency ?? '').trim().toUpperCase();
  if (payoutCurrency && payoutCurrency !== currency) {
    back(token, 'error', `The freelancer's bank payouts are set up in ${payoutCurrency}, but this agreement is in ${currency}. Ask them to update their bank details in Settings.`);
  }

  const site = returnBase();
  if (process.env.VERCEL && /localhost|127\.0\.0\.1/.test(site)) {
    back(token, 'error', 'Card payments are not configured correctly yet. Please contact support.');
  }

  const reference = newPaystackReference();
  const { data: created, error } = await db.rpc('paystack_create_transaction', {
    p_user: agreement.owner_id,
    p_plan: 'balance',
    p_reference: reference,
    p_agreement: agreement.id
  });
  if (error) back(token, 'error', checkoutErrorCopy(error));
  const amountMinor = Number((created as { amount_minor?: number } | null)?.amount_minor);
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) back(token, 'error', 'Something went wrong. Please try again.');

  const init = await initializePaystackTransaction({
    secret,
    email,
    amountMinor,
    currency,
    reference,
    callbackUrl: `${site}/a/${token}/paystack/balance-return`,
    metadata: { agreement_id: String(agreement.id), kind: 'balance', source: 'agreedlink' },
    subaccount: subaccountCode,
    bearer: 'subaccount'
  });
  if (!init.ok) {
    await db.rpc('paystack_mark_status', { p_reference: reference, p_status: 'failed' });
    console.error('[balance-checkout] initialize failed', init.message);
    back(token, 'error', 'We could not start the payment. Please try again in a moment.');
  }
  redirect(init.authorizationUrl);
}

/** The customer asks to cancel from the link. This opens the settlement thread — it does not cancel the agreement. */
export async function requestCancellationAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const parsed = parseNameMessage(Object.fromEntries(formData), true);
  if (!parsed.ok) back(token, 'error', parsed.error);
  const { data, error } = await createAdminClient().rpc('request_cancellation', {
    p_token_hash: hashToken(token),
    p_name: parsed.name,
    p_message: parsed.message
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) back(token, 'error', errorCopy(result.error ?? 'default'));
  back(token, 'done', 'cancellation_requested');
}

/** The customer proposes a settlement figure from the link: refund, work done and expenses, with the message behind the figure. */
export async function proposeSettlementCustomerAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const db = createAdminClient();
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  const { data: deposit } = await db.from('agreement_deposits').select('amount_minor').eq('agreement_id', agreement.id).maybeSingle();
  const depositMinor = Number((deposit as { amount_minor?: number } | null)?.amount_minor ?? 0);
  if (depositMinor <= 0) back(token, 'error', errorCopy('no_deposit'));
  const parsed = parseSettlementProposal(Object.fromEntries(formData), agreement.currency, depositMinor);
  if (!parsed.ok) back(token, 'error', parsed.error);
  const { data, error } = await db.rpc('propose_settlement_customer', {
    p_token_hash: hashToken(token),
    p_refund_minor: parsed.refundMinor,
    p_work_minor: parsed.workMinor,
    p_expenses_minor: parsed.expensesMinor,
    p_message: parsed.message,
    p_name: parsed.name
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) back(token, 'error', errorCopy(result.error ?? 'default'));
  back(token, 'done', 'settlement_proposed');
}

/**
 * The customer accepts the sender's settlement proposal. Acceptance needs a
 * verification ticket (code, or the honest not-verified one), exactly like an
 * approval. The refund is recorded first, atomically with the acceptance,
 * then sent to Paystack.
 */
export async function acceptSettlementCustomerAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const settlementId = String(formData.get('settlement_id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(settlementId)) back(token, 'error', errorCopy('not_pending'));
  const name = String(formData.get('name') ?? '').trim();
  if (!name || name.length > 120) back(token, 'error', errorCopy('name_required'));
  const agreement = await agreementForToken(token);
  if (!agreement) back(token, 'error', errorCopy('invalid_link'));
  const ticket = requireProofTicket(token, formData, agreement.id, 'settlement_approval', null, settlementId);
  const db = createAdminClient();
  const { data, error } = await db.rpc('accept_settlement_customer', {
    p_token_hash: hashToken(token),
    p_settlement: settlementId,
    p_name: name,
    p_method: ticket.method
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string; refund_requested?: boolean; refund_minor?: number };
  if (error || !result.ok) back(token, 'error', errorCopy(result.error ?? 'default'));
  const refundMinor = Number(result.refund_minor ?? 0);
  await appendProofRecord({
    agreementId: agreement.id,
    eventType: 'settlement_agreed',
    versionNumber: agreement.current_version,
    actorType: 'customer',
    actorName: name,
    verificationMethod: ticket.method,
    verifiedPhone: ticket.phone || null,
    device: proofDevice(),
    detail: { refund_minor: refundMinor, currency: agreement.currency, settlement_id: settlementId }
  });
  try {
    await sendSettlementAgreedWhatsApp({ agreementId: agreement.id, refundMinor, currency: agreement.currency });
  } catch (err) {
    console.error('[accept-settlement] WhatsApp failed', err instanceof Error ? err.message : 'unknown error');
  }
  if (result.refund_requested) {
    const outcome = await processPendingDepositRefund(agreement.id);
    if (outcome.status === 'refunded' || outcome.status === 'already_refunded') back(token, 'done', 'settlement_accepted');
    if (outcome.status === 'processing') back(token, 'done', 'settlement_accepted_refund_processing');
    back(token, 'done', 'settlement_accepted_refund_failed');
  }
  back(token, 'done', 'settlement_accepted');
}

/** The customer rejects the sender's settlement proposal. Nothing moves. */
export async function rejectSettlementCustomerAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const settlementId = String(formData.get('settlement_id') ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(settlementId)) back(token, 'error', errorCopy('not_pending'));
  const name = String(formData.get('name') ?? '').trim();
  if (!name || name.length > 120) back(token, 'error', errorCopy('name_required'));
  const { data, error } = await createAdminClient().rpc('reject_settlement_customer', {
    p_token_hash: hashToken(token),
    p_settlement: settlementId,
    p_name: name
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) back(token, 'error', errorCopy(result.error ?? 'default'));
  back(token, 'done', 'settlement_rejected');
}

/** The customer raises a dispute from the link: a reason, plus their side in their own words. */
export async function raiseDisputeCustomerAction(token: string, formData: FormData) {
  if (!TOKEN_PATTERN.test(token)) redirect('/');
  const parsed = parseDisputeForm(Object.fromEntries(formData));
  if (!parsed.ok) back(token, 'error', parsed.error);
  const { data, error } = await createAdminClient().rpc('raise_dispute_customer', {
    p_token_hash: hashToken(token),
    p_reason: parsed.reason,
    p_statement: parsed.statement,
    p_name: parsed.name
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) back(token, 'error', errorCopy(result.error ?? 'default'));
  back(token, 'done', 'dispute_raised');
}
