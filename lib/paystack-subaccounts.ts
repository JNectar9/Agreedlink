// Server-only helpers for Paystack subaccounts (direct payouts to freelancers).
// The secret key is passed in by the caller from the server environment
// (PAYSTACK_SECRET_KEY) — never in the browser, never logged.
// A subaccount holds the freelancer's bank details. A deposit checkout passes
// the subaccount code, so Paystack sends the deposit straight to that bank
// and AgreedLink never holds the money. AgreedLink keeps 0% of deposits:
// a deposit is the client's money for the freelancer, not AgreedLink revenue.
// The freelancer nets the deposit minus Paystack's card fee.

export type PaystackBank = { name: string; code: string };

export type BanksResult = { ok: true; banks: PaystackBank[] } | { ok: false; transient: boolean; message: string };
export type ResolveResult =
  | { ok: true; accountName: string; accountNumber: string }
  | { ok: false; transient: boolean; message: string };
export type SubaccountResult =
  | { ok: true; subaccountCode: string }
  | { ok: false; transient: boolean; message: string };
export type UpdateSubaccountResult = { ok: true } | { ok: false; transient: boolean; message: string };

/** Account numbers are digits only, 6 to 17 digits. */
export function isValidAccountNumber(value: string): boolean {
  return /^[0-9]{6,17}$/.test(value.trim());
}

type PaystackResponse = { status?: boolean; message?: string; data?: unknown } | null;

type RequestOutcome =
  | { ok: true; status: number; body: PaystackResponse }
  | { ok: false; transient: boolean; message: string };

async function paystackRequest(
  secret: string,
  path: string,
  options: { method?: string; body?: unknown },
  fetchImpl: typeof fetch,
  timeoutMs: number
): Promise<RequestOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`https://api.paystack.co${path}`, {
      method: options.method ?? 'GET',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store',
      signal: controller.signal
    });
    const body = (await res.json().catch(() => null)) as PaystackResponse;
    if (res.status === 429 || res.status >= 500) return { ok: false, transient: true, message: `Paystack HTTP ${res.status}` };
    return { ok: true, status: res.status, body };
  } catch (err) {
    return { ok: false, transient: true, message: err instanceof Error ? err.message.slice(0, 200) : 'Network error' };
  } finally {
    clearTimeout(timer);
  }
}

function paystackError(body: PaystackResponse, fallback: string): string {
  const message = typeof body?.message === 'string' ? body.message : '';
  return (message || fallback).slice(0, 200);
}

function fail(message: string): { ok: false; transient: boolean; message: string } {
  return { ok: false, transient: false, message };
}

/** Banks Paystack can settle to in this currency, for the bank picker.
 * Paystack returns at most 100 banks per page and the NGN list is longer
 * than that, so page through all of them. Fetching only the first page
 * cut off banks late in the alphabet — Zenith Bank, for example, never
 * appeared. */
export async function listBanks(
  args: { secret: string; currency: string },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10_000
): Promise<BanksResult> {
  if (!args.secret) return fail('Paystack is not set up yet.');
  const currency = args.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return fail('Choose a valid currency.');
  const perPage = 100;
  const seen = new Map<string, PaystackBank>();
  for (let page = 1; page <= 10; page++) {
    const res = await paystackRequest(args.secret, `/bank?currency=${currency}&perPage=${perPage}&page=${page}`, {}, fetchImpl, timeoutMs);
    if (!res.ok) return { ok: false, transient: res.transient, message: res.message };
    const data = res.body?.data;
    if (!res.body?.status || !Array.isArray(data)) {
      return fail(paystackError(res.body, 'Paystack could not list banks for this currency.'));
    }
    for (const b of data as { name?: unknown; code?: unknown }[]) {
      if (typeof b.name === 'string' && b.name && (typeof b.code === 'string' || typeof b.code === 'number')) {
        seen.set(String(b.code), { name: b.name, code: String(b.code) });
      }
    }
    if (data.length < perPage) break;
  }
  const banks = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { ok: true, banks };
}

/**
 * Checks the account number with the bank and returns the account holder's
 * name. Show the name to the freelancer before saving: Paystack is not liable
 * for payouts sent to a wrong account.
 */
export async function resolveAccount(
  args: { secret: string; accountNumber: string; bankCode: string },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10_000
): Promise<ResolveResult> {
  if (!args.secret) return fail('Paystack is not set up yet.');
  const accountNumber = args.accountNumber.trim();
  if (!isValidAccountNumber(accountNumber)) return fail('Enter an account number of 6 to 17 digits.');
  const bankCode = args.bankCode.trim();
  if (!bankCode) return fail('Choose a bank.');
  const res = await paystackRequest(
    args.secret,
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
    {},
    fetchImpl,
    timeoutMs
  );
  if (!res.ok) return { ok: false, transient: res.transient, message: res.message };
  const data = res.body?.data as { account_name?: unknown; account_number?: unknown } | null;
  if (!res.body?.status || !data || typeof data.account_name !== 'string' || !data.account_name) {
    return fail(paystackError(res.body, 'That account number could not be verified for this bank.'));
  }
  return { ok: true, accountName: data.account_name, accountNumber: String(data.account_number ?? accountNumber) };
}

/**
 * Creates a Paystack subaccount for the freelancer's bank. percentage_charge
 * is 0: AgreedLink keeps nothing from deposits. The card fee comes out of the
 * freelancer's share, so they net the deposit minus Paystack's fee.
 */
export async function createSubaccount(
  args: { secret: string; businessName: string; bankCode: string; accountNumber: string },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000
): Promise<SubaccountResult> {
  if (!args.secret) return fail('Paystack is not set up yet.');
  const businessName = args.businessName.trim().slice(0, 120);
  if (!businessName) return fail('Enter a business name.');
  if (!args.bankCode.trim()) return fail('Choose a bank.');
  if (!isValidAccountNumber(args.accountNumber)) return fail('Enter an account number of 6 to 17 digits.');
  const res = await paystackRequest(
    args.secret,
    '/subaccount',
    {
      method: 'POST',
      body: {
        business_name: businessName,
        settlement_bank: args.bankCode.trim(),
        account_number: args.accountNumber.trim(),
        percentage_charge: 0
      }
    },
    fetchImpl,
    timeoutMs
  );
  if (!res.ok) return { ok: false, transient: res.transient, message: res.message };
  const data = res.body?.data as { subaccount_code?: unknown } | null;
  if (!res.body?.status || !data || typeof data.subaccount_code !== 'string' || !data.subaccount_code) {
    return fail(paystackError(res.body, 'Paystack could not create the payout account.'));
  }
  return { ok: true, subaccountCode: data.subaccount_code };
}

/** Moves an existing subaccount to a new bank account. The 0% share is kept. */
export async function updateSubaccount(
  args: { secret: string; subaccountCode: string; bankCode: string; accountNumber: string },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000
): Promise<UpdateSubaccountResult> {
  if (!args.secret) return fail('Paystack is not set up yet.');
  const subaccountCode = args.subaccountCode.trim();
  if (!subaccountCode) return fail('No payout account to update.');
  if (!args.bankCode.trim()) return fail('Choose a bank.');
  if (!isValidAccountNumber(args.accountNumber)) return fail('Enter an account number of 6 to 17 digits.');
  const res = await paystackRequest(
    args.secret,
    `/subaccount/${encodeURIComponent(subaccountCode)}`,
    {
      method: 'PUT',
      body: {
        settlement_bank: args.bankCode.trim(),
        account_number: args.accountNumber.trim(),
        percentage_charge: 0
      }
    },
    fetchImpl,
    timeoutMs
  );
  if (!res.ok) return { ok: false, transient: res.transient, message: res.message };
  if (!res.body?.status) return fail(paystackError(res.body, 'Paystack could not update the payout account.'));
  return { ok: true };
}
