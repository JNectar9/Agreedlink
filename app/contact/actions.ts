'use server';
import { redirect } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { isServerConfigured } from '@/lib/env';
import { checkSpamSignals, parseContactForm } from '@/lib/contact';

function back(kind: 'error' | 'sent', value: string): never {
  redirect(`/contact?${kind}=${encodeURIComponent(value)}`);
}

export async function sendContactAction(formData: FormData) {
  const input = Object.fromEntries(formData);
  if (!checkSpamSignals(input, Date.now()).ok) back('error', 'Please wait a few seconds after opening the page, then send again.');
  const parsed = parseContactForm(input);
  if (!parsed.ok) back('error', parsed.error);
  if (!isServerConfigured()) back('error', 'Messages cannot be saved right now. Please message us on WhatsApp instead.');

  // The signed-in user is attached when there is one; anonymous visitors can
  // still submit — the ticket is theirs by reference number, and nobody can
  // read another customer's tickets (RLS + admin-only inbox).
  let userId: string | null = null;
  try {
    const {
      data: { user }
    } = await createClient().auth.getUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('submit_support_ticket', {
    p_name: parsed.data.name,
    p_email: parsed.data.email,
    p_phone: parsed.data.phone,
    p_category: parsed.data.category,
    p_subject: parsed.data.subject,
    p_description: parsed.data.message,
    p_source: 'contact_form',
    p_agreement_reference: null,
    p_chat_summary: null,
    p_user_id: userId
  });
  if (error || !data?.ok) {
    const limited = data?.error === 'rate_limited' || data?.error === 'busy';
    back('error', limited ? 'Too many messages were sent recently. Please try again later or use WhatsApp.' : 'Your message could not be saved. Please try again or use WhatsApp.');
  }
  back('sent', String(data.reference));
}
