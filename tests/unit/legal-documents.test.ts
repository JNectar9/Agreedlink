import { describe, expect, it } from 'vitest';
import { COOKIES, LEGAL_VERSION, PRIVACY, TERMS, documentText, getLegalDocument, hasPlaceholders } from '@/lib/legal-documents';

describe('legal documents v1.0', () => {
  it('has the full draft structure: 21 Terms sections, 18 Privacy sections', () => {
    expect(LEGAL_VERSION).toBe('1.0');
    expect(TERMS.sections.length).toBe(21);
    expect(PRIVACY.sections.length).toBe(18);
    expect(COOKIES.sections.length).toBeGreaterThanOrEqual(5);
    expect(getLegalDocument('terms')).toBe(TERMS);
  });

  it('marks every placeholder clearly and invents no legal entity, address or registration', () => {
    for (const doc of [TERMS, PRIVACY, COOKIES]) {
      expect(hasPlaceholders(documentText(doc))).toBe(true);
    }
    expect(documentText(TERMS)).toContain('[VERIFIED LEGAL ENTITY NAME]');
    expect(documentText(PRIVACY)).toContain('[VERIFIED PRIVACY EMAIL]');
    expect(documentText(TERMS)).not.toMatch(/registration number: [A-Z0-9]{4,}/i);
  });

  it('states AgreedLink is not a law firm and does not claim compliance', () => {
    expect(documentText(TERMS)).toMatch(/not a law firm/i);
    expect(documentText(TERMS)).not.toMatch(/AgreedLink is compliant|certified|registered with the Data Protection Commission/i);
    expect(documentText(TERMS)).toContain('[VERIFIED GOVERNING LAW]');
  });

  it('keeps the naira subscription prices in the Terms', () => {
    expect(documentText(TERMS)).toContain('₦14,000');
    expect(documentText(TERMS)).toContain('₦36,000');
    expect(documentText(TERMS)).toContain('₦2,500');
  });
});
