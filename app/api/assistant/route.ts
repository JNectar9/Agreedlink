import { NextResponse } from 'next/server';
import { ASSISTANT_FALLBACK, findKnowledgeAnswer, KNOWLEDGE } from '@/lib/support-knowledge';

// Server-side only. No AI key is ever sent to the browser.
// The assistant answers from the structured knowledge base FIRST. An AI
// provider is used only when Jacob configures one:
//   AGREEDLINK_AI_API_KEY, AGREEDLINK_AI_MODEL, AGREEDLINK_AI_BASE_URL
// (an OpenAI-compatible /chat/completions endpoint — set it only for the
// provider Jacob actually chooses; no provider endpoint is invented here).
// With no provider configured, the knowledge base + escalation is the whole
// answer — that is the intended fallback, not an error.

const SYSTEM_PROMPT = [
  'You are the AgreedLink Assistant, an AI support assistant. You are not a human.',
  'Use simple, professional language and short answers. Guide step by step.',
  'Never invent policies, pricing, payment confirmations, or legal claims.',
  'Never give legal advice and never guarantee that an agreement is legally enforceable.',
  'Honesty rule: approval + deposit in one link, the live revision counter, the WhatsApp-native change flow and verified proof are being built/tested, NOT live. A balance-payment checkout does not exist yet. Never say they are live.',
  'Prices are naira only: Trial ₦0 (3 agreements total, ever), Pro ₦14,000/month, Premium ₦36,000/month, ₦2,500 per agreement, Paystack card only.',
  'Contact is WhatsApp only: +234 802 986 4569. There is no published support email.',
  'If you cannot answer, say so plainly and offer human support on WhatsApp or a support ticket.'
].join('\n');

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

async function askProvider(message: string, history: { role: string; text: string }[]): Promise<string | null> {
  const key = process.env.AGREEDLINK_AI_API_KEY;
  const model = process.env.AGREEDLINK_AI_MODEL;
  const base = process.env.AGREEDLINK_AI_BASE_URL;
  if (!key || !model || !base) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    const res = await fetch(`${base.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: `${SYSTEM_PROMPT}\n\nOfficial knowledge base:\n${KNOWLEDGE.map((k) => `- ${k.id}: ${k.answer}`).join('\n')}` },
          ...history.slice(-8).map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', content: h.text })),
          { role: 'user', content: message }
        ],
        temperature: 0.2,
        max_tokens: 400
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === 'string' && text.trim() ? text.trim().slice(0, 2000) : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  if (rateLimited(ip)) {
    return NextResponse.json({ error: 'Too many messages. Please wait a minute and try again.' }, { status: 429 });
  }
  let body: { message?: unknown; history?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send a message.' }, { status: 400 });
  }
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 600) {
    return NextResponse.json({ error: 'Write a message of up to 600 characters.' }, { status: 400 });
  }
  const history = Array.isArray(body.history)
    ? body.history
        .filter((h): h is { role: string; text: string } => typeof h === 'object' && h !== null && typeof (h as { text?: unknown }).text === 'string')
        .slice(-8)
        .map((h) => ({ role: h.role === 'assistant' ? 'assistant' : 'user', text: String(h.text).slice(0, 600) }))
    : [];

  // Knowledge base first: official AgreedLink answers win over general model knowledge.
  const kb = findKnowledgeAnswer(message);
  if (kb) return NextResponse.json({ answer: kb, source: 'knowledge_base' });

  const providerAnswer = await askProvider(message, history);
  if (providerAnswer) return NextResponse.json({ answer: providerAnswer, source: 'ai_provider' });

  return NextResponse.json({ answer: ASSISTANT_FALLBACK, source: 'fallback' });
}
