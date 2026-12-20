import { describe, expect, it } from 'vitest';
import { defaultCurrencyFor, parseStep1, parseStep2, parseStep3, parseStep4 } from '@/lib/onboarding';

describe('onboarding', () => {
  it('defaults everyone to USD; the user chooses their own currency', () => {
    expect(defaultCurrencyFor('Kenya', 'Africa/Nairobi')).toBe('USD');
    expect(defaultCurrencyFor('', 'UTC')).toBe('USD');
    expect(defaultCurrencyFor('India', 'Asia/Kolkata')).toBe('USD');
  });

  it('step 1 needs a name, country and time zone', () => {
    expect(parseStep1({ full_name: 'Ada', country: 'Kenya', timezone: 'Africa/Nairobi' }).ok).toBe(true);
    expect(parseStep1({ full_name: '', country: 'Kenya', timezone: 'Africa/Nairobi' }).ok).toBe(false);
    expect(parseStep1({ full_name: 'Ada', country: '', timezone: 'Africa/Nairobi' }).ok).toBe(false);
  });

  it('step 2 needs at least one valid role and allows several', () => {
    const r = parseStep2({ roles: ['Freelancer', 'Client'] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.roles).toEqual(['Freelancer', 'Client']);
    expect(parseStep2({ roles: [] }).ok).toBe(false);
    expect(parseStep2({ roles: ['Not a role'] }).ok).toBe(false);
  });

  it('step 3 allows an empty business name and rejects a bad website', () => {
    expect(parseStep3({ business_name: '', industry: 'Design', business_website: '' }).ok).toBe(true);
    expect(parseStep3({ business_name: '', industry: '', business_website: 'not-a-url' }).ok).toBe(false);
  });

  it('step 4 needs a three-letter currency code', () => {
    // The onboarding form names this field default_currency (page.tsx);
    // the test must use the real form field name, or it hides a mismatch.
    expect(parseStep4({ default_currency: 'NGN' }).ok).toBe(true);
    expect(parseStep4({ default_currency: 'NGN  Nigerian Naira  (₦)' }).ok).toBe(true);
    expect(parseStep4({ default_currency: 'naira' }).ok).toBe(false);
    expect(parseStep4({ default_currency: '' }).ok).toBe(false);
    // Legacy agreement-form name still accepted.
    expect(parseStep4({ currency: 'USD' }).ok).toBe(true);
    expect(parseStep4({ currency: 'GHS' }).ok).toBe(false);
  });

  it('step 4 accepts only currencies Paystack can charge in', () => {
    for (const code of ['NGN', 'USD']) {
      expect(parseStep4({ default_currency: code }).ok, code).toBe(true);
    }
    for (const code of ['GBP', 'EUR', 'GHS', 'KES', 'ZAR', 'CAD', 'AUD', 'INR']) {
      expect(parseStep4({ default_currency: code }).ok, code).toBe(false);
    }
  });
});
