import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { LEGAL_DOCUMENTS, LEGAL_VERSION, documentText, hasPlaceholders } from '@/lib/legal-documents';
import { editLegalDraftAction, publishLegalDocumentAction, seedLegalDraftsAction } from './actions';

export const metadata = { title: 'Admin: legal documents' };
export const dynamic = 'force-dynamic';

/** Admin only. Draft, edit, preview, compare and publish legal documents.
 * Publishing is blocked while [VERIFIED …] placeholders remain. */
export default async function AdminLegalPage({ searchParams }: { searchParams: { error?: string; ok?: string; edit?: string } }) {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) return notFound();
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) return notFound();

  const admin = createAdminClient();
  const { data: docs } = await admin.from('legal_documents').select('*').order('document_type').order('version');
  const { data: acceptances } = await admin
    .from('user_legal_acceptances')
    .select('document_type, document_version')
    .order('created_at', { ascending: false })
    .limit(500);
  const { data: history } = await admin.from('legal_document_history').select('*').order('changed_at', { ascending: false }).limit(20);
  const rows = (docs ?? []) as { id: string; document_type: string; version: string; title: string; content: string; status: string; published_at: string | null }[];
  const editing = searchParams.edit ? rows.find((r) => r.id === searchParams.edit) ?? null : null;
  const acceptedCount = (type: string, version: string) =>
    (acceptances ?? []).filter((a: { document_type: string; document_version: string }) => a.document_type === type && a.document_version === version).length;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl">Legal documents</h1>
        <p className="mt-1 text-sm text-muted">Admin only. v1.0 drafts need a qualified lawyer and privacy professional review before public launch. Never publish a document that still has placeholders.</p>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />

      <div className="card">
        <h2 className="text-lg">Current drafts — Version {LEGAL_VERSION}</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {LEGAL_DOCUMENTS.map((doc) => {
            const text = documentText(doc);
            const placeholders = (text.match(/\[VERIFIED[^\]]*\]/g) ?? []).length;
            return (
              <li key={doc.type} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line p-3">
                <span><span className="font-semibold text-navy">{doc.title}</span> <span className="text-muted">· {doc.sections.length} sections · {placeholders} placeholders to fill</span></span>
                <span className="text-xs font-semibold text-warn">First draft — lawyer review needed</span>
              </li>
            );
          })}
        </ul>
        {rows.length === 0 ? (
          <form action={seedLegalDraftsAction} className="mt-4">
            <SubmitButton pendingText="Seeding…">Seed v1.0 drafts into the database</SubmitButton>
            <p className="hint">This creates draft rows you can edit below. Drafts are not public.</p>
          </form>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <div className="card !p-0 overflow-hidden">
          <ul className="divide-y divide-line">
            {rows.map((row) => (
              <li key={row.id} className="p-4">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-navy">{row.title} · v{row.version}</span>
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">{row.status}{row.published_at ? ` · ${new Date(row.published_at).toLocaleDateString()}` : ''}</span>
                </span>
                <span className="mt-1 block text-sm text-muted">
                  {acceptedCount(row.document_type, row.version)} acceptance{acceptedCount(row.document_type, row.version) === 1 ? '' : 's'} recorded for this version.
                  {hasPlaceholders(row.content) ? ' Contains [VERIFIED …] placeholders — publishing is blocked.' : ' No placeholders found.'}
                </span>
                <span className="mt-3 flex flex-wrap gap-2">
                  {row.status === 'draft' ? (
                    <>
                      <a href={`/dashboard/admin/legal?edit=${row.id}`} className="btn-secondary !min-h-[40px] !px-3 !py-1 text-xs">Edit draft</a>
                      <form action={publishLegalDocumentAction} className="flex gap-2">
                        <input type="hidden" name="document_id" value={row.id} />
                        <input name="change_summary" required maxLength={1000} placeholder="Change summary (required)" className="input !min-h-[40px] !w-64" />
                        <SubmitButton pendingText="Publishing…">Publish</SubmitButton>
                      </form>
                    </>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {editing ? (
        <form action={editLegalDraftAction} className="card space-y-4">
          <h2 className="text-lg">Edit draft — {editing.title} v{editing.version}</h2>
          <input type="hidden" name="document_id" value={editing.id} />
          <div>
            <label htmlFor="title" className="label">Title</label>
            <input id="title" name="title" defaultValue={editing.title} required maxLength={200} className="input" />
          </div>
          <div>
            <label htmlFor="content" className="label">Content</label>
            <textarea id="content" name="content" defaultValue={editing.content} required rows={20} className="input font-mono text-xs" />
            <p className="hint">Replace every [VERIFIED …] placeholder with verified facts before publishing. Do not invent a legal entity name, address or registration number.</p>
          </div>
          <SubmitButton pendingText="Saving…">Save draft</SubmitButton>
        </form>
      ) : null}

      <div className="card">
        <h2 className="text-lg">Version history</h2>
        {(history ?? []).length === 0 ? (
          <p className="mt-2 text-sm text-muted">No published versions yet.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {(history ?? []).map((h: { id: string; previous_version: string | null; new_version: string; change_summary: string; changed_at: string }) => (
              <li key={h.id} className="rounded-xl border border-line p-3">
                <span className="font-semibold text-navy">v{h.new_version}</span>
                {h.previous_version ? <span className="text-muted"> (was v{h.previous_version})</span> : null}
                <span className="block text-muted">{h.change_summary}</span>
                <span className="text-xs text-muted">{new Date(h.changed_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
