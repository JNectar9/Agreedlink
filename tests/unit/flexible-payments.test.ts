// Flexible payments — settlement math, balance math, dispute flow, and the
// financial-terms form parsing. Pure functions only; no database.
import { describe, expect, it } from 'vitest';
import { parseAgreementForm, parseDisputeForm, parseSettlementProposal } from '@/lib/validation';
import {
  balanceDueState,
  balanceOutstanding,
  cancellationTermsLabel,
  depositMinorFor,
  financialTermsOf,
  generatePaymentTermsText,
  suggestedRefund
} from '@/lib/flexible-payments';
import { proofEventLabel } from '@/lib/proof-core';

describe('depositMinorFor', () => {
  it('takes 50% of 450,000', () => {
    expect(depositMinorFor(450000, 50)).toBe(225000);
  });

  it('rounds half up on odd totals', () => {
    expect(depositMinorFor(150001, 50)).toBe(75001);
  });

  it('takes 30% of 450,000', () => {
    expect(depositMinorFor(450000, 30)).toBe(135000);
  });

  it('100% is the whole total and 0% is no deposit', () => {
    expect(depositMinorFor(450000, 100)).toBe(450000);
    expect(depositMinorFor(450000, 0)).toBe(0);
  });

  it('deposit and balance add back to the total', () => {
    const total = 150001;
    const deposit = depositMinorFor(total, 50);
    expect(deposit + balanceOutstanding(total, deposit, 0)).toBe(total);
  });
});

describe('balanceOutstanding', () => {
  it('is the total less the deposit paid', () => {
    expect(balanceOutstanding(550000, 225000, 0)).toBe(325000);
  });

  it('is the total less deposit and balance paid', () => {
    expect(balanceOutstanding(550000, 225000, 325000)).toBe(0);
  });

  it('never goes below zero', () => {
    expect(balanceOutstanding(100, 200, 0)).toBe(0);
  });
});

describe('suggestedRefund', () => {
  it('is the deposit less work done less expenses', () => {
    expect(suggestedRefund(225000, 90000, 60000)).toBe(75000);
  });

  it('never goes below zero', () => {
    expect(suggestedRefund(225000, 200000, 60000)).toBe(0);
  });

  it('is the whole deposit when nothing was done', () => {
    expect(suggestedRefund(225000, 0, 0)).toBe(225000);
  });
});

describe('balanceDueState', () => {
  const base = {
    totalMinor: 550000,
    depositPaidMinor: 225000,
    balancePaidMinor: 0,
    trigger: 'on_completion' as const,
    dueDate: null,
    deliveryDate: '2027-01-14'
  };

  it('is not due on completion while work is still in progress', () => {
    const state = balanceDueState({ ...base, status: 'approved' });
    expect(state.due).toBe(false);
    expect(state.outstandingMinor).toBe(325000);
    expect(state.label).toBe('Due on completion');
  });

  it('is due on completion once the work is marked completed', () => {
    expect(balanceDueState({ ...base, status: 'completed' }).due).toBe(true);
  });

  it('is due on delivery only once the delivery date is reached', () => {
    const onDelivery = { ...base, trigger: 'on_delivery' as const };
    expect(balanceDueState({ ...onDelivery, status: 'approved', today: '2027-01-13' }).due).toBe(false);
    expect(balanceDueState({ ...onDelivery, status: 'approved', today: '2027-01-14' }).due).toBe(true);
  });

  it('is due on a set date only once that date is reached', () => {
    const onDate = { ...base, trigger: 'on_date' as const, dueDate: '2027-01-15' };
    expect(balanceDueState({ ...onDate, status: 'approved', today: '2027-01-14' }).due).toBe(false);
    expect(balanceDueState({ ...onDate, status: 'approved', today: '2027-01-15' }).due).toBe(true);
  });

  it('is never due on a cancelled agreement', () => {
    expect(balanceDueState({ ...base, status: 'cancelled' }).due).toBe(false);
  });

  it('is paid in full when nothing is owed', () => {
    const state = balanceDueState({ ...base, status: 'completed', balancePaidMinor: 325000 });
    expect(state.due).toBe(false);
    expect(state.outstandingMinor).toBe(0);
    expect(state.label).toBe('Paid in full');
  });
});

describe('financialTermsOf', () => {
  it('reads the defaults for terms written before these fields existed', () => {
    expect(financialTermsOf(null)).toEqual({
      depositPercent: 50,
      balanceDueTrigger: 'on_completion',
      balanceDueDate: null,
      cancellationTerms: 'fair_settlement',
      cancellationTermsText: ''
    });
    expect(financialTermsOf({})).toEqual({
      depositPercent: 50,
      balanceDueTrigger: 'on_completion',
      balanceDueDate: null,
      cancellationTerms: 'fair_settlement',
      cancellationTermsText: ''
    });
  });

  it('reads the stored terms, and falls back on bad values', () => {
    expect(financialTermsOf({ deposit_percent: 30, balance_due_trigger: 'on_date', balance_due_date: '2027-01-15', cancellation_terms: 'custom', cancellation_terms_text: 'Half back.' })).toEqual({
      depositPercent: 30,
      balanceDueTrigger: 'on_date',
      balanceDueDate: '2027-01-15',
      cancellationTerms: 'custom',
      cancellationTermsText: 'Half back.'
    });
    expect(financialTermsOf({ deposit_percent: 150 })).toMatchObject({ depositPercent: 50 });
  });
});

describe('cancellationTermsLabel', () => {
  it('labels each set of terms in one line', () => {
    expect(cancellationTermsLabel({ depositPercent: 50, balanceDueTrigger: 'on_completion', balanceDueDate: null, cancellationTerms: 'fair_settlement', cancellationTermsText: '' })).toContain('Fair settlement');
    expect(cancellationTermsLabel({ depositPercent: 50, balanceDueTrigger: 'on_completion', balanceDueDate: null, cancellationTerms: 'full_refund_before_work', cancellationTermsText: '' })).toBe('Full refund before work starts');
    expect(cancellationTermsLabel({ depositPercent: 50, balanceDueTrigger: 'on_completion', balanceDueDate: null, cancellationTerms: 'custom', cancellationTermsText: 'Half back.' })).toBe('Half back.');
  });
});

describe('parseAgreementForm financial terms', () => {
  const baseForm = {
    project_name: 'Website design',
    client_name: 'Ada Lovelace',
    description: 'Design a website',
    deliverables: 'Homepage',
    delivery_date: '2027-01-31',
    currency: 'NGN',
    amount: '4500.00',
    included_revisions: '2',
    additional_work_pricing: 'quote_first'
  };

  it('defaults to 50% deposit, due on completion, fair settlement', () => {
    const parsed = parseAgreementForm(baseForm);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.terms.deposit_percent).toBe(50);
    expect(parsed.terms.balance_due_trigger).toBe('on_completion');
    expect(parsed.terms.balance_due_date).toBeNull();
    expect(parsed.terms.cancellation_terms).toBe('fair_settlement');
    expect(parsed.terms.cancellation_terms_text).toBe('');
  });

  it('keeps the chosen terms', () => {
    const parsed = parseAgreementForm({ ...baseForm, deposit_percent: '30', balance_due_trigger: 'on_date', balance_due_date: '2027-01-15', cancellation_terms: 'custom', cancellation_terms_text: 'Half back.' });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.terms.deposit_percent).toBe(30);
    expect(parsed.terms.balance_due_trigger).toBe('on_date');
    expect(parsed.terms.balance_due_date).toBe('2027-01-15');
    expect(parsed.terms.cancellation_terms).toBe('custom');
  });

  it('refuses a set date with no date, and custom terms with no text', () => {
    expect(parseAgreementForm({ ...baseForm, balance_due_trigger: 'on_date' })).toMatchObject({ ok: false });
    const noDate = parseAgreementForm({ ...baseForm, balance_due_trigger: 'on_date' });
    if (!noDate.ok) expect(noDate.error).toContain('balance due date');
    const noText = parseAgreementForm({ ...baseForm, cancellation_terms: 'custom' });
    if (!noText.ok) expect(noText.error).toContain('cancellation terms');
  });

  it('refuses a deposit percent above 100', () => {
    const parsed = parseAgreementForm({ ...baseForm, deposit_percent: '101' });
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain('deposit percent');
  });
});

describe('parseSettlementProposal', () => {
  const base = { name: 'Michael Johnson', refund: '750.00', work: '900.00', expenses: '600.00', message: 'Materials are bought and 20% of the work is done.' };

  it('parses the figure into minor units', () => {
    const parsed = parseSettlementProposal(base, 'NGN', 225000);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.refundMinor).toBe(75000);
    expect(parsed.workMinor).toBe(90000);
    expect(parsed.expensesMinor).toBe(60000);
  });

  it('refuses a refund above the deposit paid', () => {
    const parsed = parseSettlementProposal({ ...base, refund: '3000.00' }, 'NGN', 225000);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain('refund');
  });

  it('refuses negative work and a missing message', () => {
    expect(parseSettlementProposal({ ...base, work: '-1.00' }, 'NGN', 225000).ok).toBe(false);
    expect(parseSettlementProposal({ ...base, message: '' }, 'NGN', 225000).ok).toBe(false);
  });
});

describe('generatePaymentTermsText', () => {
  const base = {
    totalMinor: 55000000,
    currency: 'NGN',
    depositPercent: 50,
    balanceDueTrigger: 'on_completion' as const,
    balanceDueDate: null,
    cancellationTerms: 'fair_settlement' as const,
    cancellationTermsText: ''
  };

  it('builds the paragraph from the agreed numbers — 50% of ₦550,000 due on completion', () => {
    expect(generatePaymentTermsText(base)).toBe(
      'A 50% deposit of ₦275,000.00 is due now. The remaining ₦275,000.00 is due on completion. If the agreement is cancelled after work starts, the refund is agreed between both sides based on the work done and expenses.'
    );
  });

  it('puts the date in for an on-date trigger', () => {
    expect(generatePaymentTermsText({ ...base, balanceDueTrigger: 'on_date', balanceDueDate: '2026-12-20' })).toContain(
      'The remaining ₦275,000.00 is due on December 20, 2026.'
    );
    expect(generatePaymentTermsText({ ...base, balanceDueTrigger: 'on_delivery' })).toContain('is due on delivery.');
  });

  it('takes 30% of ₦100,000', () => {
    expect(generatePaymentTermsText({ ...base, totalMinor: 10000000, depositPercent: 30 })).toBe(
      'A 30% deposit of ₦30,000.00 is due now. The remaining ₦70,000.00 is due on completion. If the agreement is cancelled after work starts, the refund is agreed between both sides based on the work done and expenses.'
    );
  });

  it('covers a full upfront payment and the other cancellation terms', () => {
    expect(generatePaymentTermsText({ ...base, depositPercent: 100 })).toContain('The full amount of ₦550,000.00 is due now, before work begins.');
    expect(generatePaymentTermsText({ ...base, depositPercent: 0 })).toContain('No deposit. The full amount of ₦550,000.00 is due on completion.');
    expect(generatePaymentTermsText({ ...base, cancellationTerms: 'full_refund_before_work' })).toContain(
      'If the agreement is cancelled before work starts, the deposit is refunded in full.'
    );
    expect(generatePaymentTermsText({ ...base, cancellationTerms: 'deposit_covers_work' })).toContain(
      'If the agreement is cancelled, the deposit covers the work done and materials used.'
    );
    expect(generatePaymentTermsText({ ...base, cancellationTerms: 'custom', cancellationTermsText: 'We split any loss evenly.' })).toContain(
      'We split any loss evenly.'
    );
  });
});

describe('parseDisputeForm', () => {
  it('accepts a reason and a statement in the raiser’s own words', () => {
    const parsed = parseDisputeForm({ name: 'Michael Johnson', reason: 'refund_amount', statement: 'The work is half done, so half back is fair.' });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.reason).toBe('refund_amount');
  });

  it('refuses an unknown reason and an empty statement', () => {
    expect(parseDisputeForm({ name: 'Michael Johnson', reason: 'nope', statement: 'x' }).ok).toBe(false);
    expect(parseDisputeForm({ name: 'Michael Johnson', reason: 'expenses', statement: '' }).ok).toBe(false);
  });
});

describe('proof labels for the new events', () => {
  it('labels balance, settlement and dispute events', () => {
    expect(proofEventLabel('balance_paid')).toBe('Balance paid');
    expect(proofEventLabel('settlement_proposed')).toBe('Settlement proposed');
    expect(proofEventLabel('settlement_agreed')).toBe('Settlement agreed');
    expect(proofEventLabel('settlement_rejected')).toBe('Settlement rejected');
    expect(proofEventLabel('cancellation_requested')).toBe('Cancellation requested');
    expect(proofEventLabel('dispute_raised')).toBe('Dispute raised');
    expect(proofEventLabel('dispute_resolved')).toBe('Dispute resolved');
  });
});
