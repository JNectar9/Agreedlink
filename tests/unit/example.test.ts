import { describe, expect, it } from 'vitest';
import { EXAMPLE_AGREEMENTS } from '@/lib/plans';

describe('homepage examples (Option B: Naira / Dollar only)', () => {
  it('has exactly two examples, Naira first and Dollar second', () => {
    expect(EXAMPLE_AGREEMENTS.map((e) => e.currency)).toEqual(['NGN', 'USD']);
  });

  it('shows the Naira example: Wedding outfit, ₦450,000', () => {
    const ex = EXAMPLE_AGREEMENTS[0];
    expect(ex.project).toBe('Wedding outfit');
    expect(ex.currencyName).toBe('Naira');
    expect(ex.price).toBe('₦450,000');
    expect(ex.deposit).toBe('₦225,000');
    expect(ex.balance).toBe('₦225,000');
    expect(ex.revisions).toBe('2');
    expect(ex.change).toBe('+₦100,000');
    expect(ex.newTotal).toBe('₦550,000');
  });

  it('shows the Dollar example: a different project, Logo + website, $1,000', () => {
    const ex = EXAMPLE_AGREEMENTS[1];
    expect(ex.project).toBe('Logo + website');
    expect(ex.currencyName).toBe('Dollar');
    expect(ex.price).toBe('$1,000');
    expect(ex.deposit).toBe('$500');
    expect(ex.balance).toBe('$500');
    expect(ex.revisions).toBe('2');
    expect(ex.change).toBe('+$200');
    expect(ex.newTotal).toBe('$1,200');
  });

  it('never mentions a removed currency or country in the examples', () => {
    const text = JSON.stringify(EXAMPLE_AGREEMENTS);
    for (const banned of ['GBP', 'GHS', 'KES', 'ZAR', '£', 'KSh', 'UK', 'Kenya', 'Ghana', 'Nigeria']) {
      expect(text).not.toContain(banned);
    }
  });
});
