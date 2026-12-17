import { describe, expect, it } from 'vitest';
import {
  computeProofHash,
  compromisedChain,
  generateOtpCode,
  hashOtpCode,
  maskPhone,
  mintProofTicket,
  otpCanResend,
  otpCodeEquals,
  otpStatus,
  proofCanonical,
  readProofTicket,
  stableStringify,
  verifyOtpAttempt,
  verifyProofChain,
  type OtpRow,
  type ProofEventType,
  type ProofRecord,
  type VerificationMethod
} from '@/lib/proof-core';
import { buildProofPdf, proofHashShort, proofPdfFileName, type ProofPdfInput } from '@/lib/proof-pdf';

const AGREEMENT = '00000000-0000-0000-0000-000000000001';

function buildChain(
  events: { event_type: ProofEventType; verification_method?: VerificationMethod; detail?: Record<string, unknown> }[]
): ProofRecord[] {
  let prev = '';
  return events.map((e, i) => {
    const rec = {
      agreement_id: AGREEMENT,
      event_type: e.event_type,
      version_number: 1,
      actor_type: 'customer' as const,
      actor_name: 'Adaeze Okafor',
      verification_method: e.verification_method ?? 'none',
      verified_phone: e.verification_method === 'whatsapp_code' ? '2348029864569' : null,
      device: 'Mozilla/5.0 test',
      detail: e.detail ?? {},
      created_at: '2026-12-17T10:00:00.000Z',
      prev_hash: prev
    };
    const hash = computeProofHash(rec);
    prev = hash;
    return { id: i + 1, ...rec, dedupe_key: null, hash };
  });
}

function makeOtpRow(overrides: Partial<OtpRow> = {}): OtpRow {
  const now = new Date('2026-12-17T10:00:00.000Z');
  return {
    id: 'otp-1',
    agreement_id: AGREEMENT,
    change_request_id: null,
    purpose: 'agreement_approval',
    phone: '2348029864569',
    code_hash: hashOtpCode(AGREEMENT, 'agreement_approval', '482913'),
    attempts: 0,
    max_attempts: 5,
    expires_at: new Date(now.getTime() + 10 * 60 * 1000).toISOString(),
    consumed_at: null,
    last_sent_at: now.toISOString(),
    created_at: now.toISOString(),
    ...overrides
  };
}

describe('proof hashing', () => {
  it('canonicalises records the same way regardless of key order', () => {
    const a = proofCanonical({
      agreement_id: AGREEMENT,
      event_type: 'approved',
      version_number: 1,
      actor_type: 'customer',
      actor_name: 'Adaeze',
      verification_method: 'whatsapp_code',
      verified_phone: '2348029864569',
      device: 'test',
      detail: { b: 2, a: 1 },
      created_at: '2026-12-17T10:00:00.000Z',
      prev_hash: ''
    });
    const b = proofCanonical({
      agreement_id: AGREEMENT,
      event_type: 'approved',
      version_number: 1,
      actor_type: 'customer',
      actor_name: 'Adaeze',
      verification_method: 'whatsapp_code',
      verified_phone: '2348029864569',
      device: 'test',
      detail: { a: 1, b: 2 },
      created_at: '2026-12-17T10:00:00.000Z',
      prev_hash: ''
    });
    expect(a).toBe(b);
    expect(stableStringify({ b: 2, a: 1 })).toBe('{"a":1,"b":2}');
  });

  it('changes the hash when any hashed field changes', () => {
    const base = {
      agreement_id: AGREEMENT,
      event_type: 'approved' as const,
      version_number: 1,
      actor_type: 'customer',
      actor_name: 'Adaeze',
      verification_method: 'whatsapp_code' as const,
      verified_phone: '2348029864569',
      device: 'test',
      detail: { amount_minor: 450000 },
      created_at: '2026-12-17T10:00:00.000Z',
      prev_hash: ''
    };
    const hash = computeProofHash(base);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(computeProofHash(base)).toBe(hash);
    expect(computeProofHash({ ...base, detail: { amount_minor: 350000 } })).not.toBe(hash);
    expect(computeProofHash({ ...base, prev_hash: 'abc' })).not.toBe(hash);
    expect(computeProofHash({ ...base, actor_name: 'Someone else' })).not.toBe(hash);
  });
});

describe('verifyProofChain', () => {
  it('passes an intact chain and reports verification and changes', () => {
    const records = buildChain([
      { event_type: 'created', detail: { amount_minor: 450000, currency: 'NGN' } },
      { event_type: 'approved', verification_method: 'whatsapp_code', detail: { amount_minor: 450000, currency: 'NGN' } },
      { event_type: 'deposit_paid', detail: { amount_minor: 225000, currency: 'NGN', reference: 'AL-1' } },
      { event_type: 'change_proposed', detail: { amount_minor: 550000, currency: 'NGN' } },
      { event_type: 'change_approved', verification_method: 'whatsapp_code', detail: { amount_minor: 550000, currency: 'NGN' } }
    ]);
    const result = verifyProofChain(records);
    expect(result.ok).toBe(true);
    expect(result.checked).toBe(5);
    expect(result.verified).toBe(true);
    expect(result.changeCount).toBe(1);
    expect(result.strength).toBe('Strong');
    expect(result.lastHash).toBe(records[records.length - 1].hash);
  });

  it('reports Partial when no approval used a code', () => {
    const records = buildChain([
      { event_type: 'created' },
      { event_type: 'approved' }
    ]);
    const result = verifyProofChain(records);
    expect(result.ok).toBe(true);
    expect(result.verified).toBe(false);
    expect(result.strength).toBe('Partial');
  });

  it('fails when a record was changed after approval', () => {
    const records = buildChain([
      { event_type: 'created', detail: { amount_minor: 450000 } },
      { event_type: 'approved', verification_method: 'whatsapp_code', detail: { amount_minor: 450000 } }
    ]);
    const tampered = records.map((r) => ({ ...r }));
    tampered[0] = { ...tampered[0], detail: { amount_minor: 350000 } };
    const result = verifyProofChain(tampered);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe(0);
    expect(result.reason).toBe('hash_mismatch');
    expect(compromisedChain(tampered).strength).toBe('Compromised');
  });

  it('fails when a record is re-linked to a different previous hash', () => {
    const records = buildChain([
      { event_type: 'created' },
      { event_type: 'approved', verification_method: 'whatsapp_code' },
      { event_type: 'deposit_paid' }
    ]);
    const tampered = records.map((r) => ({ ...r }));
    tampered[2] = { ...tampered[2], prev_hash: '0000000000000000000000000000000000000000000000000000000000000000' };
    const result = verifyProofChain(tampered);
    expect(result.ok).toBe(false);
    expect(result.brokenAt).toBe(2);
    expect(result.reason).toBe('prev_hash_mismatch');
  });

  it('reports no records instead of passing an empty chain', () => {
    const result = verifyProofChain([]);
    expect(result.ok).toBe(false);
    expect(result.checked).toBe(0);
    expect(result.reason).toBe('no_records');
    expect(result.strength).toBe('None');
  });
});

describe('OTP codes', () => {
  it('generates a 6-digit code', () => {
    for (let i = 0; i < 10; i++) {
      const code = generateOtpCode();
      expect(code).toMatch(/^\d{6}$/);
    }
  });

  it('hashes the code bound to the agreement and purpose', () => {
    const hash = hashOtpCode(AGREEMENT, 'agreement_approval', '482913');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashOtpCode(AGREEMENT, 'agreement_approval', '482913')).toBe(hash);
    expect(hashOtpCode(AGREEMENT, 'agreement_approval', '482914')).not.toBe(hash);
    expect(hashOtpCode('00000000-0000-0000-0000-000000000002', 'agreement_approval', '482913')).not.toBe(hash);
    expect(hashOtpCode(AGREEMENT, 'change_approval', '482913')).not.toBe(hash);
    expect(otpCodeEquals(hash, AGREEMENT, 'agreement_approval', '482913')).toBe(true);
    expect(otpCodeEquals(hash, AGREEMENT, 'agreement_approval', '482914')).toBe(false);
  });

  it('reports the code status: active, expired, used, locked', () => {
    const now = new Date('2026-12-17T10:00:00.000Z');
    expect(otpStatus(makeOtpRow(), now)).toBe('active');
    expect(otpStatus(makeOtpRow({ expires_at: new Date(now.getTime() - 1000).toISOString() }), now)).toBe('expired');
    expect(otpStatus(makeOtpRow({ consumed_at: now.toISOString() }), now)).toBe('used');
    expect(otpStatus(makeOtpRow({ attempts: 5 }), now)).toBe('locked');
  });

  it('enforces the 30-second resend cooldown', () => {
    const now = new Date('2026-12-17T10:00:00.000Z');
    expect(otpCanResend(makeOtpRow(), now)).toBe(false);
    expect(otpCanResend(makeOtpRow({ last_sent_at: new Date(now.getTime() - 29 * 1000).toISOString() }), now)).toBe(false);
    expect(otpCanResend(makeOtpRow({ last_sent_at: new Date(now.getTime() - 30 * 1000).toISOString() }), now)).toBe(true);
  });

  it('accepts the right code and counts wrong tries down to zero', () => {
    const now = new Date('2026-12-17T10:00:00.000Z');
    expect(verifyOtpAttempt(makeOtpRow(), AGREEMENT, '482913', now)).toEqual({ ok: true });
    expect(verifyOtpAttempt(makeOtpRow(), AGREEMENT, '000000', now)).toEqual({ ok: false, error: 'wrong_code', attemptsLeft: 4 });
    expect(verifyOtpAttempt(makeOtpRow({ attempts: 4 }), AGREEMENT, '000000', now)).toEqual({ ok: false, error: 'wrong_code', attemptsLeft: 0 });
    expect(verifyOtpAttempt(makeOtpRow({ attempts: 5 }), AGREEMENT, '482913', now)).toEqual({ ok: false, error: 'locked', attemptsLeft: 0 });
    expect(verifyOtpAttempt(makeOtpRow({ expires_at: new Date(now.getTime() - 1000).toISOString() }), AGREEMENT, '482913', now)).toEqual({
      ok: false,
      error: 'expired',
      attemptsLeft: 0
    });
    expect(verifyOtpAttempt(makeOtpRow({ consumed_at: now.toISOString() }), AGREEMENT, '482913', now)).toEqual({
      ok: false,
      error: 'used',
      attemptsLeft: 0
    });
  });
});

describe('proof ticket', () => {
  const SECRET = 'test-secret-that-is-long-enough-1234';

  it('round-trips a verification ticket and rejects tampering and expiry', () => {
    const ticket = {
      a: AGREEMENT,
      p: 'agreement_approval' as const,
      c: null,
      w: '2348029864569',
      m: 'whatsapp_code' as const,
      exp: Date.now() + 15 * 60 * 1000
    };
    const encoded = mintProofTicket(ticket, SECRET);
    expect(readProofTicket(encoded, SECRET)).toEqual(ticket);
    expect(readProofTicket(`${encoded}x`, SECRET)).toBeNull();
    expect(readProofTicket(encoded, 'a-different-secret-that-is-long-enough')).toBeNull();
    const expired = mintProofTicket({ ...ticket, exp: Date.now() - 1000 }, SECRET);
    expect(readProofTicket(expired, SECRET)).toBeNull();
  });
});

describe('maskPhone', () => {
  it('shows only the country part and the last four digits', () => {
    expect(maskPhone('2348029864569')).toBe('+234 ••• ••• 4569');
    expect(maskPhone(null)).toBe('—');
    expect(maskPhone('')).toBe('—');
  });
});

describe('proof PDF', () => {
  const asText = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('');

  it('builds a PDF with the timeline, fingerprint and the honest note', () => {
    const records = buildChain([
      { event_type: 'created', detail: { amount_minor: 450000, currency: 'NGN' } },
      { event_type: 'approved', verification_method: 'whatsapp_code', detail: { amount_minor: 450000, currency: 'NGN' } },
      { event_type: 'deposit_paid', detail: { amount_minor: 225000, currency: 'NGN', reference: 'AL-1' } }
    ]);
    const input: ProofPdfInput = {
      projectName: 'Premium website',
      clientName: 'Adaeze Stores',
      status: 'approved',
      currency: 'NGN',
      totalMinor: 450000,
      version: 1,
      createdAt: '2026-12-12T09:14:00.000Z',
      records,
      chain: verifyProofChain(records),
      history: [],
      timezone: 'UTC'
    };
    const text = asText(buildProofPdf(input));
    expect(text).toContain('Premium website');
    expect(text).toContain('Intact');
    expect(text).toContain('Verified by WhatsApp code');
    expect(text).toContain('Deposit paid');
    expect(text).toContain(records[records.length - 1].hash);
    expect(text).toContain('not a legal signature');
  });

  it('builds a PDF from history when there are no locked records', () => {
    const input: ProofPdfInput = {
      projectName: 'Old project',
      clientName: 'Ada',
      status: 'approved',
      currency: 'NGN',
      totalMinor: 150000,
      version: 1,
      createdAt: '2026-11-01T10:00:00.000Z',
      records: [],
      chain: verifyProofChain([]),
      history: [{ label: 'Version 1 approved by Ada', detail: 'Typed name on a secure link', at: '2026-11-02T10:00:00.000Z' }],
      timezone: 'UTC'
    };
    const text = asText(buildProofPdf(input));
    expect(text).toContain('No locked records yet');
    expect(text).toContain('Version 1 approved by Ada');
  });

  it('names the file after the project and version', () => {
    expect(proofPdfFileName('Premium website', 2)).toBe('proof-premium-website-v2.pdf');
    expect(proofHashShort('abcdef0123456789')).toBe('abcdef01…6789');
  });
});
