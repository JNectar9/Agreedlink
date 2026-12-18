import { z } from 'zod';
import { isPaystackCurrency, parseMoneyToMinor } from './money';
import type { Terms } from './terms';
import { generatePaymentTermsText, type DisputeReason } from './flexible-payments';

export type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

const text = (max: number, min = 0) => z.string().trim().min(min).max(max);
const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date.')
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === d;
  }, 'Use a valid date.');
const optionalDate = z.union([dateString, z.literal('')]).optional().default('');
const optionalText = (max: number) => z.string().trim().max(max).optional().default('');

function firstError(error: z.ZodError): string {
  const issue = error.issues[0];
  const field = String(issue.path[0] ?? 'form').replace(/_/g, ' ');
  return `${field}: ${issue.message}`;
}

const agreementSchema = z.object({
  project_name: text(120, 2),
  client_name: text(120, 1),
  client_email: z.union([z.string().trim().email().max(254), z.literal('')]).optional().default(''),
  description: text(4000, 1),
  deliverables: text(4000, 1),
  start_date: optionalDate,
  delivery_date: dateString,
  currency: z.string().trim().toUpperCase().refine(isPaystackCurrency, 'Choose a currency Paystack supports: NGN, USD, GHS, KES or ZAR.'),
  amount: z.string().trim().min(1, 'Enter the total price.'),
  included_revisions: z.coerce.number().int().min(0).max(50),
  revision_definition: optionalText(1000),
  excluded_work: optionalText(2000),
  additional_work_pricing: z.enum(['quote_first', 'hourly', 'fixed_per_item']),
  additional_work_price: optionalText(30),
  deposit_percent: z.coerce.number().int().min(0).max(100).optional().default(50),
  balance_due_trigger: z.enum(['on_completion', 'on_delivery', 'on_date']).optional().default('on_completion'),
  balance_due_date: optionalDate,
  cancellation_terms: z.enum(['fair_settlement', 'full_refund_before_work', 'deposit_covers_work', 'custom']).optional().default('fair_settlement'),
  cancellation_terms_text: optionalText(2000)
});

export function parseAgreementForm(input: Record<string, unknown>): Result<{ terms: Terms }> {
  const parsed = agreementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  const v = parsed.data;
  const amount = parseMoneyToMinor(v.amount, v.currency);
  if (amount === null || amount <= 0) {
    return { ok: false, error: 'amount: enter a positive amount using digits and an optional decimal point.' };
  }
  if (v.start_date && v.start_date > v.delivery_date) {
    return { ok: false, error: 'delivery date: must be on or after the start date.' };
  }
  if (v.balance_due_trigger === 'on_date' && !v.balance_due_date) {
    return { ok: false, error: 'balance due date: choose the date the balance is due.' };
  }
  if (v.cancellation_terms === 'custom' && !v.cancellation_terms_text) {
    return { ok: false, error: 'cancellation terms: write your own terms or choose one of the set options.' };
  }
  let extra: number | null = null;
  if (v.additional_work_pricing !== 'quote_first') {
    extra = parseMoneyToMinor(v.additional_work_price, v.currency);
    if (extra === null || extra <= 0) {
      return { ok: false, error: 'additional work price: enter a positive amount or choose "quote first".' };
    }
  }
  return {
    ok: true,
    terms: {
      project_name: v.project_name,
      client_name: v.client_name,
      client_email: v.client_email || null,
      description: v.description,
      deliverables: v.deliverables,
      start_date: v.start_date || null,
      delivery_date: v.delivery_date,
      currency: v.currency,
      amount_minor: amount,
      included_revisions: v.included_revisions,
      revision_definition: v.revision_definition,
      excluded_work: v.excluded_work,
      additional_work_pricing: v.additional_work_pricing,
      additional_work_price_minor: extra,
      // The paragraph is generated from the agreed numbers, never typed: typed
      // text once disagreed with the total. Anything submitted under the old
      // field name is ignored — the schema above no longer reads it.
      payment_terms_text: generatePaymentTermsText({
        totalMinor: amount,
        currency: v.currency,
        depositPercent: v.deposit_percent,
        balanceDueTrigger: v.balance_due_trigger,
        balanceDueDate: v.balance_due_trigger === 'on_date' ? v.balance_due_date || null : null,
        cancellationTerms: v.cancellation_terms,
        cancellationTermsText: v.cancellation_terms === 'custom' ? v.cancellation_terms_text : ''
      }),
      deposit_percent: v.deposit_percent,
      balance_due_trigger: v.balance_due_trigger,
      balance_due_date: v.balance_due_trigger === 'on_date' ? v.balance_due_date || null : null,
      cancellation_terms: v.cancellation_terms,
      cancellation_terms_text: v.cancellation_terms === 'custom' ? v.cancellation_terms_text : ''
    }
  };
}

export function parseDecision(
  input: Record<string, unknown>,
  allowed: readonly string[]
): Result<{ decision: string; name: string; email: string; message: string }> {
  const schema = z.object({
    decision: z.string().refine((d) => allowed.includes(d), 'Choose one of the available options.'),
    name: text(120, 1),
    email: z.union([z.string().trim().email().max(254), z.literal('')]).optional().default(''),
    message: optionalText(2000)
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (parsed.data.decision === 'clarify' && !parsed.data.message) {
    return { ok: false, error: 'message: tell us what you would like clarified.' };
  }
  return { ok: true, ...parsed.data };
}

/** A name plus an optional message, e.g. the name on a settlement or dispute form. */
export function parseNameMessage(input: Record<string, unknown>, messageRequired: boolean): Result<{ name: string; message: string }> {
  const schema = z.object({ name: text(120, 1), message: optionalText(2000) });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  if (messageRequired && !parsed.data.message) {
    return { ok: false, error: 'message: write a short message so the other side knows why.' };
  }
  return { ok: true, ...parsed.data };
}

/** A settlement proposal: refund, work done and expenses, in the agreement's currency, plus the message behind the figure. */
export function parseSettlementProposal(
  input: Record<string, unknown>,
  currency: string,
  depositPaidMinor: number
): Result<{ refundMinor: number; workMinor: number; expensesMinor: number; message: string; name: string }> {
  const name = String(input.name ?? '').trim();
  if (!name || name.length > 120) return { ok: false, error: 'name: enter your name so the proposal can be recorded.' };
  const refund = parseMoneyToMinor(String(input.refund ?? ''), currency);
  if (refund === null || refund < 0) return { ok: false, error: 'refund: enter an amount of 0 or more.' };
  if (refund > depositPaidMinor) return { ok: false, error: 'refund: the refund cannot be more than the deposit paid.' };
  const work = parseMoneyToMinor(String(input.work ?? ''), currency);
  if (work === null || work < 0) return { ok: false, error: 'work completed: enter an amount of 0 or more.' };
  const expenses = parseMoneyToMinor(String(input.expenses ?? ''), currency);
  if (expenses === null || expenses < 0) return { ok: false, error: 'expenses: enter an amount of 0 or more.' };
  const message = String(input.message ?? '').trim();
  if (!message || message.length > 2000) return { ok: false, error: 'message: write a short message explaining the figure.' };
  return { ok: true, refundMinor: refund, workMinor: work, expensesMinor: expenses, message, name };
}

/** Raising a dispute: a reason from the set list, plus the raiser's side in their own words. */
export function parseDisputeForm(input: Record<string, unknown>): Result<{ reason: DisputeReason; statement: string; name: string }> {
  const schema = z.object({
    name: text(120, 1),
    reason: z.enum(['refund_amount', 'work_completed', 'expenses', 'balance_payment', 'quality_delivery', 'other']),
    statement: text(2000, 1)
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstError(parsed.error) };
  return { ok: true, ...parsed.data };
}
