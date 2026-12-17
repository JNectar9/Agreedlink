import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { en } from '@/messages/en';
import type { Terms } from '@/lib/terms';

export type Profile = {
  id: string;
  display_name: string;
  business_name: string;
  timezone: string;
  default_currency: string;
  business_email?: string;
  business_phone?: string;
  business_website?: string;
  business_address?: string;
  phone?: string;
  avatar_path?: string | null;
  /** Onboarding (migration 20261119). */
  country?: string;
  roles?: string[];
  industry?: string;
  onboarding_step?: number;
  onboarding_completed_at?: string | null;
  /** WhatsApp progress updates opt-in (notification migration). False or missing means not opted in. */
  whatsapp_opt_in?: boolean;
  /** WhatsApp number for notifications (migration 20261116). */
  whatsapp_phone?: string;
  /** When the user last switched WhatsApp notifications on (migration 20261116). */
  whatsapp_opted_in_at?: string | null;
  /** Direct payouts (migration 20261121). Empty means no bank payout set up yet. */
  paystack_subaccount_code?: string;
  payout_bank_name?: string;
  payout_account_last4?: string;
  payout_currency?: string;
  payout_verified_at?: string | null;
};

export type AgreementRow = {
  id: string;
  project_name: string;
  client_name: string;
  status: 'draft' | 'awaiting_approval' | 'approved' | 'declined' | 'completed' | 'expired' | 'cancelled';
  currency: string;
  original_amount_minor: number;
  current_amount_minor: number;
  current_delivery_date: string;
  current_version: number;
  created_at: string;
  updated_at: string;
  customer_id?: string | null;
  /** Stored live revision counter (migration 20261112): incremented when a change is approved. */
  revisions_used?: number;
};

export type ChangeRow = {
  id: string;
  agreement_id: string;
  base_version: number;
  status: 'pending' | 'clarification_requested' | 'approved' | 'rejected' | 'withdrawn' | 'superseded';
  description: string;
  reason: string;
  notes_for_customer: string;
  proposed_terms: Terms;
  price_delta_minor: number;
  /** Fee for an extra revision added to this proposal's revised total, in minor units (0 when inside the included count). */
  extra_revision_fee_minor?: number;
  decided_at: string | null;
  decided_by_name: string | null;
  decision_note: string | null;
  created_at: string;
  decided_auth_method?: string | null;
  decided_verified_email?: string | null;
  decided_email_matches?: boolean | null;
};

export type SettlementRow = {
  id: string;
  agreement_id: string;
  kind: 'request' | 'proposal';
  proposed_by: 'creator' | 'customer';
  proposed_by_name: string;
  refund_minor: number | null;
  work_completed_minor: number;
  expenses_minor: number;
  message: string;
  status: 'open' | 'accepted' | 'rejected' | 'superseded' | 'disputed';
  created_at: string;
  decided_at: string | null;
};

export type DisputeRow = {
  id: string;
  agreement_id: string;
  raised_by: 'creator' | 'customer';
  raised_by_name: string;
  reason: string;
  statement: string;
  status: 'open' | 'resolved';
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type BalancePaymentRow = {
  agreement_id: string;
  amount_minor: number;
  currency: string;
  reference: string;
  paid_at: string;
};

export const OPEN_CHANGE = ['pending', 'clarification_requested'];
/** Agreements in these statuses count toward the plan's active-agreement limit. */
export const ACTIVE_STATUSES = ['draft', 'awaiting_approval', 'approved'];

/** Signed-in user + profile, or a redirect to /signin. Use at the top of dashboard pages. */
export async function requireSession() {
  if (!isSupabaseConfigured()) redirect('/signin');
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  const { data: profile } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
  const safeProfile: Profile = profile ?? {
    id: user.id,
    display_name: user.email ?? '',
    business_name: '',
    timezone: 'Africa/Lagos',
    default_currency: 'USD'
  };
  return { supabase, user, profile: safeProfile };
}

export type DisplayStatus = keyof typeof en.status;

export function displayStatus(status: AgreementRow['status'], hasOpenChange: boolean): DisplayStatus {
  return status === 'approved' && hasOpenChange ? 'changes_pending' : status;
}

/** Loads the signed-in user's agreements (RLS applies) with their display status. */
export async function loadAgreements(supabase: ReturnType<typeof createClient>) {
  const [{ data: rows }, { data: openChanges }] = await Promise.all([
    supabase.from('agreements').select('*').order('updated_at', { ascending: false }).limit(200),
    supabase.from('change_requests').select('agreement_id').in('status', OPEN_CHANGE)
  ]);
  const withOpen = new Set((openChanges ?? []).map((c: { agreement_id: string }) => c.agreement_id));
  return ((rows ?? []) as AgreementRow[]).map((a) => ({ ...a, shown: displayStatus(a.status, withOpen.has(a.id)) }));
}
