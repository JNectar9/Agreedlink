import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isServerConfigured } from '@/lib/env';
import { isSupportCategory } from '@/lib/support';

// Human escalation from the chatbot: creates a support ticket (status
// escalated) and returns its reference number. The visitor's name, email,
// category, description, agreement reference and — only with consent — a
// chat summary are saved. Passwords and payment details are never accepted.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Send the ticket details.' }, { status: 400 });
  }
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const category = typeof body.category === 'string' ? body.category : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const agreementReference = typeof body.agreement_reference === 'string' ? body.agreement_reference.trim() : '';
  const chatSummary = typeof body.chat_summary === 'string' ? body.chat_summary.trim() : '';
  if (name.length < 2 || name.length > 120) return NextResponse.json({ error: 'Enter your name.' }, { status: 400 });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  if (!isSupportCategory(category)) return NextResponse.json({ error: 'Choose an inquiry category.' }, { status: 400 });
  if (message.length < 5 || message.length > 5000) {
    return NextResponse.json({ error: 'Describe the issue in at least 5 characters.' }, { status: 400 });
  }
  if (!isServerConfigured()) {
    return NextResponse.json({ error: 'Tickets cannot be saved right now. Please message us on WhatsApp: +234 802 986 4569.' }, { status: 503 });
  }
  const admin = createAdminClient();
  const { data, error } = await admin.rpc('submit_support_ticket', {
    p_name: name,
    p_email: email,
    p_phone: '',
    p_category: category,
    p_subject: message.slice(0, 70) || 'Support ticket from AI chat',
    p_description: message,
    p_source: 'escalation',
    p_agreement_reference: agreementReference || null,
    p_chat_summary: chatSummary || null,
    p_user_id: null
  });
  if (error || !data?.ok) {
    return NextResponse.json({ error: 'Your ticket could not be saved. Please message us on WhatsApp: +234 802 986 4569.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, reference: data.reference });
}
