import { timingSafeEqual } from 'node:crypto';

/**
 * Shared Bearer-token check for the cron endpoints (app/api/cron/*).
 * Same constant-time comparison pattern as lib/paystack.ts. The secret is
 * CRON_SECRET, set in Vercel env vars; it is never logged.
 */

/** True only when CRON_SECRET is set. Without it every cron endpoint refuses to run. */
export function cronSecretConfigured(): boolean {
  return Boolean(process.env.CRON_SECRET?.trim());
}

/** True only when CRON_SECRET is set and the Authorization header is `Bearer <secret>`. */
export function isValidCronRequest(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return false;
  const given = Buffer.from(header.slice('Bearer '.length).trim(), 'utf8');
  const expected = Buffer.from(secret, 'utf8');
  return expected.length === given.length && timingSafeEqual(expected, given);
}
