import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { hashToken, TOKEN_PATTERN } from '@/lib/tokens';
import { buildProofPdf, proofPdfFileName } from '@/lib/proof-pdf';
import { loadProofPdfInput } from '@/lib/proof';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// The customer's own copy of the proof, from the same link they approved on.
// No sign-in, no plan gate: the proof is on all plans, including trial.
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  const { token } = params;
  if (!TOKEN_PATTERN.test(token)) notFound();
  const db = createAdminClient();
  const { data: link } = await db
    .from('share_links')
    .select('agreement_id')
    .eq('token_hash', hashToken(token))
    .maybeSingle();
  if (!link) notFound();
  const agreementId = String((link as { agreement_id: string }).agreement_id);
  const input = await loadProofPdfInput(agreementId, db);
  if (!input) notFound();
  const bytes = buildProofPdf(input);
  return new Response(new Uint8Array(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${proofPdfFileName(input.projectName, input.version)}"`,
      'Cache-Control': 'private, no-store'
    }
  });
}
