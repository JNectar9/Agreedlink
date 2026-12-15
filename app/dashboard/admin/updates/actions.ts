'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';

const BASE = '/dashboard/admin/updates';

function go(kind: 'error' | 'ok', message: string): never {
  redirect(`${BASE}?${kind}=${encodeURIComponent(message)}`);
}

/** Signed-in admin only. The database function also checks is_admin() itself, so this is a second lock. */
async function adminSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) redirect('/dashboard');
  return supabase;
}

const text = (f: FormData, name: string) => String(f.get(name) ?? '').trim();

function updateErrorCopy(error: { message?: string; code?: string } | null): string {
  if (!error) return 'Something went wrong. Please try again.';
  if (error.code === '42P01' || error.code === '42883' || error.code === 'PGRST202' || error.code === 'PGRST205') {
    return 'Platform updates are not set up in the database yet. Run the notification migration and try again.';
  }
  return 'Something went wrong. Please try again.';
}

export async function sendPlatformUpdateAction(formData: FormData) {
  const supabase = await adminSession();
  const title = text(formData, 'title');
  const body = text(formData, 'body');
  if (title.length < 1 || title.length > 200) go('error', 'Enter a title of 1 to 200 characters.');
  if (body.length < 1 || body.length > 1000) go('error', 'Enter a message of 1 to 1000 characters.');
  const { data, error } = await supabase.rpc('admin_send_platform_update', { p_title: title, p_body: body });
  if (error) go('error', updateErrorCopy(error));
  // The function returns how many users got the update: a plain count, or a row
  // carrying recipient_count. Either shape is accepted.
  const count = typeof data === 'number' ? data : (data as { recipient_count?: number } | null)?.recipient_count ?? null;
  go('ok', count !== null ? `Sent to ${count} users. WhatsApp messages will go only to users who opted in.` : 'Update sent. WhatsApp messages will go only to users who opted in.');
}
