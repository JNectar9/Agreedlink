// Verified proof — server functions: appending to the ledger, loading it,
// sending and consuming WhatsApp verification codes, and assembling the PDF
// data. Pure hashing/chain/OTP maths live in lib/proof-core.ts (unit-tested);
// this file is server-only because it reads the database and sends WhatsApp
// messages.
import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { isValidWhatsAppNumber, toWhatsAppDigits } from '@/lib/site';
import { sendWhatsAppTemplate, whatsappConfigured } from '@/lib/whatsapp';
import { pdfMoney } from '@/lib/agreement-pdf';
import type { ProofPdfInput } from '@/lib/proof-pdf';
import {
  compromisedChain,
  computeProofHash,
  generateOtpCode,
  hashOtpCode,
  otpCanResend,
  otpStatus,
  verifyOtpAttempt,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_REQUESTS_PER_HOUR,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_MINUTES,
  WHATSAPP_VERIFICATION_TEMPLATE,
  type OtpRow,
  type ProofEventType,
  type ProofPurpose,
  type ProofRecord,
  type VerificationMethod
} from '@/lib/proof-core';

// Re-export the pure helpers so callers import everything from '@/lib/proof'.
export * from '@/lib/proof-core';

/** The user agent at decision time, trimmed. It is a device hint, not an identity. */
export function proofDevice(): string | null {
  try {
    return headers().get('user-agent')?.slice(0, 200) ?? null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- server: ledger
type AdminDb = ReturnType<typeof createAdminClient>;

export async function loadProofRecords(agreementId: string, db: AdminDb = createAdminClient()): Promise<ProofRecord[]> {
  const { data, error } = await db
    .from('proof_records')
    .select('*')
    .eq('agreement_id', agreementId)
    .order('id', { ascending: true });
  if (error) {
    console.error('[proof] could not load proof records', error.message);
    return [];
  }
  return (data ?? []) as ProofRecord[];
}

export type AppendProofInput = {
  agreementId: string;
  eventType: ProofEventType;
  versionNumber?: number | null;
  actorType: 'creator' | 'customer' | 'system';
  actorName?: string | null;
  verificationMethod?: VerificationMethod;
  verifiedPhone?: string | null;
  device?: string | null;
  detail?: Record<string, unknown>;
  dedupeKey?: string | null;
};

/**
 * Append one record to the chain. Returns the inserted row, or null when the
 * write failed (the caller logs it; the main action must not fail because the
 * proof append did). With a dedupeKey, a record that already exists for the
 * same agreement, event and key is returned instead of written twice.
 */
export async function appendProofRecord(input: AppendProofInput, db: AdminDb = createAdminClient()): Promise<ProofRecord | null> {
  const now = new Date().toISOString();
  try {
    if (input.dedupeKey) {
      const { data: existing } = await db
        .from('proof_records')
        .select('*')
        .eq('agreement_id', input.agreementId)
        .eq('event_type', input.eventType)
        .eq('dedupe_key', input.dedupeKey)
        .maybeSingle();
      if (existing) return existing as ProofRecord;
    }
    const { data: latest } = await db
      .from('proof_records')
      .select('hash')
      .eq('agreement_id', input.agreementId)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    const prevHash = (latest as { hash?: string } | null)?.hash ?? '';
    const record = {
      agreement_id: input.agreementId,
      event_type: input.eventType,
      version_number: input.versionNumber ?? null,
      actor_type: input.actorType,
      actor_name: input.actorName ?? null,
      verification_method: input.verificationMethod ?? 'none',
      verified_phone: input.verifiedPhone ?? null,
      device: input.device ?? null,
      detail: input.detail ?? {},
      created_at: now,
      prev_hash: prevHash
    };
    const hash = computeProofHash(record);
    const { data, error } = await db
      .from('proof_records')
      .insert({ ...record, dedupe_key: input.dedupeKey ?? null, hash })
      .select('*')
      .single();
    if (error) {
      console.error('[proof] could not append proof record', error.message);
      return null;
    }
    return data as ProofRecord;
  } catch (err) {
    console.error('[proof] could not append proof record', err instanceof Error ? err.message : 'unknown error');
    return null;
  }
}

/** Append only when no record with this dedupe key exists yet. Used by the webhook and refund paths. */
export async function appendProofRecordOnce(input: AppendProofInput & { dedupeKey: string }, db?: AdminDb): Promise<ProofRecord | null> {
  return appendProofRecord(input, db);
}

// ---------------------------------------------------------------- server: WhatsApp codes
export async function whatsappProofReady(db: AdminDb = createAdminClient()): Promise<boolean> {
  try {
    const { data } = await db.from('subscription_config').select('whatsapp_enabled, whatsapp_phone_number_id').maybeSingle();
    return whatsappConfigured(data as { whatsapp_enabled?: boolean | null; whatsapp_phone_number_id?: string | null } | null);
  } catch {
    return false;
  }
}

export type RequestOtpResult =
  | { ok: true; cooldownSeconds: number }
  | { ok: false; error: 'whatsapp_not_configured' | 'invalid_phone' | 'too_soon' | 'too_many' | 'send_failed'; cooldownSeconds?: number; message?: string };

/**
 * Send a fresh 6-digit code to the customer's WhatsApp number. Sends directly,
 * not through the outbox queue, because the customer is waiting on the page.
 * Never invents a code and never pretends one was sent: when WhatsApp is not
 * set up, or the send fails, the caller is told plainly.
 */
export async function requestProofOtp(input: {
  agreementId: string;
  changeRequestId?: string | null;
  settlementId?: string | null;
  purpose: ProofPurpose;
  phone: string;
  db?: AdminDb;
}): Promise<RequestOtpResult> {
  const db = input.db ?? createAdminClient();
  const phone = toWhatsAppDigits(input.phone);
  if (!isValidWhatsAppNumber(phone)) return { ok: false, error: 'invalid_phone' };

  if (!(await whatsappProofReady(db))) return { ok: false, error: 'whatsapp_not_configured' };

  const now = new Date();
  const { data: latest } = await db
    .from('proof_otp_codes')
    .select('*')
    .eq('agreement_id', input.agreementId)
    .eq('purpose', input.purpose)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const latestRow = (latest ?? null) as OtpRow | null;
  if (latestRow && otpStatus(latestRow, now) === 'active' && !otpCanResend(latestRow, now)) {
    const wait = OTP_RESEND_COOLDOWN_SECONDS - Math.floor((now.getTime() - new Date(latestRow.last_sent_at).getTime()) / 1000);
    return { ok: false, error: 'too_soon', cooldownSeconds: Math.max(1, wait) };
  }
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const { count } = await db
    .from('proof_otp_codes')
    .select('id', { count: 'exact', head: true })
    .eq('agreement_id', input.agreementId)
    .eq('purpose', input.purpose)
    .gte('created_at', hourAgo);
  if ((count ?? 0) >= OTP_MAX_REQUESTS_PER_HOUR) return { ok: false, error: 'too_many' };

  const code = generateOtpCode();
  const { data: inserted, error: insertError } = await db
    .from('proof_otp_codes')
    .insert({
      agreement_id: input.agreementId,
      change_request_id: input.changeRequestId ?? null,
      settlement_id: input.settlementId ?? null,
      purpose: input.purpose,
      phone,
      code_hash: hashOtpCode(input.agreementId, input.purpose, code),
      attempts: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      expires_at: new Date(now.getTime() + OTP_TTL_MINUTES * 60 * 1000).toISOString(),
      last_sent_at: now.toISOString()
    })
    .select('id')
    .single();
  if (insertError || !inserted) {
    console.error('[proof] could not store verification code', insertError?.message ?? 'no row');
    return { ok: false, error: 'send_failed' };
  }

  const sent = await sendWhatsAppTemplate(phone, WHATSAPP_VERIFICATION_TEMPLATE, code);
  if (!sent.ok) {
    // The code was never delivered: remove the row so a retry starts clean.
    await db.from('proof_otp_codes').delete().eq('id', (inserted as { id: string }).id);
    console.error('[proof] WhatsApp code could not be sent', sent.error ?? 'unknown error');
    return { ok: false, error: 'send_failed', message: sent.error ?? undefined };
  }
  return { ok: true, cooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS };
}

export type ConsumeOtpResult =
  | { ok: true; phone: string }
  | { ok: false; error: 'no_code' | 'wrong_code' | 'expired' | 'used' | 'locked'; attemptsLeft: number };

/** Check one code entry against the latest code for this approval. */
export async function consumeProofOtp(input: {
  agreementId: string;
  changeRequestId?: string | null;
  settlementId?: string | null;
  purpose: ProofPurpose;
  code: string;
  db?: AdminDb;
}): Promise<ConsumeOtpResult> {
  const db = input.db ?? createAdminClient();
  const code = String(input.code ?? '').replace(/\D/g, '').slice(0, 6);
  const { data: latest } = await db
    .from('proof_otp_codes')
    .select('*')
    .eq('agreement_id', input.agreementId)
    .eq('purpose', input.purpose)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const row = (latest ?? null) as OtpRow | null;
  if (!row) return { ok: false, error: 'no_code', attemptsLeft: 0 };
  // A code belongs to one change: a code sent for a different change does not count here.
  if (input.purpose === 'change_approval' && input.changeRequestId && row.change_request_id && row.change_request_id !== input.changeRequestId) {
    return { ok: false, error: 'no_code', attemptsLeft: 0 };
  }
  // A code belongs to one settlement proposal: a code sent for a different proposal does not count here.
  if (input.purpose === 'settlement_approval' && input.settlementId && row.settlement_id && row.settlement_id !== input.settlementId) {
    return { ok: false, error: 'no_code', attemptsLeft: 0 };
  }
  const now = new Date();
  const attempt = verifyOtpAttempt(row, input.agreementId, code, now);
  if (!attempt.ok) {
    if (attempt.error === 'wrong_code') {
      await db.from('proof_otp_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id);
    }
    return { ok: false, error: attempt.error, attemptsLeft: attempt.attemptsLeft };
  }
  await db.from('proof_otp_codes').update({ consumed_at: now.toISOString() }).eq('id', row.id);
  return { ok: true, phone: row.phone };
}

// ---------------------------------------------------------------- server: PDF data
type AgreementRow = {
  project_name: string;
  client_name: string | null;
  status: string;
  currency: string;
  current_amount_minor: number;
  current_version: number;
  created_at: string;
};

/**
 * Assemble everything the proof PDF needs for one agreement. When the
 * agreement was created before verified proof, the timeline falls back to the
 * agreement history (versions, approvals, deposit) and says so in the PDF.
 */
export async function loadProofPdfInput(
  agreementId: string,
  db: AdminDb = createAdminClient()
): Promise<ProofPdfInput | null> {
  const { data: agreement } = await db
    .from('agreements')
    .select('project_name, client_name, status, currency, current_amount_minor, current_version, created_at')
    .eq('id', agreementId)
    .maybeSingle();
  if (!agreement) return null;
  const a = agreement as AgreementRow;
  const records = await loadProofRecords(agreementId, db);
  const chain = compromisedChain(records);

  const history: ProofPdfInput['history'] = [];
  const { data: versions } = await db
    .from('agreement_versions')
    .select('version_number, created_at, terms')
    .eq('agreement_id', agreementId)
    .order('version_number', { ascending: true });
  for (const v of (versions ?? []) as { version_number: number; created_at: string; terms: { amount_minor?: number } }[]) {
    history.push({
      label: `Version ${v.version_number} terms set`,
      detail: pdfMoney(Number(v.terms?.amount_minor ?? a.current_amount_minor), a.currency),
      at: v.created_at
    });
  }
  const { data: approvals } = await db
    .from('version_approvals')
    .select('version_number, approved_at, approved_by_name, auth_method')
    .eq('agreement_id', agreementId)
    .order('approved_at', { ascending: true });
  for (const ap of (approvals ?? []) as { version_number: number; approved_at: string; approved_by_name: string; auth_method?: string | null }[]) {
    history.push({
      label: `Version ${ap.version_number} approved by ${ap.approved_by_name}`,
      detail:
        ap.auth_method === 'whatsapp_code'
          ? 'Verified by WhatsApp code'
          : ap.auth_method === 'account'
            ? 'Signed-in account'
            : 'Typed name on a secure link',
      at: ap.approved_at
    });
  }
  const { data: deposit } = await db
    .from('agreement_deposits')
    .select('amount_minor, currency, paid_at')
    .eq('agreement_id', agreementId)
    .maybeSingle();
  if (deposit) {
    const d = deposit as { amount_minor: number; currency: string; paid_at: string };
    history.push({
      label: 'Deposit paid',
      detail: pdfMoney(d.amount_minor, d.currency),
      at: d.paid_at
    });
  }
  const { data: balance } = await db
    .from('agreement_balance_payments')
    .select('amount_minor, currency, paid_at')
    .eq('agreement_id', agreementId)
    .maybeSingle();
  if (balance) {
    const b = balance as { amount_minor: number; currency: string; paid_at: string };
    history.push({
      label: 'Balance paid',
      detail: pdfMoney(b.amount_minor, b.currency),
      at: b.paid_at
    });
  }
  history.sort((x, y) => String(x.at ?? '').localeCompare(String(y.at ?? '')));

  return {
    projectName: a.project_name,
    clientName: a.client_name,
    status: a.status,
    currency: a.currency,
    totalMinor: a.current_amount_minor,
    version: a.current_version,
    createdAt: a.created_at,
    records,
    chain,
    history
  };
}
