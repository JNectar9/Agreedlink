'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

function go(kind: 'error' | 'ok', message: string): never {
  redirect(`/dashboard/admin/support?${kind}=${encodeURIComponent(message)}`);
}

async function adminSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) redirect('/dashboard');
  return { admin: createAdminClient() };
}

export async function updateSupportTicketAction(formData: FormData) {
  const { admin } = await adminSession();
  const ticket = String(formData.get('ticket_id') ?? '');
  const status = String(formData.get('status') ?? '');
  const assignedTo = String(formData.get('assigned_to') ?? '').slice(0, 120);
  const { data, error } = await admin.rpc('update_support_ticket', { p_ticket: ticket, p_status: status, p_assigned_to: assignedTo });
  if (error || !data?.ok) go('error', 'That ticket could not be updated.');
  go('ok', 'Ticket updated.');
}

export async function addSupportNoteAction(formData: FormData) {
  const { admin } = await adminSession();
  const ticket = String(formData.get('ticket_id') ?? '');
  const note = String(formData.get('note') ?? '');
  if (note.trim().length < 1) go('error', 'Write a note first.');
  const { data, error } = await admin.rpc('add_support_note', { p_ticket: ticket, p_note: note });
  if (error || !data?.ok) go('error', 'That note could not be saved.');
  go('ok', 'Note added. Only staff see it.');
}
