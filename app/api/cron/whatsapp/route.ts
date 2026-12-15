import { NextRequest, NextResponse } from 'next/server';
import { processWhatsAppOutbox } from '@/lib/whatsapp-outbox';
import { cronSecretConfigured, isValidCronRequest } from '@/lib/cron-auth';

// Sends queued WhatsApp messages from public.whatsapp_outbox.
// Called by a scheduled job (Vercel Cron or an external cron) with
// Authorization: Bearer <CRON_SECRET>. GET is for manual testing only.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(req: NextRequest) {
  if (!cronSecretConfigured()) {
    return NextResponse.json({ error: 'Cron secret is not set' }, { status: 503 });
  }
  if (!isValidCronRequest(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result = await processWhatsAppOutbox();
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: NextRequest) {
  return handle(req);
}

export async function GET(req: NextRequest) {
  return handle(req);
}
