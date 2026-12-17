'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { defaultExpiry, encryptToken, generateToken, hashToken } from '@/lib/tokens';
import { parseAgreementForm, parseDisputeForm, parseSettlementProposal } from '@/lib/validation';
import { parseChangeProposal } from '@/lib/change-request';
import { processPendingDepositRefund } from '@/lib/deposit-refunds';
import { formatMinorSafe, isPaystackCurrency } from '@/lib/money';
import { balanceOutstanding, disputeReasonLabel, financialTermsOf } from '@/lib/flexible-payments';
import { appendProofRecord, loadProofRecords, proofDevice, verifyProofChain } from '@/lib/proof';
import { sendBalanceDueWhatsApp, sendChangeProposalWhatsApp, sendDisputeRaisedWhatsApp, sendSettlementAgreedWhatsApp, sendSettlementProposedWhatsApp } from '@/lib/whatsapp-change-flow';
import { createSubaccount, resolveAccount, updateSubaccount } from '@/lib/paystack-subaccounts';
import { normalizePhone } from '@/lib/auth-validation';
import { isValidTimeZone } from '@/lib/time';
import { errorCopy, en } from '@/messages/en';
import type { Terms } from '@/lib/terms';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function go(path: string, kind: 'error' | 'ok', message: string): never {
  redirect(`${path}?${kind}=${encodeURIComponent(message)}`);
}

function copyForDbError(message: string): string {
  const code = Object.keys(en.errors).find((key) => key !== 'default' && message.includes(key));
  return errorCopy(code);
}

async function session() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  return { supabase, user };
}

function agreementPath(id: string) {
  return `/dashboard/agreements/${id}`;
}

export async function createAgreementAction(formData: FormData) {
  const { supabase } = await session();
  const parsed = parseAgreementForm(Object.fromEntries(formData));
  if (!parsed.ok) go('/dashboard/agreements/new', 'error', parsed.error);
  const token = generateToken();
  const { data, error } = await supabase.rpc('create_agreement', {
    p_terms: parsed.terms,
    p_token_hash: hashToken(token),
    p_token_ciphertext: encryptToken(token),
    p_expires_at: defaultExpiry(),
    p_idempotency_key: String(formData.get('idempotency_key') ?? '').slice(0, 80) || null
  });
  if (error || !data) go('/dashboard/agreements/new', 'error', copyForDbError(error?.message ?? ''));
  // Link the agreement to a customer record. If this fails the agreement still exists and can be linked later.
  await supabase.rpc('link_agreement_customer', { p_agreement: String(data) });
  // Lock the creation into the proof chain. A failed append is logged, never
  // shown as a failed save: the agreement already exists.
  await appendProofRecord({
    agreementId: String(data),
    eventType: 'created',
    versionNumber: 1,
    actorType: 'creator',
    device: proofDevice(),
    detail: { amount_minor: parsed.terms.amount_minor, currency: parsed.terms.currency, version: 1 }
  });
  go(agreementPath(String(data)), 'ok', 'Agreement saved. Share the customer link below.');
}

export async function proposeChangeAction(agreementId: string, formData: FormData) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { data: agreement } = await supabase.from('agreements').select('current_version, project_name').eq('id', agreementId).maybeSingle();
  if (!agreement) go('/dashboard', 'error', errorCopy('not_found'));
  const { data: version } = await supabase
    .from('agreement_versions')
    .select('terms')
    .eq('agreement_id', agreementId)
    .eq('version_number', agreement.current_version)
    .maybeSingle();
  if (!version) go(agreementPath(agreementId), 'error', errorCopy('not_found'));
  const parsed = parseChangeProposal(Object.fromEntries(formData), version.terms as Terms);
  if (!parsed.ok) go(agreementPath(agreementId), 'error', parsed.error);
  const { data: changeId, error } = await supabase.rpc('propose_change', {
    p_agreement: agreementId,
    p_description: parsed.description,
    p_reason: parsed.reason,
    p_notes: parsed.notes,
    p_proposed: parsed.proposed,
    p_delta: parsed.delta,
    p_base_version: agreement.current_version,
    p_idempotency_key: parsed.idempotencyKey
  });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  // Lock the proposal into the proof chain. A failed append is logged, never
  // shown as a failed proposal: the change already exists.
  await appendProofRecord({
    agreementId,
    eventType: 'change_proposed',
    versionNumber: agreement.current_version,
    actorType: 'creator',
    device: proofDevice(),
    detail: { amount_minor: parsed.proposed.amount_minor, currency: parsed.proposed.currency, version: agreement.current_version, description: parsed.description }
  });
  // Tell the customer on WhatsApp, with Approve / See details / Reject
  // buttons. Best-effort only: a missing number, or WhatsApp not set up yet,
  // never fails the proposal — the link flow still works.
  try {
    const current = version.terms as Terms;
    if (changeId) {
      await sendChangeProposalWhatsApp({
        agreementId,
        changeId: String(changeId),
        projectName: String(agreement.project_name ?? ''),
        description: parsed.description,
        currency: parsed.proposed.currency,
        currentMinor: current.amount_minor,
        newMinor: parsed.proposed.amount_minor,
        deltaMinor: parsed.delta,
        currentDate: current.delivery_date,
        newDate: parsed.proposed.delivery_date
      });
    }
  } catch (err) {
    console.error('[propose-change] WhatsApp proposal send failed', err instanceof Error ? err.message : 'unknown error');
  }
  go(agreementPath(agreementId), 'ok', 'Change proposed. It is pending until your customer decides. Share the message below so they can review it.');
}

/** Posts a work-progress update the client can see on their link and in the portal. */
export async function postProgressUpdateAction(agreementId: string, formData: FormData) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const body = String(formData.get('body') ?? '').trim();
  const percent = Number(formData.get('percent') ?? '');
  if (!body || body.length > 2000) go(agreementPath(agreementId), 'error', 'Write an update of up to 2,000 characters.');
  if (![0, 25, 50, 75, 100].includes(percent)) go(agreementPath(agreementId), 'error', 'Choose a progress of 0, 25, 50, 75 or 100%.');
  const { error } = await supabase.rpc('post_progress_update', {
    p_agreement: agreementId,
    p_body: body,
    p_percent: percent
  });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  go(agreementPath(agreementId), 'ok', 'Progress update posted. Your client can see it on their link.');
}

export async function withdrawChangeAction(agreementId: string, changeId: string) {
  if (!UUID.test(agreementId) || !UUID.test(changeId)) redirect('/dashboard');
  const { supabase } = await session();
  const { error } = await supabase.rpc('withdraw_change', { p_change: changeId });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  go(agreementPath(agreementId), 'ok', 'Proposal withdrawn. The approved terms are unchanged.');
}

export async function regenerateLinkAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const token = generateToken();
  const { error } = await supabase.rpc('regenerate_link', {
    p_agreement: agreementId,
    p_token_hash: hashToken(token),
    p_token_ciphertext: encryptToken(token),
    p_expires_at: defaultExpiry()
  });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  go(agreementPath(agreementId), 'ok', 'New link created. The previous link no longer works.');
}

export async function revokeLinkAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { error } = await supabase.rpc('revoke_link', { p_agreement: agreementId });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  go(agreementPath(agreementId), 'ok', 'Link revoked. Customers can no longer open it.');
}

export async function completeAgreementAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { error } = await supabase.rpc('mark_completed', { p_agreement: agreementId });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  // Lock the completion into the proof chain. A failed append is logged, never
  // shown as a failed completion: the agreement is already marked completed.
  const { data: agreement } = await supabase
    .from('agreements')
    .select('current_amount_minor, currency, current_version')
    .eq('id', agreementId)
    .maybeSingle();
  if (agreement) {
    await appendProofRecord({
      agreementId,
      eventType: 'completed',
      versionNumber: Number((agreement as { current_version?: number }).current_version ?? 1),
      actorType: 'creator',
      device: proofDevice(),
      detail: {
        amount_minor: Number((agreement as { current_amount_minor?: number }).current_amount_minor ?? 0),
        currency: String((agreement as { currency?: string }).currency ?? 'NGN'),
        version: Number((agreement as { current_version?: number }).current_version ?? 1)
      }
    });
    // When the balance is due on completion, tell the customer on WhatsApp
    // that it is due now, with the Pay link. Best-effort: never fails completion.
    try {
      const [{ data: versionRow }, { data: depositRow }, { data: balanceRow }] = await Promise.all([
        supabase.from('agreement_versions').select('terms').eq('agreement_id', agreementId).eq('version_number', Number((agreement as { current_version?: number }).current_version ?? 1)).maybeSingle(),
        supabase.from('agreement_deposits').select('amount_minor').eq('agreement_id', agreementId).maybeSingle(),
        supabase.from('agreement_balance_payments').select('amount_minor').eq('agreement_id', agreementId).maybeSingle()
      ]);
      const terms = financialTermsOf((versionRow as { terms?: Terms } | null)?.terms);
      const outstanding = balanceOutstanding(
        Number((agreement as { current_amount_minor?: number }).current_amount_minor ?? 0),
        Number((depositRow as { amount_minor?: number } | null)?.amount_minor ?? 0),
        Number((balanceRow as { amount_minor?: number } | null)?.amount_minor ?? 0)
      );
      if (terms.balanceDueTrigger === 'on_completion' && outstanding > 0) {
        await sendBalanceDueWhatsApp({
          agreementId,
          balanceMinor: outstanding,
          currency: String((agreement as { currency?: string }).currency ?? 'NGN'),
          dueLabel: 'Due on completion'
        });
      }
    } catch (err) {
      console.error('[complete] balance due WhatsApp failed', err instanceof Error ? err.message : 'unknown error');
    }
  }
  go(agreementPath(agreementId), 'ok', 'Marked as completed. This is recorded as reported by you, not confirmed by the customer.');
}

/** Recompute the proof chain for one agreement and report whether it is intact. */
export async function reverifyProofAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  await session();
  const records = await loadProofRecords(agreementId);
  if (records.length === 0) {
    go(agreementPath(agreementId), 'ok', 'No locked records yet — this agreement was created before verified proof was added.');
  }
  const result = verifyProofChain(records);
  if (!result.ok) {
    go(
      agreementPath(agreementId),
      'error',
      `Proof check FAILED — record ${Number(result.brokenAt ?? 0) + 1} of ${result.checked} does not match its fingerprint. A record was changed after approval.`
    );
  }
  go(
    agreementPath(agreementId),
    'ok',
    `Proof check passed — ${result.checked} record${result.checked === 1 ? '' : 's'} match their fingerprints. Chain intact.`
  );
}

export async function markNotificationsReadAction(formData: FormData) {
  const { supabase, user } = await session();
  await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('owner_id', user.id).is('read_at', null);
  const to = String(formData.get('to') ?? '');
  redirect(to === '/dashboard/notifications' ? to : '/dashboard');
}

export async function updateSettingsAction(formData: FormData) {
  const { supabase, user } = await session();
  const text = (name: string) => String(formData.get(name) ?? '').trim();
  const displayName = text('display_name');
  const businessName = text('business_name');
  const country = text('country');
  const timezone = String(formData.get('timezone') ?? 'UTC');
  const currency = String(formData.get('default_currency') ?? 'USD');
  const businessEmail = text('business_email');
  const businessPhone = text('business_phone');
  const businessWebsite = text('business_website');
  const businessAddress = text('business_address');
  const fail: (message: string) => never = (message) => go('/dashboard/settings', 'error', message);
  const phone = normalizePhone(text('phone'));
  if (phone === null) fail('Enter your phone number with its country code, for example +234...');

  if (displayName.length > 120 || businessName.length > 120) fail('Names must be 120 characters or fewer.');
  if (country.length > 120) fail('Country must be 120 characters or fewer.');
  if (!isValidTimeZone(timezone)) fail('Choose a valid time zone.');
  if (!isPaystackCurrency(currency)) fail('Choose a currency Paystack supports: NGN, USD, GHS, KES or ZAR.');
  if (businessEmail && (!/^\S+@\S+\.\S+$/.test(businessEmail) || businessEmail.length > 254)) fail('Enter a valid business email or leave it empty.');
  if (businessPhone.length > 40 || !/^[0-9+()\-\s]*$/.test(businessPhone)) fail('Phone numbers may contain digits, spaces, + ( ) and - only.');
  if (businessWebsite && (!/^https?:\/\/[^\s]+$/i.test(businessWebsite) || businessWebsite.length > 200)) fail('The website must start with http:// or https://.');
  if (businessAddress.length > 300) fail('The address must be 300 characters or fewer.');
  // WhatsApp notifications (migration 20261116). The number is kept even when
  // opt-in is switched off — only the opt-in flag and the opt-in time change.
  const whatsappPhone = normalizePhone(text('whatsapp_phone'));
  if (whatsappPhone === null) fail('Enter your WhatsApp number with its country code, for example +234...');
  const whatsappOptIn = formData.get('whatsapp_opt_in') === 'on';
  if (whatsappOptIn && !whatsappPhone) fail('Add your WhatsApp number before switching WhatsApp updates on.');

  const { error } = await supabase
    .from('profiles')
    .update({
      display_name: displayName,
      business_name: businessName,
      country: country || null,
      timezone,
      default_currency: currency,
      business_email: businessEmail,
      business_phone: businessPhone,
      business_website: businessWebsite,
      business_address: businessAddress,
      phone: phone ?? ''
    })
    .eq('id', user.id);
  if (error) go('/dashboard/settings', 'error', 'Settings could not be saved. Run the latest database migration (0002) and try again.');
  // WhatsApp preferences are saved separately, so settings still save before
  // migration 20261116 (which adds the WhatsApp columns) is run.
  const { error: whatsappError } = await supabase
    .from('profiles')
    .update({
      whatsapp_phone: whatsappPhone ?? '',
      whatsapp_opt_in: whatsappOptIn,
      whatsapp_opted_in_at: whatsappOptIn ? new Date().toISOString() : null
    })
    .eq('id', user.id);
  if (whatsappError) go('/dashboard/settings', 'error', 'Settings saved, but WhatsApp preferences could not be saved. Run the latest database migration (20261116) and try again.');
  go('/dashboard/settings', 'ok', 'Settings saved.');
}

export type PayoutVerifyResult = { ok: true; accountName: string } | { ok: false; error: string };
export type PayoutConfirmResult = { ok: true } | { ok: false; error: string };

function payoutError(message: string, transient: boolean): string {
  return transient ? 'Paystack could not be reached. Please try again in a moment.' : message;
}

async function payoutProfile(supabase: ReturnType<typeof createClient>, userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('default_currency, business_name, display_name, paystack_subaccount_code')
    .eq('id', userId)
    .maybeSingle();
  return (data ?? {}) as {
    default_currency?: string;
    business_name?: string;
    display_name?: string;
    paystack_subaccount_code?: string;
  };
}

/**
 * Resolves the freelancer's bank account with Paystack and returns the account
 * holder's name, so they can check it before saving. Nothing is stored yet.
 * The bank list is for the freelancer's own default currency.
 */
export async function verifyPayoutAccountAction(bankCode: string, accountNumber: string): Promise<PayoutVerifyResult> {
  const { supabase, user } = await session();
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return { ok: false, error: 'Bank payouts are not set up yet. Please contact support.' };
  const profile = await payoutProfile(supabase, user.id);
  const currency = String(profile.default_currency ?? 'USD').toUpperCase();
  if (!isPaystackCurrency(currency)) {
    return { ok: false, error: 'Choose a currency Paystack supports in Settings first: NGN, USD, GHS, KES or ZAR.' };
  }
  const result = await resolveAccount({ secret, accountNumber, bankCode });
  if (!result.ok) return { ok: false, error: payoutError(result.message, result.transient) };
  return { ok: true, accountName: result.accountName };
}

/**
 * Saves the freelancer's bank payout details. Re-verifies the account with
 * Paystack first, so a changed account number cannot slip through, then
 * creates a Paystack subaccount — or updates the existing one — with a 0%
 * share for AgreedLink. The whole deposit goes to the freelancer's bank,
 * minus Paystack's card fee. Only the last 4 digits are stored.
 */
export async function confirmPayoutAction(
  bankCode: string,
  bankName: string,
  accountNumber: string,
  confirmedName: string
): Promise<PayoutConfirmResult> {
  const { supabase, user } = await session();
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) return { ok: false, error: 'Bank payouts are not set up yet. Please contact support.' };
  const profile = await payoutProfile(supabase, user.id);
  const currency = String(profile.default_currency ?? 'USD').toUpperCase();
  if (!isPaystackCurrency(currency)) {
    return { ok: false, error: 'Choose a currency Paystack supports in Settings first: NGN, USD, GHS, KES or ZAR.' };
  }
  const cleanBankName = bankName.trim().slice(0, 120);
  if (!bankCode.trim() || !cleanBankName) return { ok: false, error: 'Choose a bank.' };
  // Re-verify: the account number comes from the browser, so check it again before saving.
  const resolved = await resolveAccount({ secret, accountNumber, bankCode });
  if (!resolved.ok) return { ok: false, error: payoutError(resolved.message, resolved.transient) };
  if (resolved.accountName !== confirmedName.trim()) return { ok: false, error: 'The account name changed. Verify the account again.' };
  const businessName = (profile.business_name || profile.display_name || 'Freelancer').trim().slice(0, 120);
  const existing = String(profile.paystack_subaccount_code ?? '').trim();
  let subaccountCode = existing;
  if (existing) {
    const updated = await updateSubaccount({ secret, subaccountCode: existing, bankCode, accountNumber });
    if (!updated.ok) return { ok: false, error: payoutError(updated.message, updated.transient) };
  } else {
    const created = await createSubaccount({ secret, businessName, bankCode, accountNumber });
    if (!created.ok) return { ok: false, error: payoutError(created.message, created.transient) };
    subaccountCode = created.subaccountCode;
  }
  const { error } = await supabase
    .from('profiles')
    .update({
      paystack_subaccount_code: subaccountCode,
      payout_bank_name: cleanBankName,
      payout_account_last4: accountNumber.trim().slice(-4),
      payout_currency: currency,
      payout_verified_at: new Date().toISOString()
    })
    .eq('id', user.id);
  if (error) return { ok: false, error: 'Bank payouts could not be saved. Run the latest database migration (20261121) and try again.' };
  revalidatePath('/dashboard/settings');
  return { ok: true };
}

export async function cancelAgreementAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { data: cancelled, error } = await supabase.rpc('cancel_agreement', { p_agreement: agreementId });
  if (error) go(agreementPath(agreementId), 'error', copyForDbError(error.message));
  const cancelResult = (cancelled ?? {}) as { refund_requested?: boolean; work_started?: boolean };
  const workStarted = cancelResult.work_started === true;
  const refundRequested = cancelResult.refund_requested === true;
  // Lock the cancellation into the proof chain. A failed append is logged,
  // never shown as a failed cancellation: the agreement is already cancelled.
  const { data: agreement } = await supabase
    .from('agreements')
    .select('current_amount_minor, currency, current_version')
    .eq('id', agreementId)
    .maybeSingle();
  if (agreement) {
    await appendProofRecord({
      agreementId,
      eventType: 'cancelled',
      versionNumber: Number((agreement as { current_version?: number }).current_version ?? 1),
      actorType: 'creator',
      device: proofDevice(),
      detail: {
        amount_minor: Number((agreement as { current_amount_minor?: number }).current_amount_minor ?? 0),
        currency: String((agreement as { currency?: string }).currency ?? 'NGN'),
        version: Number((agreement as { current_version?: number }).current_version ?? 1)
      }
    });
  }
  // Once work has started there is no automatic refund: the refund is
  // negotiated as a settlement, and the customer link stays working so the
  // customer can still open it to accept or counter. Before work starts the
  // full refund stays automatic, back to the same card. The database already
  // recorded the request, atomically with the cancel; this is the server call
  // to Paystack that actually sends it.
  if (workStarted) {
    go(agreementPath(agreementId), 'ok', 'Agreement cancelled. No automatic refund — work had started. Propose a settlement with your customer below.');
  }
  if (!refundRequested) {
    go(agreementPath(agreementId), 'ok', 'Agreement cancelled. It no longer counts toward your paid plan’s active limit. A trial agreement still counts toward your 3 trial agreements in total, and the customer link has stopped working.');
  }
  const outcome = await processPendingDepositRefund(agreementId);
  if (outcome.status === 'refunded' || outcome.status === 'already_refunded') {
    go(agreementPath(agreementId), 'ok', 'Agreement cancelled. The deposit was refunded to the client\u2019s card.');
  }
  if (outcome.status === 'processing') {
    go(agreementPath(agreementId), 'ok', 'Agreement cancelled. The deposit refund is on its way back to the client\u2019s card — Paystack confirms it when it lands.');
  }
  if (outcome.status === 'failed') {
    go(agreementPath(agreementId), 'ok', 'Agreement cancelled. Refund failed — do it manually in Paystack. The customer link has stopped working.');
  }
  go(agreementPath(agreementId), 'ok', 'Agreement cancelled. It no longer counts toward your paid plan’s active limit. A trial agreement still counts toward your 3 trial agreements in total, and the customer link has stopped working.');
}

async function ownerDisplayName(supabase: ReturnType<typeof createClient>, userId: string): Promise<string> {
  const { data } = await supabase.from('profiles').select('display_name, business_name').eq('id', userId).maybeSingle();
  const p = (data ?? {}) as { display_name?: string; business_name?: string };
  return String(p.display_name || p.business_name || 'The sender').slice(0, 120);
}

/** Propose a settlement figure to the customer: refund, work done and expenses, with the message behind the figure. */
export async function proposeSettlementAction(agreementId: string, formData: FormData) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase, user } = await session();
  const { data: agreement } = await supabase
    .from('agreements')
    .select('currency, current_amount_minor, current_version')
    .eq('id', agreementId)
    .maybeSingle();
  if (!agreement) go(agreementPath(agreementId), 'error', errorCopy('not_found'));
  const currency = String((agreement as { currency?: string }).currency ?? 'NGN');
  const { data: deposit } = await supabase.from('agreement_deposits').select('amount_minor').eq('agreement_id', agreementId).maybeSingle();
  const depositMinor = Number((deposit as { amount_minor?: number } | null)?.amount_minor ?? 0);
  if (depositMinor <= 0) go(agreementPath(agreementId), 'error', errorCopy('no_deposit'));
  const name = await ownerDisplayName(supabase, user.id);
  const parsed = parseSettlementProposal({ ...Object.fromEntries(formData), name }, currency, depositMinor);
  if (!parsed.ok) go(agreementPath(agreementId), 'error', parsed.error);
  const { data, error } = await supabase.rpc('propose_settlement', {
    p_agreement: agreementId,
    p_refund_minor: parsed.refundMinor,
    p_work_minor: parsed.workMinor,
    p_expenses_minor: parsed.expensesMinor,
    p_message: parsed.message,
    p_name: parsed.name
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  await appendProofRecord({
    agreementId,
    eventType: 'settlement_proposed',
    versionNumber: Number((agreement as { current_version?: number }).current_version ?? 1),
    actorType: 'creator',
    actorName: parsed.name,
    device: proofDevice(),
    detail: { refund_minor: parsed.refundMinor, work_minor: parsed.workMinor, expenses_minor: parsed.expensesMinor, currency }
  });
  try {
    await sendSettlementProposedWhatsApp({
      agreementId,
      refundMinor: parsed.refundMinor,
      workMinor: parsed.workMinor,
      expensesMinor: parsed.expensesMinor,
      currency,
      toCustomer: true
    });
  } catch (err) {
    console.error('[propose-settlement] WhatsApp failed', err instanceof Error ? err.message : 'unknown error');
  }
  go(agreementPath(agreementId), 'ok', 'Settlement proposed. Your customer can accept, counter or reject it on their link.');
}

/** Accept the customer's settlement proposal. The refund is recorded first, atomically with the acceptance, then sent to Paystack. */
export async function acceptSettlementAction(agreementId: string, settlementId: string) {
  if (!UUID.test(agreementId) || !UUID.test(settlementId)) redirect('/dashboard');
  const { supabase, user } = await session();
  const { data: agreement } = await supabase.from('agreements').select('currency').eq('id', agreementId).maybeSingle();
  const currency = String((agreement as { currency?: string } | null)?.currency ?? 'NGN');
  const name = await ownerDisplayName(supabase, user.id);
  const { data, error } = await supabase.rpc('accept_settlement', { p_settlement: settlementId, p_name: name });
  const result = (data ?? {}) as { ok?: boolean; error?: string; refund_requested?: boolean; refund_minor?: number };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  const refundMinor = Number(result.refund_minor ?? 0);
  await appendProofRecord({
    agreementId,
    eventType: 'settlement_agreed',
    actorType: 'creator',
    actorName: name,
    device: proofDevice(),
    detail: { refund_minor: refundMinor, currency }
  });
  try {
    await sendSettlementAgreedWhatsApp({ agreementId, refundMinor, currency });
  } catch (err) {
    console.error('[accept-settlement] WhatsApp failed', err instanceof Error ? err.message : 'unknown error');
  }
  if (result.refund_requested) {
    const outcome = await processPendingDepositRefund(agreementId);
    if (outcome.status === 'refunded' || outcome.status === 'already_refunded') {
      go(agreementPath(agreementId), 'ok', `Settlement agreed. The refund of ${formatMinorSafe(refundMinor, currency)} was sent back to the customer’s card.`);
    }
    if (outcome.status === 'processing') {
      go(agreementPath(agreementId), 'ok', 'Settlement agreed. The refund is on its way back to the customer’s card — Paystack confirms it when it lands.');
    }
    go(agreementPath(agreementId), 'ok', 'Settlement agreed. Refund failed — do it manually in Paystack.');
  }
  go(agreementPath(agreementId), 'ok', 'Settlement agreed. No refund — the business keeps the deposit.');
}

/** Reject the customer's settlement proposal. Nothing moves. */
export async function rejectSettlementAction(agreementId: string, settlementId: string) {
  if (!UUID.test(agreementId) || !UUID.test(settlementId)) redirect('/dashboard');
  const { supabase, user } = await session();
  const name = await ownerDisplayName(supabase, user.id);
  const { data, error } = await supabase.rpc('reject_settlement', { p_settlement: settlementId, p_name: name });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  await appendProofRecord({
    agreementId,
    eventType: 'settlement_rejected',
    actorType: 'creator',
    actorName: name,
    device: proofDevice(),
    detail: {}
  });
  go(agreementPath(agreementId), 'ok', 'Settlement proposal rejected. The existing terms stay in place.');
}

/** Decline the customer's request to cancel. The agreement continues. */
export async function declineCancellationRequestAction(agreementId: string, settlementId: string) {
  if (!UUID.test(agreementId) || !UUID.test(settlementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { data, error } = await supabase.rpc('decline_cancellation_request', { p_settlement: settlementId });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  await appendProofRecord({
    agreementId,
    eventType: 'settlement_rejected',
    actorType: 'creator',
    device: proofDevice(),
    detail: { kind: 'request' }
  });
  go(agreementPath(agreementId), 'ok', 'Cancellation request declined. The agreement continues.');
}

/** Raise a dispute: the reason and the sender's side in their own words. No refund moves while a dispute is open. */
export async function raiseDisputeAction(agreementId: string, formData: FormData) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase, user } = await session();
  const name = await ownerDisplayName(supabase, user.id);
  const parsed = parseDisputeForm({ ...Object.fromEntries(formData), name });
  if (!parsed.ok) go(agreementPath(agreementId), 'error', parsed.error);
  const { data, error } = await supabase.rpc('raise_dispute', {
    p_agreement: agreementId,
    p_reason: parsed.reason,
    p_statement: parsed.statement,
    p_name: parsed.name
  });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  await appendProofRecord({
    agreementId,
    eventType: 'dispute_raised',
    actorType: 'creator',
    actorName: parsed.name,
    device: proofDevice(),
    detail: { reason: parsed.reason }
  });
  try {
    await sendDisputeRaisedWhatsApp({ agreementId, reason: disputeReasonLabel(parsed.reason), toCustomer: true });
  } catch (err) {
    console.error('[raise-dispute] WhatsApp failed', err instanceof Error ? err.message : 'unknown error');
  }
  go(agreementPath(agreementId), 'ok', 'Dispute raised. No refund moves while a dispute is open.');
}

/** Record how a dispute was resolved, without moving money. A resolution that moves money goes through an accepted settlement instead. */
export async function resolveDisputeAction(agreementId: string, disputeId: string, formData: FormData) {
  if (!UUID.test(agreementId) || !UUID.test(disputeId)) redirect('/dashboard');
  const { supabase } = await session();
  const resolution = String(formData.get('resolution') ?? '').trim();
  if (!resolution || resolution.length > 2000) go(agreementPath(agreementId), 'error', 'Write what was decided, in up to 2,000 characters.');
  const { data, error } = await supabase.rpc('resolve_dispute', { p_dispute: disputeId, p_resolution: resolution });
  const result = (data ?? {}) as { ok?: boolean; error?: string };
  if (error || !result.ok) go(agreementPath(agreementId), 'error', errorCopy(result.error ?? 'default'));
  await appendProofRecord({
    agreementId,
    eventType: 'dispute_resolved',
    actorType: 'creator',
    device: proofDevice(),
    detail: { resolution: resolution.slice(0, 500) }
  });
  go(agreementPath(agreementId), 'ok', 'Dispute resolved.');
}

/** Retries a deposit refund Paystack rejected. Only a failed refund can be retried. */
export async function retryDepositRefundAction(agreementId: string) {
  if (!UUID.test(agreementId)) redirect('/dashboard');
  const { supabase } = await session();
  const { data: reset, error } = await supabase.rpc('reset_deposit_refund', { p_agreement: agreementId });
  if (error || reset !== true) go(agreementPath(agreementId), 'error', 'That refund cannot be retried. Refund it manually in Paystack.');
  const outcome = await processPendingDepositRefund(agreementId);
  if (outcome.status === 'refunded' || outcome.status === 'already_refunded') {
    go(agreementPath(agreementId), 'ok', 'The deposit was refunded to the client\u2019s card.');
  }
  if (outcome.status === 'processing') {
    go(agreementPath(agreementId), 'ok', 'The deposit refund is on its way back to the client\u2019s card — Paystack confirms it when it lands.');
  }
  go(agreementPath(agreementId), 'error', 'Refund failed — do it manually in Paystack.');
}

/** Called after the browser has uploaded a photo to the private avatars bucket. */
export async function saveAvatarAction(path: string) {
  const { supabase, user } = await session();
  const pattern = new RegExp(`^${user.id}/avatar-\\d{10,16}\\.(jpg|png|webp)$`);
  if (typeof path !== 'string' || !pattern.test(path)) go('/dashboard/settings', 'error', 'That photo could not be saved.');
  const { data: signed, error: readError } = await supabase.storage.from('avatars').createSignedUrl(path, 60);
  if (readError || !signed) go('/dashboard/settings', 'error', 'The photo upload did not complete. Please try again.');
  const { data: before } = await supabase.from('profiles').select('avatar_path').eq('id', user.id).maybeSingle();
  const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', user.id);
  if (error) go('/dashboard/settings', 'error', 'Your photo could not be saved. Run the latest database migration (0004) and try again.');
  if (before?.avatar_path && before.avatar_path !== path) await supabase.storage.from('avatars').remove([before.avatar_path]);
  go('/dashboard/settings', 'ok', 'Profile photo updated.');
}

export async function removeAvatarAction() {
  const { supabase, user } = await session();
  const { data: before } = await supabase.from('profiles').select('avatar_path').eq('id', user.id).maybeSingle();
  const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', user.id);
  if (error) go('/dashboard/settings', 'error', 'Your photo could not be removed. Please try again.');
  if (before?.avatar_path) await supabase.storage.from('avatars').remove([before.avatar_path]);
  go('/dashboard/settings', 'ok', 'Profile photo removed.');
}

export async function importClientsAction() {
  const { supabase } = await session();
  const { data, error } = await supabase.rpc('link_existing_customers');
  if (error) go('/dashboard/clients', 'error', 'Clients could not be imported. Run the latest database migrations (0006 and 0007) and try again.');
  go('/dashboard/clients', 'ok', `Linked ${data ?? 0} existing agreement${data === 1 ? '' : 's'} to client records.`);
}

export async function updateCustomerAction(customerId: string, formData: FormData) {
  if (!UUID.test(customerId)) redirect('/dashboard/clients');
  const { supabase } = await session();
  const text = (name: string) => String(formData.get(name) ?? '').trim();
  const name = text('name');
  const email = text('email').toLowerCase();
  const notes = text('notes');
  const phone = normalizePhone(text('phone'));
  const back = (kind: 'error' | 'ok', message: string) => go(`/dashboard/clients/${customerId}`, kind, message);
  if (!name || name.length > 120) back('error', 'Enter a client name of up to 120 characters.');
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) back('error', 'Enter a valid email address or leave it empty.');
  if (phone === null) back('error', 'Enter the phone number with its country code, for example +234...');
  if (notes.length > 1000) back('error', 'Notes must be 1,000 characters or fewer.');
  const { error } = await supabase.from('customers').update({ name, email: email || null, phone: phone ?? '', notes }).eq('id', customerId);
  if (error) back('error', error.code === '23505' ? 'Another client already uses that email address.' : 'The client could not be saved.');
  back('ok', 'Client saved. If you changed the email, any earlier verification was removed.');
}
