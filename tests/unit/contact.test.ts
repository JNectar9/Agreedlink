import { describe, expect, it } from 'vitest';
import { checkSpamSignals, parseContactForm } from '@/lib/contact';

const valid = { name: 'Ada', email: 'ada@example.com', category: 'general', subject: 'Help with my agreement', message: 'Hello, I have a question.' };

describe('parseContactForm', () => {
  it('accepts a valid message', () => {
    expect(parseContactForm(valid).ok).toBe(true);
  });

  it('accepts a valid WhatsApp number, and rejects one without a country code or with bad characters', () => {
    expect(parseContactForm({ ...valid, phone: '+234 802 986 4569' }).ok).toBe(true);
    expect(parseContactForm({ ...valid, phone: '08029864569' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, phone: '+23480abc' }).ok).toBe(false);
  });

  it('rejects missing, short, or malformed fields', () => {
    expect(parseContactForm({ ...valid, name: '  ' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, email: 'nope' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, subject: 'x' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, category: 'not-a-category' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, message: 'short' }).ok).toBe(false);
    expect(parseContactForm({ ...valid, message: 'x'.repeat(3001) }).ok).toBe(false);
  });
});

describe('checkSpamSignals', () => {
  const now = 1_000_000_000_000;

  it('accepts a form that was open for a normal time with an empty hidden field', () => {
    expect(checkSpamSignals({ ts: String(now - 10_000), company_site: '' }, now).ok).toBe(true);
  });

  it('rejects a filled hidden field, an instant submit, a stale form, or a bad timestamp', () => {
    expect(checkSpamSignals({ ts: String(now - 10_000), company_site: 'http://spam' }, now).ok).toBe(false);
    expect(checkSpamSignals({ ts: String(now - 500), company_site: '' }, now).ok).toBe(false);
    expect(checkSpamSignals({ ts: String(now - 3 * 24 * 3600 * 1000), company_site: '' }, now).ok).toBe(false);
    expect(checkSpamSignals({ ts: 'abc', company_site: '' }, now).ok).toBe(false);
  });
});
