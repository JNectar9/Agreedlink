import 'server-only';

/**
 * WhatsApp Business Cloud API sender — server-side only.
 *
 * The access token (WHATSAPP_ACCESS_TOKEN) lives in Vercel env vars and is never
 * logged, never returned to the browser, and never stored in the database.
 * Nothing in this file may be imported by a Client Component.
 *
 * Template names must match the templates created in Meta Business Suite and the
 * `template` values queued in public.whatsapp_outbox (migration 20261116).
 * Every template takes one body parameter, {{1}}, which carries the message text.
 */

/** The AgreedLink WhatsApp templates, with a one-line description each. */
export const WHATSAPP_TEMPLATES = {
  agreedlink_progress_update: 'A work-progress update was posted on an agreement.',
  agreedlink_deadline_reminder: 'A reminder that an agreement deadline is coming up.',
  agreedlink_balance_due: 'A reminder that the balance on an agreement is due.',
  agreedlink_deposit_received: 'Confirmation that a client deposit was received.',
  agreedlink_affiliate_click: 'A new click on an affiliate referral link.',
  agreedlink_affiliate_signup: 'A new signup through an affiliate referral link.',
  agreedlink_affiliate_payment: 'A commission was earned from an affiliate referral payment.',
  agreedlink_platform_update: 'An announcement from AgreedLink to all users.',
  // A 6-digit code that proves an approval. The code itself is the template body
  // parameter ({{1}}). Jacob must create this template in Meta Business Suite
  // before WhatsApp codes can be sent.
  agreedlink_verification_code: 'A 6-digit code that proves an approval. The code itself is the template body parameter.',
  // A change proposal sent on WhatsApp, with the new total and a link to the
  // full proposal. The whole message is the template body parameter ({{1}}).
  agreedlink_change_proposal: 'A proposed change to an agreement, with the new total and a link to review it.',
  // Confirmation that a change was approved on WhatsApp. The whole message is
  // the template body parameter ({{1}}).
  agreedlink_change_approved: 'Confirmation that a change was approved on WhatsApp, with the new total.',
  // Confirmation that a balance was paid. The whole message is the template body parameter ({{1}}).
  agreedlink_balance_paid: 'Confirmation that the balance on an agreement was paid, with the amount.',
  // A settlement proposal sent on WhatsApp, with the refund figure and a link to review it.
  agreedlink_settlement_proposed: 'A proposed settlement on a cancelled agreement, with the refund figure and a link to review it.',
  // Confirmation that a settlement was agreed on WhatsApp, with the refund figure.
  agreedlink_settlement_agreed: 'Confirmation that a settlement was agreed, with the refund figure.',
  // A dispute was raised on an agreement, with the reason and a link to the agreement.
  agreedlink_dispute_raised: 'A dispute was raised on an agreement, with the reason and a link to review it.'
} as const;

export type WhatsAppTemplate = keyof typeof WHATSAPP_TEMPLATES;

export function isWhatsAppTemplate(value: string): value is WhatsAppTemplate {
  return Object.prototype.hasOwnProperty.call(WHATSAPP_TEMPLATES, value);
}

/** The WhatsApp columns of the single subscription_config row (migration 20261116). */
export type WhatsAppConfigRow = {
  whatsapp_enabled?: boolean | null;
  whatsapp_phone_number_id?: string | null;
};

/**
 * The config-side check, on its own: WhatsApp is switched on in the database AND a
 * sender phone number id is stored there. Env vars alone are never enough.
 */
export function whatsappEnabledInConfig(config: WhatsAppConfigRow | null | undefined): boolean {
  return config?.whatsapp_enabled === true && Boolean(config?.whatsapp_phone_number_id?.trim());
}

/**
 * Sender phone number id: the one stored in subscription_config wins; the
 * WHATSAPP_PHONE_NUMBER_ID env var is the fallback.
 */
export function whatsappPhoneNumberId(config?: WhatsAppConfigRow | null): string | null {
  return config?.whatsapp_phone_number_id?.trim() || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
}

/**
 * True only when the access token AND a sender phone number id are present AND
 * WhatsApp is switched on in subscription_config. Pass the config row read from
 * the database; without it this is always false.
 */
export function whatsappConfigured(config: WhatsAppConfigRow | null | undefined): boolean {
  if (!process.env.WHATSAPP_ACCESS_TOKEN?.trim()) return false;
  if (!whatsappEnabledInConfig(config)) return false;
  return whatsappPhoneNumberId(config) !== null;
}

export type WhatsAppSendResult = { ok: true; messageId: string } | { ok: false; error: string; timeout?: boolean };

const GRAPH_VERSION = 'v20.0';
const SEND_TIMEOUT_MS = 15_000;

/**
 * Sends one free-form text message through the WhatsApp Business Cloud API.
 * Only works inside the 24-hour window after the customer last messaged
 * (Meta rejects it outside the window). Use it for short replies inside an
 * active conversation — a wrong-code note, a link to the full proposal, a
 * thank-you. Anything that must arrive any time goes through a template.
 * Same timeout rule as templates: a timeout is never a definite failure.
 */
export async function sendWhatsAppText(
  phone: string,
  text: string,
  phoneNumberIdOverride?: string
): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = phoneNumberIdOverride?.trim() || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return { ok: false, error: 'WhatsApp is not connected.' };
  const to = phone.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(to)) return { ok: false, error: 'Invalid WhatsApp number.' };
  const body = text.trim().slice(0, 4000);
  if (!body) return { ok: false, error: 'Empty message.' };
  return postWhatsAppMessage(phoneNumberId, token, {
    messaging_product: 'whatsapp',
    to,
    type: 'text',
    text: { preview_url: false, body }
  });
}

export type WhatsAppButton = { id: string; title: string };

/**
 * Sends an interactive message with up to 3 reply buttons (e.g. Approve
 * change / See details / Reject). The customer taps one and WhatsApp sends
 * the button id back to the webhook. Only works inside the 24-hour window
 * after the customer last messaged — outside it Meta rejects the send and
 * the caller falls back to a template message. Button titles are at most
 * 20 characters and ids at most 256 characters (Meta limits).
 */
export async function sendWhatsAppInteractive(
  phone: string,
  body: string,
  buttons: WhatsAppButton[],
  phoneNumberIdOverride?: string
): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = phoneNumberIdOverride?.trim() || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return { ok: false, error: 'WhatsApp is not connected.' };
  const to = phone.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(to)) return { ok: false, error: 'Invalid WhatsApp number.' };
  const text = body.trim().slice(0, 1024);
  if (!text) return { ok: false, error: 'Empty message.' };
  const clean = buttons
    .slice(0, 3)
    .map((b) => ({ type: 'reply', reply: { id: String(b.id).slice(0, 256), title: String(b.title).slice(0, 20) } }));
  if (clean.length === 0) return { ok: false, error: 'No buttons.' };
  return postWhatsAppMessage(phoneNumberId, token, {
    messaging_product: 'whatsapp',
    to,
    type: 'interactive',
    interactive: { type: 'button', body: { text }, action: { buttons: clean } }
  });
}

/** One POST to the WhatsApp Cloud API, with the same timeout rule as templates. */
async function postWhatsAppMessage(
  phoneNumberId: string,
  token: string,
  payload: Record<string, unknown>
): Promise<WhatsAppSendResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: { message?: string } } | null;
    if (!res.ok) {
      const detail = data?.error?.message?.slice(0, 300) || `WhatsApp returned ${res.status}.`;
      return { ok: false, error: detail };
    }
    const messageId = data?.messages?.[0]?.id;
    if (!messageId) return { ok: false, error: 'WhatsApp accepted the message but returned no message id.' };
    return { ok: true, messageId };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'WhatsApp request timed out.', timeout: true };
    }
    return { ok: false, error: 'Could not reach WhatsApp.', timeout: true };
  } finally {
    clearTimeout(timer);
  }
}
/**
 * Sends one template message through the WhatsApp Business Cloud API.
 * `phone` is the recipient in international format (e.g. +234...); `body` is the
 * message text, sent as the template's single {{1}} body parameter.
 * Returns a timeout flag (never mark the outbox row failed on a timeout — Meta may
 * still deliver it). The token is never logged.
 */
export async function sendWhatsAppTemplate(
  phone: string,
  template: WhatsAppTemplate,
  body: string,
  phoneNumberIdOverride?: string
): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = phoneNumberIdOverride?.trim() || process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return { ok: false, error: 'WhatsApp is not connected.' };
  const to = phone.replace(/\D/g, '');
  if (!/^[1-9]\d{7,14}$/.test(to)) return { ok: false, error: 'Invalid WhatsApp number.' };

  const text = body.trim();
  const payload: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    to,
    type: 'template',
    template: {
      name: template,
      language: { code: 'en' },
      ...(text ? { components: [{ type: 'body', parameters: [{ type: 'text', text }] }] } : {})
    }
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const data = (await res.json().catch(() => null)) as { messages?: { id?: string }[]; error?: { message?: string } } | null;
    if (!res.ok) {
      const detail = data?.error?.message?.slice(0, 300) || `WhatsApp returned ${res.status}.`;
      return { ok: false, error: detail };
    }
    const messageId = data?.messages?.[0]?.id;
    if (!messageId) return { ok: false, error: 'WhatsApp accepted the message but returned no message id.' };
    return { ok: true, messageId };
  } catch (err) {
    // A network failure is treated like a timeout: retryable, never a definite
    // failure — the message may still have been accepted by Meta.
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, error: 'WhatsApp request timed out.', timeout: true };
    }
    return { ok: false, error: 'Could not reach WhatsApp.', timeout: true };
  } finally {
    clearTimeout(timer);
  }
}
