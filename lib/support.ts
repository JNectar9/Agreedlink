// Support categories and statuses, shared by the contact form, the chatbot
// escalation form, and the admin support inbox. The database enforces the
// same lists (migration 20261118).

export const SUPPORT_CATEGORIES = [
  { id: 'general', label: 'General inquiry' },
  { id: 'account', label: 'Account and registration' },
  { id: 'agreement', label: 'Agreement creation' },
  { id: 'approval', label: 'Customer approval' },
  { id: 'payments', label: 'Payment and deposits' },
  { id: 'billing', label: 'Subscription and billing' },
  { id: 'technical', label: 'Technical support' },
  { id: 'partnership', label: 'Partnership inquiry' },
  { id: 'other', label: 'Other' }
] as const;

export type SupportCategoryId = (typeof SUPPORT_CATEGORIES)[number]['id'];

export function categoryLabel(id: string): string {
  return SUPPORT_CATEGORIES.find((c) => c.id === id)?.label ?? id;
}

export const SUPPORT_STATUSES = [
  { id: 'new', label: 'New' },
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting_customer', label: 'Waiting for customer' },
  { id: 'escalated', label: 'Escalated' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'closed', label: 'Closed' }
] as const;

export type SupportStatusId = (typeof SUPPORT_STATUSES)[number]['id'];

export function statusLabel(id: string): string {
  return SUPPORT_STATUSES.find((s) => s.id === id)?.label ?? id;
}

export function isSupportCategory(value: string): value is SupportCategoryId {
  return SUPPORT_CATEGORIES.some((c) => c.id === value);
}
