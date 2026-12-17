import { afterEach, describe, expect, it, vi } from 'vitest';

// The flow module is server-only code (it imports 'server-only' and
// next/headers through lib/proof). Stub both so the test runs in node.
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

import { hashOtpCode, verifyOtpAttempt, type OtpRow } from '@/lib/proof-core';
import {
  handleWhatsAppInboundMessage,
  resolveCustomerPhone,
  sendChangeProposalWhatsApp,
  sendDepositConfirmationWhatsApp
} from '@/lib/whatsapp-change-flow';
import type { InboundMessage } from '@/lib/whatsapp-inbound';

const AGREEMENT = 'agree-1';
const CHANGE = 'change-1';
const PHONE = '2348029864569';
const CODE = '482913';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** Minimal admin-client stand-in: table-aware singles/lists, chainable queries, stubbed rpc. */
function makeDb(opts: { singles?: Record<string, unknown>; lists?: Record<string, unknown[]>; rpc?: (fn: string) => unknown } = {}) {
  const chainFor = (table: string) => {
    const chain: Record<string, unknown> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.neq = () => chain;
    chain.in = () => chain;
    chain.order = () => chain;
    chain.limit = () => chain;
    chain.is = () => chain;
    chain.maybeSingle = async () => ({ data: opts.singles?.[table] ?? null });
    chain.insert = () => chain;
    chain.single = async () => ({ data: null, error: null });
    chain.update = () => chain;
    chain.then = (resolve: (v: unknown) => void) => Promise.resolve({ data: opts.lists?.[table] ?? [] }).then(resolve);
    return chain;
  };
  return {
    from: (table: string) => chainFor(table),
    rpc: async (fn: string, _args?: unknown) => (opts.rpc ? opts.rpc(fn) : { data: null, error: null })
  } as never;
}

function stubFetchOk() {
  const fetchMock = vi.fn(async (_url: unknown, _init?: { body?: unknown }) => ({
    ok: true,
    json: async () => ({ messages: [{ id: 'wamid.out1' }] })
  }));
  vi.stubGlobal('fetch', fetchMock);
  vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'test-token');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '123456');
  return fetchMock;
}

function activeOtpRow(): OtpRow {
  const now = new Date();
  return {
    id: 'otp-1',
    agreement_id: AGREEMENT,
    change_request_id: CHANGE,
    purpose: 'change_approval',
    phone: PHONE,
    code_hash: hashOtpCode(AGREEMENT, 'change_approval', CODE),
    attempts: 0,
    max_attempts: 5,
    expires_at: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    consumed_at: null,
    last_sent_at: now.toISOString(),
    created_at: now.toISOString()
  };
}

function agreementRow() {
  return {
    id: AGREEMENT,
    project_name: 'Business Website Design and Development',
    client_name: 'Michael Johnson',
    client_email: null,
    customer_id: null,
    owner_id: 'owner-1',
    status: 'approved',
    currency: 'NGN',
    current_amount_minor: 55000000,
    current_version: 2,
    revisions_used: 1
  };
}

function textMessage(text: string): InboundMessage {
  return { messageId: 'wamid.in1', from: PHONE, profileName: 'Michael Johnson', kind: 'text', text, buttonId: null, buttonTitle: null };
}

describe('OTP via WhatsApp (pure round-trip)', () => {
  it('a code hashed for a change approval verifies, and only for that agreement', () => {
    const row = activeOtpRow();
    expect(verifyOtpAttempt(row, AGREEMENT, CODE)).toEqual({ ok: true });
    expect(verifyOtpAttempt(row, AGREEMENT, '111111')).toEqual({ ok: false, error: 'wrong_code', attemptsLeft: 4 });
    expect(verifyOtpAttempt(row, 'agree-2', CODE)).toEqual({ ok: false, error: 'wrong_code', attemptsLeft: 4 });
  });
});

describe('nothing sends when WhatsApp is not configured', () => {
  it('proposal send stops before any network call', async () => {
    const fetchMock = stubFetchOk();
    const db = makeDb();
    const result = await sendChangeProposalWhatsApp(
      {
        agreementId: AGREEMENT,
        changeId: CHANGE,
        projectName: 'Business Website Design and Development',
        description: 'Add a contact page.',
        currency: 'NGN',
        currentMinor: 45000000,
        newMinor: 55000000,
        deltaMinor: 10000000,
        currentDate: '2027-01-14',
        newDate: '2027-01-14'
      },
      db
    );
    expect(result).toEqual({ ok: false, reason: 'whatsapp_not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('deposit confirmation stops before any network call', async () => {
    const fetchMock = stubFetchOk();
    const db = makeDb();
    const result = await sendDepositConfirmationWhatsApp({ agreementId: AGREEMENT, paidMinor: 22500000, currency: 'NGN' }, db);
    expect(result).toEqual({ ok: false, reason: 'whatsapp_not_configured' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no customer phone resolves when nothing is stored', async () => {
    const db = makeDb();
    expect(await resolveCustomerPhone(AGREEMENT, db)).toBeNull();
  });
});

describe('inbound webhook handling (stubbed database)', () => {
  it('ignores a text from an unknown number and sends nothing', async () => {
    const fetchMock = stubFetchOk();
    const db = makeDb();
    const result = await handleWhatsAppInboundMessage(textMessage('Hello, I want a change.'), db);
    expect(result).toEqual({ handled: true, reason: 'unknown_sender' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a wrong code is refused with the tries left, and the attempt counts', async () => {
    const fetchMock = stubFetchOk();
    const db = makeDb({ singles: { proof_otp_codes: activeOtpRow() } });
    const result = await handleWhatsAppInboundMessage(textMessage('111111'), db);
    expect(result).toEqual({ handled: true, reason: 'wrong_code' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body ?? '{}'));
    expect(body.text.body).toContain('Wrong code');
    expect(body.text.body).toContain('4 tries left');
  });

  it('the right code approves the change and sends the confirmation template', async () => {
    const fetchMock = stubFetchOk();
    const db = makeDb({
      singles: {
        proof_otp_codes: activeOtpRow(),
        agreements: agreementRow(),
        share_links: { token_hash: 'hash123' },
        agreement_versions: { terms: { included_revisions: 2 } }
      },
      rpc: (fn) => (fn === 'customer_decide_change' ? { data: { ok: true, decision: 'approve' }, error: null } : { data: null, error: null })
    });
    const result = await handleWhatsAppInboundMessage(textMessage(CODE), db);
    expect(result).toEqual({ handled: true, reason: 'change_approved' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body ?? '{}'));
    expect(body.template.name).toBe('agreedlink_change_approved');
    const text = String(body.template.components[0].parameters[0].text);
    expect(text).toContain('₦550,000.00');
    expect(text).toContain('1 of 2 used');
  });
});
