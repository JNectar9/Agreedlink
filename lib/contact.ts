import { z } from 'zod';
import type { Result } from './validation';
import { SUPPORT_CATEGORIES, isSupportCategory } from './support';

const contactSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name.').max(100),
  email: z.string().trim().email('Enter a valid email address.').max(254),
  phone: z.string().trim().max(20).optional().default(''),
  category: z.string().trim().default('general'),
  subject: z.string().trim().min(2, 'Add a short subject.').max(150),
  message: z.string().trim().min(10, 'Write at least 10 characters.').max(3000)
});

export type ContactInput = z.infer<typeof contactSchema>;

export function parseContactForm(input: Record<string, unknown>): Result<{ data: ContactInput }> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: `${String(issue.path[0] ?? 'form').replace(/_/g, ' ')}: ${issue.message}` };
  }
  if (!isSupportCategory(parsed.data.category)) {
    return { ok: false, error: 'category: Choose an inquiry category.' };
  }
  // Phone is optional, but when given it must be international with a
  // country code, e.g. +234 802 986 4569, so staff can reply on WhatsApp.
  // Spaces and dashes are stripped first, and the number is stored clean.
  const phone = parsed.data.phone.replace(/[\s-]/g, '');
  if (phone !== '' && !/^\+[1-9][0-9]{6,14}$/.test(phone)) {
    return { ok: false, error: 'phone: Enter a valid phone number with country code, e.g. +234 802 986 4569, or leave it blank.' };
  }
  return { ok: true, data: { ...parsed.data, phone } };
}

export { SUPPORT_CATEGORIES };

/**
 * Cheap spam signals. A hidden field must stay empty (bots fill every field) and the form must
 * have been open for at least 3 seconds and less than a day. These checks are only a first filter;
 * the database also limits messages per email and per hour.
 */
export function checkSpamSignals(input: Record<string, unknown>, now: number): { ok: boolean } {
  if (typeof input.company_site === 'string' && input.company_site.trim() !== '') return { ok: false };
  const opened = Number(input.ts);
  if (!Number.isFinite(opened)) return { ok: false };
  const age = now - opened;
  return { ok: age >= 3000 && age <= 24 * 60 * 60 * 1000 };
}
