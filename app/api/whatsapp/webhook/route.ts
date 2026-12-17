import { NextRequest, NextResponse } from 'next/server';
import { handleWhatsAppInboundMessage } from '@/lib/whatsapp-change-flow';
import { parseWhatsAppInbound, verifyWhatsAppSignature } from '@/lib/whatsapp-inbound';

// WhatsApp Business calls this URL server to server when a customer messages
// the business number or taps a button. It carries no login cookie, so it is
// deliberately outside /dashboard (the middleware only guards /dashboard,
// /portal and /affiliate). Its protection is the verify token (GET) and the
// X-Hub-Signature-256 HMAC (POST), both set in Vercel env vars.
//
// The route always answers 200 for a well-formed request, even when the
// message is ignored or a send fails — Meta retries anything else, and a
// retry must never approve twice (the inbound log dedupes on message id).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reply = (body: Record<string, unknown>, status = 200) => NextResponse.json(body, { status });

/** Meta's verification call: prove this URL belongs to the app. */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge');
  const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (mode === 'subscribe' && verifyToken && token === verifyToken && challenge) {
    return new NextResponse(challenge, { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return reply({ error: 'verification_failed' }, 403);
}

export async function POST(req: NextRequest) {
  const raw = Buffer.from(await req.arrayBuffer());
  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (appSecret) {
    const signature = req.headers.get('x-hub-signature-256');
    if (!verifyWhatsAppSignature(raw, signature, appSecret)) {
      console.error('[whatsapp-webhook] invalid signature');
      return reply({ error: 'invalid_signature' }, 403);
    }
  } else {
    console.warn('[whatsapp-webhook] WHATSAPP_APP_SECRET is not set — signature not checked');
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    console.error('[whatsapp-webhook] invalid JSON');
    return reply({ received: false, error: 'invalid_json' });
  }

  const message = parseWhatsAppInbound(payload);
  if (!message) return reply({ received: true, handled: false });
  try {
    const result = await handleWhatsAppInboundMessage(message);
    return reply({ received: true, ...result });
  } catch (err) {
    console.error('[whatsapp-webhook] handler failed', err instanceof Error ? err.message : 'unknown error');
    return reply({ received: true, handled: false, error: 'handler_failed' });
  }
}
