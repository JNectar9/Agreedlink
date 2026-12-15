import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isWhatsAppTemplate,
  sendWhatsAppTemplate,
  whatsappConfigured,
  whatsappPhoneNumberId,
  type WhatsAppTemplate
} from '@/lib/whatsapp';

/**
 * Sends queued WhatsApp messages from public.whatsapp_outbox (migration 20261116).
 * Server-side only, run from the /api/cron/whatsapp endpoint.
 *
 * In-app notifications are NEVER deleted or altered here. A WhatsApp failure only
 * marks its own outbox row 'failed' — the in-app notification stays untouched.
 */

export type WhatsAppOutboxResult = { processed: number; sent: number; failed: number; skipped: number };

type OutboxRow = { id: string; phone: string; template: string; body: string | null; attempts: number | null };

async function markRow(id: string, patch: Record<string, unknown>) {
  const db = createAdminClient();
  await db.from('whatsapp_outbox').update(patch).eq('id', id);
}

/**
 * Claims up to `limit` pending rows and sends them, one at a time.
 * The claim is atomic per row: the UPDATE only matches a row still 'pending', so
 * two runs can never both send the same row. `attempts` is raised on claim.
 *
 * - WhatsApp not connected: rows stay 'pending' and the run stops (skipped).
 * - Send succeeds: row is 'sent' with sent_at.
 * - Definite failure (bad number, unknown template, Meta rejects it): 'failed'
 *   with last_error.
 * - Network timeout: the row is left 'processing' and is NOT marked failed — it
 *   is re-picked by the next run once it has been 'processing' for more than
 *   10 minutes (whatsapp_outbox.updated_at, migration 20261116). A send takes
 *   seconds, so a row stuck in 'processing' that long means no run is handling it.
 */
export async function processWhatsAppOutbox(limit = 20): Promise<WhatsAppOutboxResult> {
  const result: WhatsAppOutboxResult = { processed: 0, sent: 0, failed: 0, skipped: 0 };
  const db = createAdminClient();

  const staleBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: pending, error: listError } = await db
    .from('whatsapp_outbox')
    .select('id, phone, template, body, attempts')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(limit);
  if (listError) {
    console.error('[whatsapp-outbox] could not read the outbox', listError.message);
    return result;
  }
  const rows = [...((pending ?? []) as OutboxRow[])];
  if (rows.length < limit) {
    // Re-pick rows a timed-out run left 'processing' more than 10 minutes ago.
    const { data: stale } = await db
      .from('whatsapp_outbox')
      .select('id, phone, template, body, attempts')
      .eq('status', 'processing')
      .lt('updated_at', staleBefore)
      .order('updated_at', { ascending: true })
      .limit(limit - rows.length);
    rows.push(...((stale ?? []) as OutboxRow[]));
  }
  if (rows.length === 0) return result;

  // WhatsApp simply is not connected yet: leave every row pending and stop.
  const { data: config } = await db
    .from('subscription_config')
    .select('whatsapp_enabled, whatsapp_phone_number_id')
    .maybeSingle();
  if (!whatsappConfigured(config)) {
    result.skipped = rows.length;
    return result;
  }
  const phoneNumberId = whatsappPhoneNumberId(config) ?? undefined;

  for (const row of rows) {
    // Atomic claim: only a row still 'pending' — or stale 'processing' (>10 min,
    // so no live run is handling it) — is taken, and only by this run.
    const { data: claimed } = await db
      .from('whatsapp_outbox')
      .update({ status: 'processing', attempts: (row.attempts ?? 0) + 1 })
      .eq('id', row.id)
      .in('status', ['pending', 'processing'])
      .select('id')
      .maybeSingle();
    if (!claimed) {
      result.skipped += 1; // another run claimed it first
      continue;
    }
    result.processed += 1;

    if (!isWhatsAppTemplate(row.template)) {
      await markRow(row.id, { status: 'failed', last_error: `Unknown WhatsApp template: ${row.template}`.slice(0, 500) });
      result.failed += 1;
      continue;
    }

    const sent = await sendWhatsAppTemplate(row.phone, row.template as WhatsAppTemplate, row.body ?? '', phoneNumberId);
    if (sent.ok) {
      await markRow(row.id, { status: 'sent', sent_at: new Date().toISOString() });
      result.sent += 1;
    } else if (sent.timeout) {
      // Left 'processing' on purpose: never mark failed on a timeout. The next
      // run re-picks it once it has been 'processing' for over 10 minutes.
      result.skipped += 1;
    } else {
      await markRow(row.id, { status: 'failed', last_error: sent.error.slice(0, 500) });
      result.failed += 1;
    }
  }
  return result;
}
