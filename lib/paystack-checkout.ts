// Helpers for starting a Paystack card checkout. Server use only: the secret key is passed in by the caller.
import { randomBytes } from 'node:crypto';
import { formatMinor } from './money';

export type PaystackConfigExtras = {
  paystack_enabled?: boolean;
  ngn_prices?: { pro: number; premium: number };
  /** One agreement bought on its own, in kobo, from subscription_config (default ₦2,500). */
  per_agreement_ngn?: number;
  /** Free trial agreements, total ever, from subscription_config (default 3). */
  trial_agreements?: number;
  /** Fee for one revision beyond the included count, in kobo, from subscription_config (default ₦5,000). */
  extra_revision_ngn?: number;
};

export type PaystackBillingExtras = {
  paystack?: { plan: 'pro' | 'premium'; current_period_end: string | null } | null;
  paystack_payments?: { plan: 'pro' | 'premium' | 'per_agreement' | 'deposit'; amount_minor: number; currency: string; paid_at: string; period_start: string; period_end: string }[];
};

/** Agreement credits for the signed-in user, from my_agreement_credits(). Credits never expire. */
export type AgreementCredits = { balance: number; granted: number; spent: number };

/** A new, hard-to-guess transaction reference, for example agl_3f9a... (28 characters). */
export function newPaystackReference(): string {
  return `agl_${randomBytes(12).toString('hex')}`;
}

/** The browser is only ever sent to Paystack's own checkout address. */
export function isPaystackCheckoutUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'checkout.paystack.com';
  } catch {
    return false;
  }
}

/** Naira amounts come from kobo: 1400000 -> the naira sign and 14,000.00 */
export function formatNgn(minor: number): string {
  return formatMinor(minor, 'NGN');
}

const CHECKOUT_ERRORS: Record<string, string> = {
  paystack_disabled: 'Card payments are not available right now. Please contact support.',
  manual_subscription_active: 'You already have an active plan. Card payment opens when it ends.',
  active_subscription_exists: 'You already have an active plan on a different tier paid by card. Wait until it ends to switch plans, or contact support.',
  invalid_plan: 'Choose Pro or Premium.',
  invalid_quantity: 'Choose between 1 and 5 agreements.',
  agreement_not_found: 'We could not find that agreement.',
  deposit_already_paid: 'The deposit for this agreement has already been paid.',
  deposit_pending: 'There is already a deposit payment in progress for this agreement. Please wait for it to finish.',
  balance_already_paid: 'The balance for this agreement has already been paid.',
  balance_pending: 'There is already a balance payment in progress for this agreement. Please wait for it to finish.',
  deposit_not_paid: 'The deposit has to be paid first, before the balance.',
  balance_not_due: 'The balance is not due yet. It can be paid once it is due.',
  invalid_state: 'That payment is not available for this agreement right now.',
  not_found: 'We could not find your account. Please sign in again.',
  paystack_transactions_currency_check: 'Card payment is not available in this currency yet. Please use naira or dollars.'
};

export function checkoutErrorCopy(error: { message?: string; code?: string } | null | undefined): string {
  if (!error) return 'Something went wrong. Please try again.';
  if (error.code === '42883' || error.code === 'PGRST202' || error.code === '42P01' || error.code === 'PGRST205') {
    return 'Card payments are not set up in the database yet. Please contact support.';
  }
  const message = error.message ?? '';
  const code = Object.keys(CHECKOUT_ERRORS).find((key) => message.includes(key));
  return code ? CHECKOUT_ERRORS[code] : 'Something went wrong. Please try again.';
}

export type InitializeResult = { ok: true; authorizationUrl: string } | { ok: false; message: string };

/** Creates the Paystack transaction. The amount is the server-side price in minor units, in the given currency (naira unless stated). */
export async function initializePaystackTransaction(
  args: {
    secret: string;
    email: string;
    amountMinor: number;
    /** Currency Paystack should charge in, e.g. 'NGN' or 'USD'. Defaults to 'NGN'. */
    currency?: string;
    reference: string;
    callbackUrl: string;
    metadata: Record<string, string>;
    /** Paystack subaccount code: the payment is split to this subaccount. Only deposits use it. */
    subaccount?: string;
    /** Who bears the Paystack card fee. 'subaccount' for deposits, so the fee comes out of the freelancer's share. */
    bearer?: 'account' | 'subaccount';
  },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000
): Promise<InitializeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${args.secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: args.email,
        amount: args.amountMinor,
        currency: args.currency ?? 'NGN',
        reference: args.reference,
        callback_url: args.callbackUrl,
        metadata: args.metadata,
        ...(args.subaccount ? { subaccount: args.subaccount } : {}),
        ...(args.bearer ? { bearer: args.bearer } : {})
      }),
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) return { ok: false, message: `Paystack HTTP ${res.status}` };
    const body = (await res.json()) as { status?: boolean; data?: { authorization_url?: string; reference?: string } | null };
    const url = body?.data?.authorization_url;
    if (!body?.status || body.data?.reference !== args.reference || !isPaystackCheckoutUrl(url)) {
      return { ok: false, message: 'Paystack returned an unexpected answer' };
    }
    return { ok: true, authorizationUrl: url };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message.slice(0, 200) : 'Network error' };
  } finally {
    clearTimeout(timer);
  }
}
