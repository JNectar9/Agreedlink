import { formatMinor, formatDeltaMinor, type CurrencyCode } from './money';
import { formatPlainDate } from './time';

export type PricingMethod = 'quote_first' | 'hourly' | 'fixed_per_item';

/** When the balance is due: on completion, on delivery, or on a set date. */
export type BalanceDueTrigger = 'on_completion' | 'on_delivery' | 'on_date';

/** What happens when the agreement is cancelled: fair settlement (recommended), full refund before work starts, deposit covers work and materials, or the sender's own terms. */
export type CancellationTerms = 'fair_settlement' | 'full_refund_before_work' | 'deposit_covers_work' | 'custom';

/** The full set of terms a customer sees. Stored as an immutable JSON snapshot per version. */
export type Terms = {
  project_name: string;
  client_name: string;
  client_email: string | null;
  description: string;
  deliverables: string;
  start_date: string | null;
  delivery_date: string;
  currency: CurrencyCode;
  amount_minor: number;
  included_revisions: number;
  revision_definition: string;
  excluded_work: string;
  additional_work_pricing: PricingMethod;
  additional_work_price_minor: number | null;
  payment_terms_text: string;
  /** Deposit as a percent of the total (default 50). 0 means no deposit — the balance is the whole total. Older terms written before this field existed read as the default. */
  deposit_percent?: number;
  /** When the balance is due (default on_completion). */
  balance_due_trigger?: BalanceDueTrigger;
  /** The date the balance is due, only when balance_due_trigger is 'on_date'. */
  balance_due_date?: string | null;
  /** What happens when the agreement is cancelled (default fair_settlement). */
  cancellation_terms?: CancellationTerms;
  /** The sender's own cancellation terms, only when cancellation_terms is 'custom'. */
  cancellation_terms_text?: string;
};

export type TermRow = { key: string; label: string; before: string; after: string; changed: boolean; original?: string };

function summary(t: Terms) {
  return {
    price: formatMinor(t.amount_minor, t.currency),
    delivery: formatPlainDate(t.delivery_date),
    revisions: String(t.included_revisions),
    deliverables: t.deliverables.trim() || 'None listed',
    excluded: t.excluded_work.trim() || 'None listed'
  };
}

/** Side-by-side rows for the current approved terms versus a proposal. */
export function compareTerms(current: Terms, proposed: Terms, original?: Terms): TermRow[] {
  const a = summary(current);
  const b = summary(proposed);
  const o = original ? summary(original) : null;
  const row = (key: string, label: string, before: string, after: string, orig?: string): TermRow => ({
    key,
    label,
    before,
    after,
    changed: before !== after,
    original: orig !== undefined && orig !== before ? orig : undefined
  });
  return [
    row('price', 'Total price', a.price, b.price, o?.price),
    row('delivery', 'Delivery date', a.delivery, b.delivery, o?.delivery),
    row('revisions', 'Included revisions', a.revisions, b.revisions, o?.revisions),
    row('deliverables', 'Deliverables', a.deliverables, b.deliverables, o?.deliverables),
    row('excluded', 'Work not included', a.excluded, b.excluded, o?.excluded)
  ];
}

export function priceDifference(current: Terms, proposed: Terms): string {
  return formatDeltaMinor(proposed.amount_minor - current.amount_minor, current.currency);
}

export function pricingLabel(t: Terms): string {
  if (t.additional_work_pricing === 'quote_first') return 'Quoted before any extra work begins';
  const price = t.additional_work_price_minor == null ? 'price not set' : formatMinor(t.additional_work_price_minor, t.currency);
  return t.additional_work_pricing === 'hourly' ? `Hourly: ${price}` : `Fixed per item: ${price}`;
}
