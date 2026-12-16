'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { isServerConfigured, isSupabaseConfigured, siteUrl } from '@/lib/env';
import { hashToken, TOKEN_PATTERN } from '@/lib/tokens';
import { parseDecision } from '@/lib/validation';
import { checkoutErrorCopy, initializePaystackTransaction, newPaystackReference } from '@/lib/paystack-checkout';
import { PAYSTACK_CURRENCIES } from '@/lib/money';
import { processPendingDepositRefund } from '@/lib/deposit-refunds';
import { errorCopy } from '@/messages/en';

type RpcResult = { ok: boolean; error?: string; decision?: string; refund_requested?: boolean };

function back(token: string, kind: 'error' | 'done', value: string): never {
  redirect(`/a/${token}?${kind}=${encodeURIComponent(value)}`);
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

export async function decideAgreementAction(token: string, formData: FormData) {
  const parsed = parseDecision(Object.fromEntries(formData), ['approve', 'decline', 'clarify'] as const);
  if (!parsed.ok) back(token, 'error', parsed.error);
  const result = await call(token, 'customer_decide_agreement', {
    p_decision: parsed.decision,
    p_name: parsed.name,
    p_email: parsed.email,
    p_message: parsed.message,
    p_version: Number(formData.get('version'))
  });
  if (!result.ok) back(token, 'error', errorCopy(result.error));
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
  const result = await call(token, 'customer_decide_change', {
    p_change: changeId,
    p_decision: parsed.decision,
    p_name: parsed.name,
    p_email: parsed.email,
    p_message: parsed.message
  });
  if (!result.ok) back(token, 'error', errorCopy(result.error));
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
