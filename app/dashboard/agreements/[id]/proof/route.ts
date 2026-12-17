import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireSession } from '@/lib/data';
import { buildProofPdf, proofPdfFileName } from '@/lib/proof-pdf';
import { loadProofPdfInput } from '@/lib/proof';
import { isUuid } from '@/lib/subscriptions';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The owner's copy of the proof. No plan gate: the proof is on all plans,
// including trial. Row Level Security means the owner is the only person who
// can read the agreement, so a link to someone else's agreement simply
// returns "not found".
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!isUuid(params.id)) return new NextResponse('Not found', { status: 404 });
  const { supabase } = await requireSession();
  const { data: agreement } = await supabase
    .from('agreements')
    .select('id')
    .eq('id', params.id)
    .maybeSingle();
  if (!agreement) return new NextResponse('Not found', { status: 404 });
  const input = await loadProofPdfInput(params.id, createAdminClient());
  if (!input) return new NextResponse('Not found', { status: 404 });
  const bytes = buildProofPdf(input);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${proofPdfFileName(input.projectName, input.version)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
