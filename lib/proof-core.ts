// Verified proof — pure functions only: hashing, chain verification, OTP maths,
// proof tickets, phone masking. No database, no environment, no server-only
// imports, so this file is unit-tested directly.
//
// The proof is a record of approval, not a legal signature and not an
// identity-document check. A WhatsApp code proves the person approving had
// that WhatsApp number at that time — nothing more.
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { decryptToken, encryptToken } from '@/lib/tokens';

// ---------------------------------------------------------------- rules
export const OTP_TTL_MINUTES = 10;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const OTP_MAX_REQUESTS_PER_HOUR = 5;
export const PROOF_TICKET_TTL_MINUTES = 15;
export const WHATSAPP_VERIFICATION_TEMPLATE = 'agreedlink_verification_code';

export type ProofEventType =
  | 'created'
  | 'approved'
  | 'change_proposed'
  | 'change_approved'
  | 'change_rejected'
  | 'declined'
  | 'deposit_paid'
  | 'deposit_refunded'
  | 'completed'
  | 'cancelled'
  | 'balance_paid'
  | 'settlement_proposed'
  | 'settlement_agreed'
  | 'settlement_rejected'
  | 'cancellation_requested'
  | 'dispute_raised'
  | 'dispute_resolved';

export type VerificationMethod = 'none' | 'whatsapp_code' | 'account';
export type ProofPurpose = 'agreement_approval' | 'change_approval' | 'settlement_approval';

export type ProofRecord = {
  id: number;
  agreement_id: string;
  event_type: ProofEventType;
  version_number: number | null;
  actor_type: 'creator' | 'customer' | 'system';
  actor_name: string | null;
  verification_method: VerificationMethod;
  verified_phone: string | null;
  device: string | null;
  detail: Record<string, unknown>;
  dedupe_key: string | null;
  prev_hash: string;
  hash: string;
  created_at: string;
};

export type ProofChainResult = {
  ok: boolean;
  checked: number;
  brokenAt: number | null;
  reason: string | null;
  lastHash: string | null;
  /** Any approval in the chain was proven with a WhatsApp code. */
  verified: boolean;
  /** Number of approved changes in the chain. */
  changeCount: number;
  strength: 'Strong' | 'Partial' | 'Compromised' | 'None';
};

export const PROOF_EVENT_LABELS: Record<ProofEventType, string> = {
  created: 'Agreement created',
  approved: 'Agreement approved',
  change_proposed: 'Change proposed',
  change_approved: 'Change approved',
  change_rejected: 'Change rejected',
  declined: 'Agreement declined',
  deposit_paid: 'Deposit paid',
  deposit_refunded: 'Deposit refunded',
  completed: 'Work completed',
  cancelled: 'Agreement cancelled',
  balance_paid: 'Balance paid',
  settlement_proposed: 'Settlement proposed',
  settlement_agreed: 'Settlement agreed',
  settlement_rejected: 'Settlement rejected',
  cancellation_requested: 'Cancellation requested',
  dispute_raised: 'Dispute raised',
  dispute_resolved: 'Dispute resolved'
};

export function proofEventLabel(eventType: ProofEventType): string {
  return PROOF_EVENT_LABELS[eventType] ?? eventType;
}

/** Show only the country part and the last four digits: +234 ••• ••• 4569. */
export function maskPhone(digits: string | null | undefined): string {
  const d = String(digits ?? '').replace(/\D/g, '');
  if (d.length <= 4) return d ? `+${d}` : '—';
  return `+${d.slice(0, 3)} ••• ••• ${d.slice(-4)}`;
}

// ---------------------------------------------------------------- hashing
/** JSON with keys sorted at every level, so the same record always hashes the same way. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

type CanonicalRecord = {
  agreement_id: string;
  event_type: ProofEventType;
  version_number: number | null;
  actor_type: string;
  actor_name: string | null;
  verification_method: VerificationMethod;
  verified_phone: string | null;
  device: string | null;
  detail: Record<string, unknown>;
  created_at: string;
  prev_hash: string;
};

export function proofCanonical(record: CanonicalRecord): string {
  return stableStringify(record);
}

/**
 * A timestamp means the same instant in many spellings: JS writes
 * "2026-12-17T10:00:00.000Z" and Postgres returns the same instant as
 * "2026-12-17T10:00:00.000+00:00". Hashing the raw string would make a
 * record fail its own check after a database round-trip, even though
 * nothing was changed. Normalise first, so the hash only changes when
 * the record itself changes.
 */
function normalizeTimestamp(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString();
}

export function computeProofHash(record: CanonicalRecord): string {
  return createHash('sha256').update(proofCanonical({ ...record, created_at: normalizeTimestamp(record.created_at) })).digest('hex');
}

/**
 * Recompute the whole chain. Records must be in id order (oldest first).
 * A record fails when its stored hash does not match a recomputation from its
 * own fields, or when its prev_hash does not match the previous record's hash.
 * The first record has prev_hash ''.
 */
export function verifyProofChain(records: ProofRecord[]): ProofChainResult {
  const base: ProofChainResult = {
    ok: false,
    checked: records.length,
    brokenAt: null,
    reason: null,
    lastHash: null,
    verified: false,
    changeCount: 0,
    strength: 'None'
  };
  if (records.length === 0) return { ...base, reason: 'no_records' };
  let prev = '';
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.prev_hash !== prev) {
      return { ...base, brokenAt: i, reason: 'prev_hash_mismatch', lastHash: prev || null };
    }
    const recomputed = computeProofHash({
      agreement_id: r.agreement_id,
      event_type: r.event_type,
      version_number: r.version_number,
      actor_type: r.actor_type,
      actor_name: r.actor_name,
      verification_method: r.verification_method,
      verified_phone: r.verified_phone,
      device: r.device,
      detail: r.detail,
      created_at: r.created_at,
      prev_hash: r.prev_hash
    });
    if (recomputed !== r.hash) {
      return { ...base, brokenAt: i, reason: 'hash_mismatch', lastHash: prev || null };
    }
    prev = r.hash;
  }
  const verified = records.some(
    (r) => (r.event_type === 'approved' || r.event_type === 'change_approved') && r.verification_method === 'whatsapp_code'
  );
  const changeCount = records.filter((r) => r.event_type === 'change_approved').length;
  return {
    ok: true,
    checked: records.length,
    brokenAt: null,
    reason: null,
    lastHash: prev,
    verified,
    changeCount,
    strength: verified ? 'Strong' : 'Partial'
  };
}

export function compromisedChain(records: ProofRecord[]): ProofChainResult {
  const result = verifyProofChain(records);
  return result.ok ? result : { ...result, strength: 'Compromised' };
}

// ---------------------------------------------------------------- OTP: pure parts
export function generateOtpCode(): string {
  return String(randomInt(100000, 1000000));
}

/** The code hash is bound to the agreement and purpose, so a code from one approval cannot be reused on another. */
export function hashOtpCode(agreementId: string, purpose: ProofPurpose, code: string): string {
  return createHash('sha256').update(`${agreementId}:${purpose}:${code}`).digest('hex');
}

export function otpCodeEquals(storedHash: string, agreementId: string, purpose: ProofPurpose, code: string): boolean {
  const candidate = Buffer.from(hashOtpCode(agreementId, purpose, code), 'hex');
  const stored = Buffer.from(storedHash, 'hex');
  if (candidate.length !== stored.length) return false;
  return timingSafeEqual(candidate, stored);
}

export type OtpRow = {
  id: string;
  agreement_id: string;
  change_request_id: string | null;
  settlement_id?: string | null;
  purpose: ProofPurpose;
  phone: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
  last_sent_at: string;
  created_at: string;
};

export type OtpStatus = 'active' | 'expired' | 'used' | 'locked';

export function otpStatus(row: OtpRow, now = new Date()): OtpStatus {
  if (row.consumed_at) return 'used';
  if (row.attempts >= row.max_attempts) return 'locked';
  if (new Date(row.expires_at).getTime() <= now.getTime()) return 'expired';
  return 'active';
}

export function otpCanResend(row: OtpRow, now = new Date()): boolean {
  return now.getTime() - new Date(row.last_sent_at).getTime() >= OTP_RESEND_COOLDOWN_SECONDS * 1000;
}

export type OtpAttemptResult =
  | { ok: true }
  | { ok: false; error: 'wrong_code' | 'expired' | 'used' | 'locked'; attemptsLeft: number };

/** Decide what one code entry means. The caller applies the database update. */
export function verifyOtpAttempt(row: OtpRow, agreementId: string, code: string, now = new Date()): OtpAttemptResult {
  const status = otpStatus(row, now);
  if (status === 'used') return { ok: false, error: 'used', attemptsLeft: 0 };
  if (status === 'locked') return { ok: false, error: 'locked', attemptsLeft: 0 };
  if (status === 'expired') return { ok: false, error: 'expired', attemptsLeft: 0 };
  if (otpCodeEquals(row.code_hash, agreementId, row.purpose, code)) return { ok: true };
  return { ok: false, error: 'wrong_code', attemptsLeft: Math.max(0, row.max_attempts - row.attempts - 1) };
}

// ---------------------------------------------------------------- proof ticket
/**
 * A short-lived, encrypted ticket that says "this WhatsApp number was verified
 * for this approval". The decision form carries it; the decide action checks
 * it before approving. Nothing about the code itself is in the ticket.
 */
export type ProofTicket = {
  a: string; // agreement id
  p: ProofPurpose;
  c: string | null; // change request id, for change approvals, or settlement id, for settlement approvals
  w: string; // verified WhatsApp digits ('' when not verified)
  m: VerificationMethod; // 'whatsapp_code' or 'none'
  exp: number; // epoch ms
};

export function mintProofTicket(ticket: ProofTicket, secret?: string): string {
  return encryptToken(JSON.stringify(ticket), secret);
}

export function readProofTicket(token: string, secret?: string, now = Date.now()): ProofTicket | null {
  try {
    const parsed = JSON.parse(decryptToken(token, secret)) as Partial<ProofTicket>;
    if (
      typeof parsed.a !== 'string' ||
      (parsed.p !== 'agreement_approval' && parsed.p !== 'change_approval' && parsed.p !== 'settlement_approval') ||
      typeof parsed.m !== 'string' ||
      (parsed.m !== 'whatsapp_code' && parsed.m !== 'none') ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp <= now) return null;
    return {
      a: parsed.a,
      p: parsed.p,
      c: typeof parsed.c === 'string' ? parsed.c : null,
      w: typeof parsed.w === 'string' ? parsed.w : '',
      m: parsed.m,
      exp: parsed.exp
    };
  } catch {
    return null;
  }
}
