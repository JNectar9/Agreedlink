import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { Notice } from '@/components/Notice';
import { categoryLabel, statusLabel } from '@/lib/support';
import { formatDateTime } from '@/lib/time';
import { requireSession } from '@/lib/data';

export const metadata = { title: 'Admin' };
export const dynamic = 'force-dynamic';

type Ticket = {
  id: string;
  reference: string;
  customer_name: string;
  customer_email: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  source: string;
  created_at: string;
};

/** Admin home: the support inbox lives here, so staff see new inquiries
 * without opening another page. The full inbox is one tap away. */
export default async function AdminPage({ searchParams }: { searchParams: { error?: string; ok?: string } }) {
  const { supabase, profile } = await requireSession();
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) notFound();

  const admin = createAdminClient();
  const { data: tickets } = await admin.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(100);
  const list = (tickets ?? []) as Ticket[];
  const count = (status: string) => list.filter((t) => t.status === status).length;
  const recent = list.slice(0, 5);
  const tz = profile.timezone;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl">Admin</h1>
        <p className="mt-1 text-sm text-muted">Everything that needs your attention, in one place.</p>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl">Support inbox</h2>
          <Link href="/dashboard/admin/support" className="text-sm font-semibold text-brand">Open full inbox</Link>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Total inquiries', list.length],
            ['New', count('new')],
            ['Open', count('open')],
            ['Resolved', count('resolved')],
            ['Escalated', count('escalated')]
          ].map(([label, value]) => (
            <div key={label} className="card !p-4">
              <p className="text-2xl font-extrabold text-navy">{value}</p>
              <p className="text-xs text-muted">{label}</p>
            </div>
          ))}
        </div>
        {recent.length === 0 ? (
          <p className="card mt-3 text-sm text-muted">No inquiries yet. New messages from the contact form and the chatbot will show up here.</p>
        ) : (
          <div className="card mt-3 divide-y divide-line !p-0">
            {recent.map((t) => (
              <Link key={t.id} href={`/dashboard/admin/support?ticket=${t.id}`} className="block p-4 hover:bg-brand-soft/50">
                <p className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-navy">
                  <span>{t.reference} · {t.subject}</span>
                  <span className="rounded-full bg-page px-2 py-0.5 text-xs font-semibold text-muted">{statusLabel(t.status)}</span>
                </p>
                <p className="mt-1 text-sm text-muted">
                  {t.customer_name} · {categoryLabel(t.category)} · {formatDateTime(t.created_at, tz)}
                </p>
                <p className="mt-1 line-clamp-2 text-sm text-ink">{t.description}</p>
              </Link>
            ))}
          </div>
        )}
      </div>

      <div>
        <h2 className="text-xl">Manage</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {[
            { href: '/dashboard/admin/subscriptions', title: 'Subscriptions', text: 'Approve requests, renew or cancel plans, and change prices.' },
            { href: '/dashboard/admin/affiliates', title: 'Affiliates', text: 'Referral partners, commissions and payouts.' },
            { href: '/dashboard/admin/updates', title: 'Platform updates', text: 'Announcements shown to users on the dashboard.' },
            { href: '/dashboard/admin/legal', title: 'Legal documents', text: 'Terms, Privacy and Cookies — publish only when ready.' }
          ].map((c) => (
            <Link key={c.href} href={c.href} className="card hover:border-brand">
              <p className="font-semibold text-navy">{c.title}</p>
              <p className="mt-1 text-sm text-muted">{c.text}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
