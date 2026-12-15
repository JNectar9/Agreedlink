import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Megaphone } from 'lucide-react';
import { requireSession } from '@/lib/data';
import { formatDateTime } from '@/lib/time';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { sendPlatformUpdateAction } from './actions';

export const metadata = { title: 'Admin: platform updates' };

type Announcement = { id: string; title: string; body: string; created_at: string; recipient_count: number | null };

export default async function AdminUpdatesPage({ searchParams }: { searchParams: { error?: string; ok?: string } }) {
  const { supabase, profile } = await requireSession();
  // Secure access: the existing is_admin() function decides. Everyone else gets a normal "not found" page.
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) notFound();

  const tz = profile.timezone;
  // Past updates, newest first. The table arrives with the notification migration;
  // until then the query fails and the list is simply empty.
  const { data } = await supabase.from('platform_announcements').select('id, title, body, created_at, recipient_count').order('created_at', { ascending: false }).limit(20);
  const past = (data ?? []) as Announcement[];

  return (
    <div className="max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl">Platform updates</h1>
          <p className="mt-1 text-sm text-muted">Send a message to every user. It appears in their notifications, and on WhatsApp only for users who opted in.</p>
        </div>
        <Link href="/dashboard/admin/subscriptions" className="btn-secondary"><ArrowLeft size={16} aria-hidden="true" /> Back to admin</Link>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />

      <section className="card" aria-label="Send a platform update">
        <h2 className="flex items-center gap-2 text-lg"><Megaphone size={18} aria-hidden="true" /> Send an update</h2>
        <form action={sendPlatformUpdateAction} className="mt-4 space-y-4">
          <div>
            <label htmlFor="update-title" className="label">Title</label>
            <input id="update-title" name="title" required minLength={1} maxLength={200} className="input" placeholder="What changed, in one line" />
          </div>
          <div>
            <label htmlFor="update-body" className="label">Message</label>
            <textarea id="update-body" name="body" rows={4} required minLength={1} maxLength={1000} className="input" placeholder="What users need to know" />
            <p className="hint">1 to 1000 characters. Sent to every user at once — check it before sending.</p>
          </div>
          <SubmitButton pendingText="Sending...">Send to all users</SubmitButton>
        </form>
      </section>

      <section className="card" aria-label="Past platform updates">
        <h2 className="text-lg">Past updates</h2>
        {past.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No platform updates sent yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {past.map((a) => (
              <li key={a.id} className="space-y-1 py-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-navy">{a.title}</p>
                  <p className="text-xs text-muted">{formatDateTime(a.created_at, tz)}{a.recipient_count !== null ? ` · Sent to ${a.recipient_count} user${a.recipient_count === 1 ? '' : 's'}` : ''}</p>
                </div>
                <p className="whitespace-pre-wrap text-muted">{a.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
