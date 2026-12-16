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
    expect(parseStep4({ currency: 'GHS' }).ok).toBe(true);
    expect(parseStep4({ currency: 'naira' }).ok).toBe(false);
  });
});
