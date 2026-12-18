// Flexible payments — pure money and terms maths. No database, no environment,
// no server-only imports, so this file is unit-tested directly.
//
// The decision behind this file (17 Dec 2026): AgreedLink provides the
// structure; the parties make the decisions. The deposit percent, the balance
// trigger and the cancellation terms are part of the agreement from the start,
// so a disagreement refers back to what was originally agreed.
import { formatMinor } from './money';
import { formatPlainDate } from './time';
import type { BalanceDueTrigger, CancellationTerms, Terms } from './terms';

/** What an agreement's financial terms are, with the defaults older terms read as. */
export type FinancialTerms = {
  depositPercent: number;
  balanceDueTrigger: BalanceDueTrigger;
  balanceDueDate: string | null;
  cancellationTerms: CancellationTerms;
  cancellationTermsText: string;
};

const DEFAULT_FINANCIAL_TERMS: FinancialTerms = {
  depositPercent: 50,
  balanceDueTrigger: 'on_completion',
  balanceDueDate: null,
  cancellationTerms: 'fair_settlement',
  cancellationTermsText: ''
};

/** Read the financial terms out of a versioned terms snapshot. Older terms (written before these fields existed) read as the defaults. */
export function financialTermsOf(terms: Partial<Terms> | null | undefined): FinancialTerms {
  if (!terms) return { ...DEFAULT_FINANCIAL_TERMS };
  const pct = Number(terms.deposit_percent);
  const trigger = terms.balance_due_trigger;
  const cancellation = terms.cancellation_terms;
  return {
    depositPercent: Number.isInteger(pct) && pct >= 0 && pct <= 100 ? pct : 50,
    balanceDueTrigger: trigger === 'on_completion' || trigger === 'on_delivery' || trigger === 'on_date' ? trigger : 'on_completion',
    balanceDueDate: typeof terms.balance_due_date === 'string' && terms.balance_due_date ? terms.balance_due_date : null,
    cancellationTerms:
      cancellation === 'fair_settlement' || cancellation === 'full_refund_before_work' || cancellation === 'deposit_covers_work' || cancellation === 'custom'
        ? cancellation
        : 'fair_settlement',
    cancellationTermsText: typeof terms.cancellation_terms_text === 'string' ? terms.cancellation_terms_text : ''
  };
}

/**
 * The deposit for a total, round-half-up: floor((total * percent + 50) / 100).
 * 50% of ₦450,000 is ₦225,000; 50% of ₦150,001 is ₦75,001; 30% of ₦450,000 is
 * ₦135,000; 100% is the whole total; 0% is no deposit. The deposit and the
 * balance always add back to the total.
 */
export function depositMinorFor(totalMinor: number, depositPercent: number): number {
  if (!Number.isFinite(totalMinor) || totalMinor <= 0) return 0;
  if (!Number.isFinite(depositPercent) || depositPercent <= 0) return 0;
  if (depositPercent >= 100) return Math.floor(totalMinor);
  return Math.floor((totalMinor * depositPercent + 50) / 100);
}

/** What is still owed: the total, less the deposit paid, less any balance already paid. Never below zero. */
export function balanceOutstanding(totalMinor: number, depositPaidMinor: number, balancePaidMinor: number): number {
  return Math.max(0, Math.floor(totalMinor) - Math.floor(depositPaidMinor) - Math.floor(balancePaidMinor));
}

/**
 * A fair starting point for a settlement: the deposit, less the value of the
 * work done, less the expenses already incurred. Never below zero — the
 * customer never owes more than the deposit back.
 */
export function suggestedRefund(depositPaidMinor: number, workCompletedMinor: number, expensesMinor: number): number {
  return Math.max(0, Math.floor(depositPaidMinor) - Math.floor(workCompletedMinor) - Math.floor(expensesMinor));
}

export type BalanceDueState = {
  outstandingMinor: number;
  /** The balance can be paid now. False while work is still in progress, before the due date, or when nothing is owed. */
  due: boolean;
  /** Short label for the page, e.g. 'Due on completion' or 'Paid in full'. */
  label: string;
};

function dateOnly(iso: string | null | undefined): string | null {
  if (!iso || typeof iso !== 'string') return null;
  const d = iso.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

/** Short label for a balance trigger, e.g. 'Due on completion' or 'Due on 20 Dec 2026'. */
export function balanceDueLabel(trigger: BalanceDueTrigger, dueDate: string | null, deliveryDate: string | null): string {
  if (trigger === 'on_delivery') {
    const d = dateOnly(deliveryDate);
    return d ? `Due on delivery (${d})` : 'Due on delivery';
  }
  if (trigger === 'on_date') {
    const d = dateOnly(dueDate);
    return d ? `Due on ${d}` : 'Due on a set date';
  }
  return 'Due on completion';
}

/**
 * Work out whether the balance can be paid now, from the agreement's own
 * state. The database enforces the same rule when the checkout is created —
 * this is only the display rule, so both pages agree. `today` is a date-only
 * string (YYYY-MM-DD); pass it in tests to avoid depending on the clock.
 */
export function balanceDueState(input: {
  status: string;
  totalMinor: number;
  depositPaidMinor: number;
  balancePaidMinor: number;
  trigger: BalanceDueTrigger;
  dueDate: string | null;
  deliveryDate: string | null;
  today?: string;
}): BalanceDueState {
  const outstandingMinor = balanceOutstanding(input.totalMinor, input.depositPaidMinor, input.balancePaidMinor);
  const label = balanceDueLabel(input.trigger, input.dueDate, input.deliveryDate);
  if (input.status === 'cancelled' || input.status === 'declined' || input.status === 'expired') {
    return { outstandingMinor, due: false, label };
  }
  if (outstandingMinor <= 0) {
    return { outstandingMinor, due: false, label: 'Paid in full' };
  }
  const today = dateOnly(input.today) ?? new Date().toISOString().slice(0, 10);
  if (input.trigger === 'on_completion') {
    return { outstandingMinor, due: input.status === 'completed', label };
  }
  if (input.trigger === 'on_delivery') {
    const delivery = dateOnly(input.deliveryDate);
    return { outstandingMinor, due: delivery !== null && today >= delivery, label };
  }
  const dueDate = dateOnly(input.dueDate);
  return { outstandingMinor, due: dueDate !== null && today >= dueDate, label };
}

/** One line for the agreed cancellation terms, as the customer sees them before approving. */
export function cancellationTermsLabel(terms: FinancialTerms): string {
  switch (terms.cancellationTerms) {
    case 'full_refund_before_work':
      return 'Full refund before work starts';
    case 'deposit_covers_work':
      return 'Deposit covers work and materials';
    case 'custom':
      return terms.cancellationTermsText.trim() || 'Custom terms agreed by both sides';
    default:
      return 'Fair settlement — both sides agree a fair refund';
  }
}

/** Deposit line for a page, e.g. 'Deposit (50%) — ₦225,000'. */
export function depositLine(totalMinor: number, depositPercent: number, currency: string): string {
  if (depositPercent <= 0) return 'No deposit — full amount due';
  return `Deposit (${depositPercent}%) — ${formatMinor(depositMinorFor(totalMinor, depositPercent), currency)}`;
}

/**
 * The payment-terms paragraph, built from the agreed numbers — never typed.
 * Typed text once said ₦125,000 on a ₦550,000 agreement, so the paragraph is
 * generated from the financial terms at creation (and again on a price
 * change) and stored like any other term. Short wording, amounts formatted
 * like the rest of the site. E.g. 50% of ₦550,000 due on completion:
 * "A 50% deposit of ₦275,000.00 is due now. The remaining ₦275,000.00 is due
 * on completion. If the agreement is cancelled after work starts, the refund
 * is agreed between both sides based on the work done and expenses."
 */
export function generatePaymentTermsText(input: {
  totalMinor: number;
  currency: string;
  depositPercent: number;
  balanceDueTrigger: BalanceDueTrigger;
  balanceDueDate: string | null;
  cancellationTerms: CancellationTerms;
  cancellationTermsText: string;
}): string {
  const depositMinor = depositMinorFor(input.totalMinor, input.depositPercent);
  const balanceMinor = Math.max(0, Math.floor(input.totalMinor) - depositMinor);
  const total = formatMinor(input.totalMinor, input.currency);
  const dueDate = dateOnly(input.balanceDueDate);
  const duePhrase =
    input.balanceDueTrigger === 'on_delivery'
      ? 'on delivery'
      : input.balanceDueTrigger === 'on_date' && dueDate
        ? `on ${formatPlainDate(dueDate)}`
        : 'on completion';
  let payment: string;
  if (input.depositPercent >= 100) {
    payment = `The full amount of ${total} is due now, before work begins.`;
  } else if (input.depositPercent <= 0) {
    payment = `No deposit. The full amount of ${total} is due ${duePhrase}.`;
  } else {
    payment = `A ${input.depositPercent}% deposit of ${formatMinor(depositMinor, input.currency)} is due now. The remaining ${formatMinor(balanceMinor, input.currency)} is due ${duePhrase}.`;
  }
  const custom = input.cancellationTermsText.trim();
  const cancellation =
    input.cancellationTerms === 'full_refund_before_work'
      ? 'If the agreement is cancelled before work starts, the deposit is refunded in full.'
      : input.cancellationTerms === 'deposit_covers_work'
        ? 'If the agreement is cancelled, the deposit covers the work done and materials used.'
        : input.cancellationTerms === 'custom' && custom
          ? custom
          : 'If the agreement is cancelled after work starts, the refund is agreed between both sides based on the work done and expenses.';
  return `${payment} ${cancellation}`;
}

// ---------------------------------------------------------------- settlements & disputes
export type SettlementKind = 'request' | 'proposal';
export type SettlementStatus = 'open' | 'accepted' | 'rejected' | 'superseded' | 'disputed';
export type SettlementSide = 'creator' | 'customer';

export type SettlementRow = {
  id: string;
  kind: SettlementKind;
  proposed_by: SettlementSide;
  proposed_by_name: string;
  refund_minor: number | null;
  work_completed_minor: number;
  expenses_minor: number;
  message: string;
  status: SettlementStatus;
  created_at: string;
  decided_at: string | null;
};

export type DisputeReason = 'refund_amount' | 'work_completed' | 'expenses' | 'balance_payment' | 'quality_delivery' | 'other';

export const DISPUTE_REASONS: { value: DisputeReason; label: string }[] = [
  { value: 'refund_amount', label: 'Refund amount' },
  { value: 'work_completed', label: 'How much work was completed' },
  { value: 'expenses', label: 'Expenses claimed' },
  { value: 'balance_payment', label: 'Balance payment' },
  { value: 'quality_delivery', label: 'Quality / delivery of the work' },
  { value: 'other', label: 'Something else' }
];

export function disputeReasonLabel(reason: string): string {
  return DISPUTE_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

export type DisputeRow = {
  id: string;
  raised_by: SettlementSide;
  raised_by_name: string;
  reason: DisputeReason;
  statement: string;
  status: 'open' | 'resolved';
  resolution: string | null;
  created_at: string;
  resolved_at: string | null;
};

export type BalancePaymentRow = {
  amount_minor: number;
  currency: string;
  paid_at: string;
};
