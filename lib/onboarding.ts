// Onboarding: the 5 steps after sign-up. Pure validation helpers so the
// same rules run in the server action and in unit tests.
// Step 1 personal, Step 2 role, Step 3 business, Step 4 currency, Step 5 done.
import { isPaystackCurrency } from './money';

export const ONBOARDING_ROLES = [
  'Freelancer',
  'Independent service provider',
  'Small business owner',
  'Client',
  'Both client and service provider',
  'Other'
] as const;

export type OnboardingRole = (typeof ONBOARDING_ROLES)[number];

export const ONBOARDING_INDUSTRIES = [
  'Design',
  'Tailoring / fashion',
  'Photography',
  'Web / software',
  'Marketing',
  'Events',
  'Interior / construction',
  'Furniture / artisan',
  'Consulting',
  'Other'
] as const;

/** No country-based default. The user chooses a currency; USD is the fallback. */
export function defaultCurrencyFor(country: string, timezone: string): string {
  return 'USD';
}

export type Step1Input = { full_name: string; country: string; timezone: string };
export type Step2Input = { roles: string[] };
export type Step3Input = { business_name: string; industry: string; business_website: string };
export type Step4Input = { currency: string };

export function parseStep1(input: Record<string, unknown>): { ok: true; data: Step1Input } | { ok: false; error: string } {
  const full_name = String(input.full_name ?? '').trim();
  const country = String(input.country ?? '').trim();
  const timezone = String(input.timezone ?? '').trim();
  if (!full_name || full_name.length > 120) return { ok: false, error: 'Enter your full name.' };
  if (!country || country.length > 120) return { ok: false, error: 'Choose your country.' };
  if (!timezone) return { ok: false, error: 'Choose your time zone.' };
  return { ok: true, data: { full_name, country, timezone } };
}

export function parseStep2(input: Record<string, unknown>): { ok: true; data: Step2Input } | { ok: false; error: string } {
  const raw = input.roles;
  const roles = (Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []).map((r) => String(r).trim()).filter(Boolean);
  const valid = roles.filter((r) => (ONBOARDING_ROLES as readonly string[]).includes(r));
  if (valid.length === 0) return { ok: false, error: 'Choose at least one role. You can choose more than one.' };
  return { ok: true, data: { roles: valid } };
}

export function parseStep3(input: Record<string, unknown>): { ok: true; data: Step3Input } | { ok: false; error: string } {
  const business_name = String(input.business_name ?? '').trim();
  const industry = String(input.industry ?? '').trim();
  const business_website = String(input.business_website ?? '').trim();
  if (business_name.length > 120) return { ok: false, error: 'Business name must be 120 characters or fewer.' };
  if (business_website && (!/^https?:\/\/[^\s]+$/i.test(business_website) || business_website.length > 200)) {
    return { ok: false, error: 'The website must start with http:// or https://.' };
  }
  return { ok: true, data: { business_name, industry, business_website } };
}

export function parseStep4(input: Record<string, unknown>): { ok: true; data: Step4Input } | { ok: false; error: string } {
  // The onboarding form names this field default_currency; the agreement
  // form names it currency. Accept both.
  const raw = String(input.default_currency ?? input.currency ?? '').trim().toUpperCase();
  // The picker submits the code (NGN), but on some phones the full label
  // (NGN  Nigerian Naira  (₦)) arrives instead. Take the leading code.
  const match = raw.match(/^([A-Z]{3})\b/);
  const currency = match ? match[1] : raw;
  if (!/^[A-Z]{3}$/.test(currency)) return { ok: false, error: 'Choose your default currency.' };
  if (!isPaystackCurrency(currency)) return { ok: false, error: 'Choose a currency Paystack supports: NGN, USD, GHS, KES or ZAR.' };
  return { ok: true, data: { currency } };
}
