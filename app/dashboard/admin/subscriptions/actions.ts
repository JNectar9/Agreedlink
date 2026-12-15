'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isValidWhatsAppNumber, toWhatsAppDigits } from '@/lib/site';
import { parseMoneyToMinor } from '@/lib/money';
import { isPaidPlan, isUuid, parsePriceToMinor, subscriptionErrorCopy } from '@/lib/subscriptions';

const BASE = '/dashboard/admin/subscriptions';

/** Only paths inside the admin page are accepted as a return address. */
function backPath(formData: FormData): string {
  const value = String(formData.get('back') ?? '');
  return value === BASE || value.startsWith(`${BASE}?`) ? value : BASE;
}

function go(back: string, kind: 'error' | 'ok', message: string): never {
  redirect(`${back}${back.includes('?') ? '&' : '?'}${kind}=${encodeURIComponent(message)}`);
}

/** A naira price typed by the admin, in kobo. Must be above zero and within the database limit. */
function parseNairaToMinor(input: string): number | null {
  const minor = parseMoneyToMinor(input, 'NGN');
  return minor !== null && minor > 0 && minor <= 1_000_000_000 ? minor : null;
}

/** Signed-in admin only. Every database function also checks is_admin() itself, so this is a second lock. */
async function adminSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) redirect('/dashboard');
  return supabase;
}

const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

function optionalMonths(value: string): number | null | undefined {
  if (value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : undefined;
}

export async function approveRequestAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const id = text(formData, 'request_id');
  if (!isUuid(id)) go(back, 'error', 'That request could not be found.');
  const amountText = text(formData, 'amount');
  // The amount is in the currency of the request (naira for new requests, dollars for older ones).
  const currency = text(formData, 'currency') === 'NGN' ? 'NGN' : 'USD';
  const amount = amountText === '' ? null : currency === 'NGN' ? parseNairaToMinor(amountText) : parsePriceToMinor(amountText);
  if (amountText !== '' && amount === null) go(back, 'error', currency === 'NGN' ? 'Enter the amount received in naira, for example 14000.' : 'Enter the amount received in dollars, for example 9 or 24.50.');
  const months = optionalMonths(text(formData, 'months'));
  if (months === undefined) go(back, 'error', 'Choose between 1 and 12 months.');
  const { error } = await supabase.rpc('admin_approve_request', {
    p_request: id,
    p_payment_reference: text(formData, 'payment_reference') || null,
    p_amount_minor: amount,
    p_months: months,
    p_notes: text(formData, 'notes').slice(0, 1000) || null
  });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Request approved. The customer now has paid access and was notified.');
}

export async function rejectRequestAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const id = text(formData, 'request_id');
  if (!isUuid(id)) go(back, 'error', 'That request could not be found.');
  const reason = text(formData, 'reason');
  if (reason.length < 3 || reason.length > 500) go(back, 'error', 'Enter a reason of 3 to 500 characters. The customer will see it.');
  const { error } = await supabase.rpc('admin_reject_request', { p_request: id, p_reason: reason });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Request rejected. The customer was notified with your reason.');
}

export async function renewSubscriptionAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const id = text(formData, 'subscription_id');
  if (!isUuid(id)) go(back, 'error', 'That subscription could not be found.');
  const months = Number(text(formData, 'months'));
  if (!Number.isInteger(months) || months < 1 || months > 12) go(back, 'error', 'Choose between 1 and 12 months.');
  const amount = parseNairaToMinor(text(formData, 'amount'));
  if (amount === null) go(back, 'error', 'Enter the amount received in naira, for example 14000.');
  const reference = text(formData, 'payment_reference');
  if (reference.length < 3 || reference.length > 120) go(back, 'error', 'Enter the payment reference (3 to 120 characters).');
  const { error } = await supabase.rpc('admin_renew_subscription', {
    p_subscription: id,
    p_months: months,
    p_payment_reference: reference,
    p_amount_minor: amount,
    p_notes: text(formData, 'notes').slice(0, 1000) || null,
    // The amount above was typed in naira, so the renewal is recorded in naira —
    // even when the subscription being renewed was originally recorded in dollars.
    p_currency: 'NGN'
  });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Subscription renewed. The new period follows the current one.');
}

export async function cancelSubscriptionAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const id = text(formData, 'subscription_id');
  if (!isUuid(id)) go(back, 'error', 'That subscription could not be found.');
  const reason = text(formData, 'reason');
  if (reason.length < 3 || reason.length > 500) go(back, 'error', 'Enter a reason of 3 to 500 characters.');
  const { error } = await supabase.rpc('admin_cancel_subscription', { p_subscription: id, p_reason: reason });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Subscription cancelled. The customer is back on Trial (used up) and was notified. The record is kept as history.');
}

export async function grantComplimentaryAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const userId = text(formData, 'user_id');
  if (!isUuid(userId)) go(back, 'error', 'Enter a valid account ID.');
  const plan = text(formData, 'plan');
  if (!isPaidPlan(plan)) go(back, 'error', 'Choose Pro or Premium.');
  const months = Number(text(formData, 'months'));
  if (!Number.isInteger(months) || months < 1 || months > 12) go(back, 'error', 'Choose between 1 and 12 months.');
  const reason = text(formData, 'reason');
  if (reason.length < 3 || reason.length > 1000) go(back, 'error', 'Enter a reason of 3 to 1,000 characters.');
  const { error } = await supabase.rpc('admin_grant_complimentary', { p_user: userId, p_plan: plan, p_months: months, p_reason: reason });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Complimentary subscription granted. It is labelled as complimentary in the history.');
}

export async function updateConfigAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  // The prices customers see and pay are in naira — these are the amounts Paystack charges.
  const ngnPro = parseNairaToMinor(text(formData, 'ngn_pro'));
  const ngnPremium = parseNairaToMinor(text(formData, 'ngn_premium'));
  if (ngnPro === null || ngnPremium === null) go(back, 'error', 'Enter both naira prices, above zero, with at most 2 decimals.');
  const ngnPerAgreement = parseNairaToMinor(text(formData, 'ngn_per_agreement'));
  if (ngnPerAgreement === null) go(back, 'error', 'Enter the per-agreement price in naira, above zero, with at most 2 decimals.');
  const ngnExtraRevision = parseNairaToMinor(text(formData, 'ngn_extra_revision'));
  if (ngnExtraRevision === null) go(back, 'error', 'Enter the extra-revision fee in naira, above zero, with at most 2 decimals.');
  const trialRaw = Number(text(formData, 'trial_agreements'));
  if (!Number.isInteger(trialRaw) || trialRaw < 0 || trialRaw > 100) go(back, 'error', 'Enter the trial agreements as a whole number from 0 to 100.');
  const instructions = String(formData.get('payment_instructions') ?? '').trim();
  if (instructions.length > 2000) go(back, 'error', 'Payment instructions must be 2,000 characters or fewer.');
  const email = text(formData, 'support_email');
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) go(back, 'error', 'Enter a valid support email or leave it empty.');
  const whatsapp = text(formData, 'support_whatsapp');
  if (whatsapp && (whatsapp.length > 30 || !isValidWhatsAppNumber(toWhatsAppDigits(whatsapp)))) go(back, 'error', 'Enter the WhatsApp number with its country code, for example +234..., or leave it empty.');
  const { error: ngnError } = await supabase.rpc('admin_update_paystack_config', {
    p_enabled: null,
    p_price_pro_ngn_minor: ngnPro,
    p_price_premium_ngn_minor: ngnPremium,
    p_price_per_agreement_ngn_minor: ngnPerAgreement,
    p_trial_agreements: trialRaw,
    p_price_extra_revision_ngn_minor: ngnExtraRevision
  });
  if (ngnError) go(back, 'error', subscriptionErrorCopy(ngnError));
  // Support details are saved through the same config call as before; the old USD prices
  // are passed as null so they are left untouched — nothing is priced in dollars any more.
  const { error } = await supabase.rpc('admin_update_subscription_config', {
    p_price_pro_minor: null,
    p_price_premium_minor: null,
    p_payment_instructions: instructions,
    p_support_email: email,
    p_support_whatsapp: whatsapp
  });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', 'Settings saved. New prices apply to new payments; requests already sent keep the price they were created with.');
}

/** WhatsApp notifications switch (migration 20261116). The access token is never
 * entered here — it lives in Vercel env vars (WHATSAPP_ACCESS_TOKEN) only. */
export async function updateWhatsAppConfigAction(formData: FormData) {
  const supabase = await adminSession();
  const back = backPath(formData);
  const enabled = formData.get('whatsapp_enabled') === 'on';
  const phoneNumberId = text(formData, 'whatsapp_phone_number_id');
  if (phoneNumberId && (phoneNumberId.length > 100 || !/^[0-9]+$/.test(phoneNumberId))) {
    go(back, 'error', 'Enter the WhatsApp Business phone number ID (digits only) or leave it empty.');
  }
  const { error } = await supabase.rpc('admin_update_whatsapp_config', {
    p_enabled: enabled,
    p_phone_number_id: phoneNumberId || null
  });
  if (error) go(back, 'error', subscriptionErrorCopy(error));
  go(back, 'ok', enabled ? 'WhatsApp notifications switched on. Messages are sent only to users who opted in.' : 'WhatsApp notifications switched off. Queued messages stay pending until you switch this back on.');
}
