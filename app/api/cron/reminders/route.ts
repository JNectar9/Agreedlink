import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { cronSecretConfigured, isValidCronRequest } from '@/lib/cron-auth';

// Creates deadline-reminder notifications (in-app + WhatsApp queue) by calling
// the run_deadline_reminders() database function (migration 20261116).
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
  const db = createAdminClient();
  const { data, error } = await db.rpc('run_deadline_reminders');
  if (error) {
    // Function missing: the migration has not been run yet. Nothing a retry can fix.
    if (error.code === '42883' || error.code === 'PGRST202') {
      return NextResponse.json({ error: 'run_deadline_reminders is not set up yet. Run migration 20261116 and try again.' }, { status: 503 });
    }
    console.error('[cron-reminders] run_deadline_reminders failed', error.message);
    return NextResponse.json({ error: 'reminders_failed' }, { status: 500 });
  }
  const remindersCreated = typeof data === 'number' ? data : 0;
  return NextResponse.json({ ok: true, remindersCreated });
}

export async function POST(req: NextRequest) {
  return handle(req);
}

export async function GET(req: NextRequest) {
  return handle(req);
}
