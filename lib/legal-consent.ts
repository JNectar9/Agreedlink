// Legal consent helpers (server-side).
// Acceptance is recorded per document type + version, with a UTC timestamp
// and a method — never as a bare boolean. The database function
// record_legal_acceptance (migration 20261118) enforces idempotency.
// A legacy profiles.terms_accepted_at timestamp counts as acceptance of
// version 1.0, because that is what the old sign-up checkbox recorded.

import { LEGAL_VERSION } from './legal-documents';
import { createClient } from '@/lib/supabase/server';

export const CURRENT_TERMS_VERSION = LEGAL_VERSION;
export const CURRENT_PRIVACY_VERSION = LEGAL_VERSION;

export type AcceptanceStatus = { terms: boolean; privacy: boolean };

export async function getAcceptanceStatus(userId: string): Promise<AcceptanceStatus> {
  const supabase = createClient();
  const [{ data: rows }, { data: profile }] = await Promise.all([
    supabase.from('user_legal_acceptances').select('document_type, document_version').eq('user_id', userId),
    supabase.from('profiles').select('terms_accepted_at').eq('id', userId).maybeSingle()
  ]);
  const accepted = new Set((rows ?? []).map((r: { document_type: string; document_version: string }) => `${r.document_type}:${r.document_version}`));
  const legacyTerms = Boolean(profile?.terms_accepted_at);
  return {
    terms: accepted.has(`terms:${CURRENT_TERMS_VERSION}`) || legacyTerms,
    privacy: accepted.has(`privacy:${CURRENT_PRIVACY_VERSION}`)
  };
}

/** Records acceptance of the current Terms + Privacy versions. Safe to call twice. */
export async function recordCurrentAcceptance(method: 'signup_form' | 'oauth_onboarding' | 're_acceptance' | 'settings'): Promise<void> {
  const supabase = createClient();
  await supabase.rpc('record_legal_acceptance', { p_document_type: 'terms', p_document_version: CURRENT_TERMS_VERSION, p_method: method });
  await supabase.rpc('record_legal_acceptance', { p_document_type: 'privacy', p_document_version: CURRENT_PRIVACY_VERSION, p_method: method });
}

export async function recordMarketingConsent(consented: boolean): Promise<void> {
  const supabase = createClient();
  await supabase.rpc('record_marketing_consent', { p_consented: consented, p_text_version: '1.0' });
}
