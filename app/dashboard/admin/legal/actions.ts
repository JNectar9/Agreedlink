'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { LEGAL_DOCUMENTS, documentText, hasPlaceholders } from '@/lib/legal-documents';

function go(kind: 'error' | 'ok', message: string): never {
  redirect(`/dashboard/admin/legal?${kind}=${encodeURIComponent(message)}`);
}

async function adminSession() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  const { data: isAdmin } = await supabase.rpc('is_admin');
  if (isAdmin !== true) redirect('/dashboard');
  return { admin: createAdminClient(), user };
}

/** Seeds the v1.0 drafts from lib/legal-documents.ts as DRAFT rows.
 * Drafts are not public and cannot be accepted yet. Publishing is a
 * separate step, and it is blocked while placeholders remain. */
export async function seedLegalDraftsAction() {
  const { admin, user } = await adminSession();
  for (const doc of LEGAL_DOCUMENTS) {
    await admin.from('legal_documents').upsert(
      { document_type: doc.type, version: '1.0', title: doc.title, content: documentText(doc), status: 'draft' },
      { onConflict: 'document_type,version' }
    );
  }
  await admin.from('legal_document_history').insert({
    legal_document_id: null,
    previous_version: null,
    new_version: '1.0',
    change_summary: 'Seeded v1.0 first drafts from the approved design. Not yet reviewed by a lawyer.',
    changed_by: user.id
  }).select();
  go('ok', 'v1.0 drafts seeded. They are drafts — fill in the placeholders and get a lawyer review before publishing.');
}

/** Publishes a draft. Blocked while placeholders remain or no change
 * summary is given. Published versions are never silently overwritten:
 * publishing archives the previous published version of the same type. */
export async function publishLegalDocumentAction(formData: FormData) {
  const { admin, user } = await adminSession();
  const id = String(formData.get('document_id') ?? '');
  const changeSummary = String(formData.get('change_summary') ?? '').trim();
  if (!changeSummary) go('error', 'Add a change summary before publishing.');
  const { data: doc } = await admin.from('legal_documents').select('*').eq('id', id).maybeSingle();
  if (!doc) go('error', 'That document was not found.');
  if (doc.status === 'published') go('error', 'That version is already published. Create a new version to change it.');
  if (hasPlaceholders(String(doc.content ?? ''))) {
    go('error', 'Publishing is blocked: the document still contains [VERIFIED …] placeholders. Fill in the verified legal entity name, address and emails first.');
  }
  const { data: previous } = await admin
    .from('legal_documents')
    .select('id, version')
    .eq('document_type', doc.document_type)
    .eq('status', 'published')
    .maybeSingle();
  if (previous) await admin.from('legal_documents').update({ status: 'archived' }).eq('id', previous.id);
  const { error } = await admin
    .from('legal_documents')
    .update({ status: 'published', published_at: new Date().toISOString(), effective_at: new Date().toISOString() })
    .eq('id', id);
  if (error) go('error', 'That document could not be published.');
  await admin.from('legal_document_history').insert({
    legal_document_id: id,
    previous_version: previous?.version ?? null,
    new_version: doc.version,
    change_summary: changeSummary,
    changed_by: user.id
  });
  go('ok', `${doc.title} v${doc.version} published.`);
}

/** Edits a DRAFT only. Published documents cannot be edited in place —
 * publish a new version instead. */
export async function editLegalDraftAction(formData: FormData) {
  const { admin } = await adminSession();
  const id = String(formData.get('document_id') ?? '');
  const title = String(formData.get('title') ?? '').trim();
  const content = String(formData.get('content') ?? '');
  if (!title || !content) go('error', 'Title and content are required.');
  const { data: doc } = await admin.from('legal_documents').select('status').eq('id', id).maybeSingle();
  if (!doc) go('error', 'That document was not found.');
  if (doc.status !== 'draft') go('error', 'Only drafts can be edited. Published documents need a new version.');
  const { error } = await admin.from('legal_documents').update({ title, content }).eq('id', id);
  if (error) go('error', 'That draft could not be saved.');
  go('ok', 'Draft saved.');
}
