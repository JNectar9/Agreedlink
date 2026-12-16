import { describe, expect, it } from 'vitest';
import { createSubaccount, isValidAccountNumber, listBanks, resolveAccount, updateSubaccount } from '@/lib/paystack-subaccounts';

const secret = 'sk_test_x';
const respond = (status: number, body: unknown): typeof fetch =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('isValidAccountNumber', () => {
  it('accepts 6 to 17 digits and rejects anything else', () => {
    expect(isValidAccountNumber('012345')).toBe(true);
    expect(isValidAccountNumber('01234567890123456')).toBe(true);
    expect(isValidAccountNumber('12345')).toBe(false);
    expect(isValidAccountNumber('012345678901234567')).toBe(false);
    expect(isValidAccountNumber('01234abcde')).toBe(false);
    expect(isValidAccountNumber('')).toBe(false);
    expect(isValidAccountNumber(' 0123456789 ')).toBe(true);
  });
});

describe('listBanks', () => {
  it('returns the banks Paystack lists for the currency, sorted by name', async () => {
    const banks = await listBanks(
      { secret, currency: 'NGN' },
      respond(200, { status: true, data: [{ name: 'Zenith Bank', code: '057' }, { name: 'Access Bank', code: '044' }] })
    );
    expect(banks).toEqual({ ok: true, banks: [{ name: 'Access Bank', code: '044' }, { name: 'Zenith Bank', code: '057' }] });
  });

  it('asks Paystack for the right currency and sends the secret', async () => {
    let url = '';
    let auth = '';
    const spy = (async (u: unknown, init?: RequestInit) => {
      url = String(u);
      auth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
      return new Response(JSON.stringify({ status: true, data: [] }), { status: 200 });
    }) as unknown as typeof fetch;
    await listBanks({ secret, currency: 'KES' }, spy);
    expect(url).toContain('/bank?currency=KES');
    expect(auth).toBe('Bearer sk_test_x');
  });

  it('pages through the whole list, so banks past the first 100 still appear', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => ({ name: `Bank ${String(i + 1).padStart(3, '0')}`, code: String(100 + i) }));
    const spy = (async (u: unknown) => {
      const url = String(u);
      const page = Number(new URL(url).searchParams.get('page') ?? '1');
      const data = page === 1 ? page1 : page === 2 ? [{ name: 'Zenith Bank', code: '057' }] : [];
      return new Response(JSON.stringify({ status: true, data }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await listBanks({ secret, currency: 'NGN' }, spy);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.banks.length).toBe(101);
      expect(result.banks.some((b) => b.name === 'Zenith Bank' && b.code === '057')).toBe(true);
    }
  });

  it('rejects a bad currency and a Paystack failure without crashing', async () => {
    expect((await listBanks({ secret, currency: 'XX' }, respond(200, {}))).ok).toBe(false);
    expect((await listBanks({ secret, currency: 'NGN' }, respond(200, { status: false, message: 'Currency not supported' }))).ok).toBe(false);
    const failed = await listBanks({ secret, currency: 'NGN' }, respond(500, {}));
    expect(failed.ok).toBe(false);
    if (!failed.ok) expect(failed.transient).toBe(true);
  });
});

describe('resolveAccount', () => {
  it('returns the account holder name for a valid account', async () => {
    const result = await resolveAccount(
      { secret, accountNumber: '0123456789', bankCode: '057' },
      respond(200, { status: true, data: { account_number: '0123456789', account_name: 'Ada Lovelace' } })
    );
    expect(result).toEqual({ ok: true, accountName: 'Ada Lovelace', accountNumber: '0123456789' });
  });

  it('rejects bad account numbers and an empty bank code before calling Paystack', async () => {
    const never = (async () => { throw new Error('must not be called'); }) as unknown as typeof fetch;
    expect((await resolveAccount({ secret, accountNumber: '123', bankCode: '057' }, never)).ok).toBe(false);
    expect((await resolveAccount({ secret, accountNumber: '01234abcde', bankCode: '057' }, never)).ok).toBe(false);
    expect((await resolveAccount({ secret, accountNumber: '0123456789', bankCode: '' }, never)).ok).toBe(false);
  });

  it('surfaces Paystack’s own message when the account cannot be verified', async () => {
    const result = await resolveAccount(
      { secret, accountNumber: '0123456789', bankCode: '057' },
      respond(200, { status: false, message: 'Account number could not be resolved' })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain('could not be resolved');
  });
});

describe('createSubaccount', () => {
  it('creates the subaccount with a 0% share for AgreedLink and returns the code', async () => {
    let sent: Record<string, unknown> = {};
    let url = '';
    let method = '';
    const spy = (async (u: unknown, init?: RequestInit) => {
      url = String(u);
      method = String(init?.method ?? '');
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ status: true, data: { subaccount_code: 'ACCT_abc123' } }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await createSubaccount({ secret, businessName: 'Ada Designs', bankCode: '057', accountNumber: '0123456789' }, spy);
    expect(result).toEqual({ ok: true, subaccountCode: 'ACCT_abc123' });
    expect(url).toContain('/subaccount');
    expect(method).toBe('POST');
    expect(sent).toMatchObject({ business_name: 'Ada Designs', settlement_bank: '057', account_number: '0123456789', percentage_charge: 0 });
  });

  it('rejects bad input before calling Paystack', async () => {
    const never = (async () => { throw new Error('must not be called'); }) as unknown as typeof fetch;
    expect((await createSubaccount({ secret, businessName: '', bankCode: '057', accountNumber: '0123456789' }, never)).ok).toBe(false);
    expect((await createSubaccount({ secret, businessName: 'Ada', bankCode: '057', accountNumber: '123' }, never)).ok).toBe(false);
  });
});

describe('updateSubaccount', () => {
  it('moves the subaccount to the new bank, keeping the 0% share', async () => {
    let sent: Record<string, unknown> = {};
    let url = '';
    let method = '';
    const spy = (async (u: unknown, init?: RequestInit) => {
      url = String(u);
      method = String(init?.method ?? '');
      sent = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ status: true, data: { subaccount_code: 'ACCT_abc123' } }), { status: 200 });
    }) as unknown as typeof fetch;
    const result = await updateSubaccount({ secret, subaccountCode: 'ACCT_abc123', bankCode: '044', accountNumber: '9876543210' }, spy);
    expect(result).toEqual({ ok: true });
    expect(url).toContain('/subaccount/ACCT_abc123');
    expect(method).toBe('PUT');
    expect(sent).toMatchObject({ settlement_bank: '044', account_number: '9876543210', percentage_charge: 0 });
  });

  it('rejects an empty subaccount code before calling Paystack', async () => {
    const never = (async () => { throw new Error('must not be called'); }) as unknown as typeof fetch;
    expect((await updateSubaccount({ secret, subaccountCode: '', bankCode: '044', accountNumber: '9876543210' }, never)).ok).toBe(false);
  });
});
