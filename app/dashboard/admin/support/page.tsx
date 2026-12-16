import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { categoryLabel, statusLabel, SUPPORT_CATEGORIES, SUPPORT_STATUSES } from '@/lib/support';
import { buildWhatsAppLink, isValidWhatsAppNumber, toWhatsAppDigits } from '@/lib/site';
import { addSupportNoteAction, updateSupportTicketAction } from './actions';

export const metadata = { title: 'Admin: support inbox' };
export const dynamic = 'force-dynamic';

type Ticket = {
  id: string;
  reference: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  category: string;
  subject: string;
  description: string;
  status: string;
  source: string;
  agreement_reference: string | null;
  chat_summary: string | null;
  assigned_to: string;
  created_at: string;
};

/** Admin/staff only. Ordinary users never see other customers' inquiries. */
export default async function AdminSupportPage({ searchParams }: { searchParams: { q?: string; status?: string; category?: string; ticket?: string; error?: string; ok?: string } }) {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return notFound();
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) return notFound();

  const admin = createAdminClient();
  let query = admin.from('support_tickets').select('*').order('created_at', { ascending: false }).limit(100);
  if (searchParams.status) query = query.eq('status', searchParams.status);
  if (searchParams.category) query = query.eq('category', searchParams.category);
  const { data: tickets } = await query;
  const list = ((tickets ?? []) as Ticket[]).filter((t) => {
    const q = (searchParams.q ?? '').trim().toLowerCase();
    if (!q) return true;
    return `${t.reference} ${t.customer_name} ${t.customer_email} ${t.subject}`.toLowerCase().includes(q);
  });
  const count = (status: string) => list.filter((t) => t.status === status).length;
  const selected = searchParams.ticket ? list.find((t) => t.id === searchParams.ticket) ?? null : null;
  const { data: notes } = selected
    ? await admin.from('support_internal_notes').select('id, note, created_at').eq('ticket_id', selected.id).order('created_at', { ascending: false })
    : { data: null };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl">Support inbox</h1>
        <p className="mt-1 text-sm text-muted">Staff only. Customers never see each other&apos;s inquiries.</p>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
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

      <form method="get" className="card flex flex-wrap gap-3">
        <input name="q" defaultValue={searchParams.q ?? ''} placeholder="Search name, email, subject or reference" className="input min-w-[12rem] flex-1" />
        <select name="status" defaultValue={searchParams.status ?? ''} className="input w-auto" aria-label="Filter by status">
          <option value="">All statuses</option>
          {SUPPORT_STATUSES.map((s) => (<option key={s.id} value={s.id}>{s.label}</option>))}
        </select>
        <select name="category" defaultValue={searchParams.category ?? ''} className="input w-auto" aria-label="Filter by category">
          <option value="">All categories</option>
          {SUPPORT_CATEGORIES.map((c) => (<option key={c.id} value={c.id}>{c.label}</option>))}
        </select>
        <button className="btn-secondary" type="submit">Search</button>
      </form>

      {selected ? (
        <div className="card space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-xl">{selected.subject}</h2>
              <p className="mt-1 text-sm text-muted">
                {selected.reference} · {selected.customer_name} · {selected.customer_email}{selected.customer_phone ? ` · WhatsApp: ${selected.customer_phone}` : ''} · {categoryLabel(selected.category)} · via {selected.source === 'ai_chat' ? 'AI chat' : selected.source === 'escalation' ? 'AI chat escalation' : 'Contact form'}
              </p>
              {selected.agreement_reference ? <p className="mt-1 text-sm text-muted">Agreement reference: {selected.agreement_reference}</p> : null}
            </div>
            <Link href="/dashboard/admin/support" className="btn-secondary shrink-0">Close</Link>
          </div>
          <p className="whitespace-pre-wrap text-sm text-ink">{selected.description}</p>
          {selected.chat_summary ? (
            <details className="rounded-xl border border-line bg-page p-3">
              <summary className="cursor-pointer text-sm font-semibold text-navy">Chat summary (shared with consent)</summary>
              <p className="mt-2 whitespace-pre-wrap text-sm text-muted">{selected.chat_summary}</p>
            </details>
          ) : null}
          <form action={updateSupportTicketAction} className="flex flex-wrap gap-3 border-t border-line pt-4">
            <input type="hidden" name="ticket_id" value={selected.id} />
            <div>
              <label htmlFor="status" className="label">Status</label>
              <select id="status" name="status" defaultValue={selected.status} className="input w-auto">
                {SUPPORT_STATUSES.map((s) => (<option key={s.id} value={s.id}>{s.label}</option>))}
              </select>
            </div>
            <div>
              <label htmlFor="assigned_to" className="label">Assign to</label>
              <input id="assigned_to" name="assigned_to" defaultValue={selected.assigned_to} maxLength={120} placeholder="Unassigned" className="input" />
            </div>
            <div className="flex items-end"><SubmitButton pendingText="Saving…">Save changes</SubmitButton></div>
          </form>
          <div className="border-t border-line pt-4">
            <h3 className="text-base font-semibold text-navy">Internal notes</h3>
            <p className="hint">Only staff see these.</p>
            {(notes ?? []).map((n: { id: string; note: string; created_at: string }) => (
              <p key={n.id} className="mt-2 rounded-xl bg-page p-3 text-sm text-ink">{n.note} <span className="block text-xs text-muted">{new Date(n.created_at).toLocaleString()}</span></p>
            ))}
            <form action={addSupportNoteAction} className="mt-3 flex gap-3">
              <input type="hidden" name="ticket_id" value={selected.id} />
              <input name="note" required maxLength={2000} placeholder="Add an internal note" className="input flex-1" />
              <SubmitButton pendingText="Adding…">Add note</SubmitButton>
            </form>
          </div>
          {isValidWhatsAppNumber(toWhatsAppDigits(selected.customer_phone || '')) ? (
            <a className="btn-secondary" href={buildWhatsAppLink(toWhatsAppDigits(selected.customer_phone), `Hello, following up on inquiry ${selected.reference}.`)} target="_blank" rel="noopener noreferrer">Reply on WhatsApp</a>
          ) : (
            <p className="text-sm text-muted">No WhatsApp number was given — reply by email to {selected.customer_email}.</p>
          )}
        </div>
      ) : null}

      <div className="card !p-0 overflow-hidden">
        {list.length === 0 ? (
          <p className="p-5 text-sm text-muted">No inquiries yet. New contact-form and chatbot tickets appear here.</p>
        ) : (
          <ul className="divide-y divide-line">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/dashboard/admin/support?ticket=${t.id}`} className="block p-4 hover:bg-brand-soft/50">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-navy">{t.reference} · {t.subject}</span>
                    <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">{statusLabel(t.status)}</span>
                  </span>
                  <span className="mt-1 block text-sm text-muted">{t.customer_name} · {categoryLabel(t.category)} · {new Date(t.created_at).toLocaleDateString()}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
