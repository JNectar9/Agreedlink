// WhatsApp inbound webhook — pure functions only: parsing Meta's webhook
// payload, verifying its signature, button ids, and the message copy.
// No database, no environment, no server-only imports, so this file is
// unit-tested directly.
//
// The flow: the customer taps a button or replies in WhatsApp, Meta POSTs the
// message to /api/whatsapp/webhook, and the server acts on it. WhatsApp only
// carries the messages — every record still lives in AgreedLink.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { formatDeltaMinor, formatMinorSafe } from '@/lib/money';
import { formatPlainDate } from '@/lib/time';

export type InboundKind = 'text' | 'button_reply' | 'unsupported';

export type InboundMessage = {
  /** Meta's message id (wamid...). The webhook dedupes on this. */
  messageId: string;
  /** Sender's number, digits only. */
  from: string;
  /** WhatsApp profile name, if Meta sent one. */
  profileName: string | null;
  kind: InboundKind;
  /** Text body, or '' when there is none. */
  text: string;
  /** Button reply id (al_approve:<changeId> etc.), or null. */
  buttonId: string | null;
  /** Button title as shown to the customer, or null. */
  buttonTitle: string | null;
};

type RawMessage = {
  id?: unknown;
  from?: unknown;
  type?: unknown;
  text?: { body?: unknown };
  interactive?: { type?: unknown; button_reply?: { id?: unknown; title?: unknown } };
};

/**
 * Pull the first incoming message out of a WhatsApp webhook payload.
 * Returns null for anything that is not a customer message: status updates,
 * other objects, malformed payloads. Never throws.
 */
export function parseWhatsAppInbound(payload: unknown): InboundMessage | null {
  try {
    const root = payload as { object?: unknown; entry?: unknown };
    if (!root || typeof root !== 'object' || root.object !== 'whatsapp_business_account') return null;
    const entries = Array.isArray(root.entry) ? root.entry : [];
    for (const entry of entries) {
      const changes = Array.isArray((entry as { changes?: unknown }).changes)
        ? ((entry as { changes: unknown[] }).changes as { value?: unknown }[])
        : [];
      for (const change of changes) {
        const value = (change?.value ?? null) as { messages?: unknown; contacts?: unknown } | null;
        if (!value || typeof value !== 'object') continue;
        const messages = Array.isArray(value.messages) ? (value.messages as RawMessage[]) : [];
        if (messages.length === 0) continue; // status update, not a message
        const msg = messages[0];
        const messageId = typeof msg.id === 'string' ? msg.id : '';
        const from = typeof msg.from === 'string' ? msg.from.replace(/\D/g, '') : '';
        if (!messageId || !from) continue;
        const contacts = Array.isArray(value.contacts) ? (value.contacts as { profile?: { name?: unknown }; wa_id?: unknown }[]) : [];
        const profileName = typeof contacts[0]?.profile?.name === 'string' ? (contacts[0].profile!.name as string) : null;
        if (msg.type === 'text') {
          const text = typeof msg.text?.body === 'string' ? msg.text.body : '';
          return { messageId, from, profileName, kind: 'text', text, buttonId: null, buttonTitle: null };
        }
        if (msg.type === 'interactive' && msg.interactive?.type === 'button_reply') {
          const reply = msg.interactive.button_reply ?? {};
          const buttonId = typeof reply.id === 'string' ? reply.id : null;
          const buttonTitle = typeof reply.title === 'string' ? reply.title : null;
          return { messageId, from, profileName, kind: 'button_reply', text: '', buttonId, buttonTitle };
        }
        return { messageId, from, profileName, kind: 'unsupported', text: '', buttonId: null, buttonTitle: null };
      }
    }
    return null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- buttons
export type ButtonAction = 'approve' | 'details' | 'reject';

const BUTTON_PREFIX = 'al_';

/** Button id sent with a proposal: al_approve:<changeId> etc. */
export function buildButtonId(action: ButtonAction, changeId: string): string {
  return `${BUTTON_PREFIX}${action}:${changeId}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Turn a tapped button id back into its action and change id. */
export function parseButtonAction(buttonId: string | null): { action: ButtonAction; changeId: string } | null {
  if (!buttonId || !buttonId.startsWith(BUTTON_PREFIX)) return null;
  const rest = buttonId.slice(BUTTON_PREFIX.length);
  const sep = rest.indexOf(':');
  if (sep < 0) return null;
  const action = rest.slice(0, sep);
  const changeId = rest.slice(sep + 1);
  if ((action === 'approve' || action === 'details' || action === 'reject') && UUID.test(changeId)) {
    return { action: action as ButtonAction, changeId };
  }
  return null;
}

// ---------------------------------------------------------------- codes
/**
 * A code reply is exactly 6 digits and nothing else — the same rule as the
 * code box on the agreement page. Anything else is a message, never a code:
 * a change request that happens to contain a number must not be mistaken
 * for a code.
 */
export function extractCode(text: string): string | null {
  const trimmed = text.trim();
  return /^\d{6}$/.test(trimmed) ? trimmed : null;
}

// ---------------------------------------------------------------- signature
/**
 * Meta signs every webhook POST with X-Hub-Signature-256:
 * sha256=<hmac-sha256 of the raw body with the app secret>.
 * Returns false when the header is missing or malformed. Compare in
 * constant time so a wrong signature leaks nothing about the right one.
 */
export function verifyWhatsAppSignature(raw: string | Buffer, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', appSecret).update(raw).digest('hex');
  const given = signatureHeader.slice('sha256='.length);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(given, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- message copy
// Short wording, naira first. No country is ever named. The proof line is
// the same honest label as the PDF: proof of approval, not a legal signature.

export function buildChangeProposalBody(p: {
  creator: string;
  project: string;
  description: string;
  currency: string;
  currentMinor: number;
  newMinor: number;
  deltaMinor: number;
  currentDate: string;
  newDate: string;
  url: string;
}): string {
  return [
    `${p.creator} proposed a change to "${p.project}":`,
    p.description,
    ``,
    `Total: ${formatMinorSafe(p.currentMinor, p.currency)} to ${formatMinorSafe(p.newMinor, p.currency)} (${formatDeltaMinor(p.deltaMinor, p.currency)})`,
    `Deadline: ${formatPlainDate(p.currentDate)}${p.currentDate === p.newDate ? ' (unchanged)' : ` to ${formatPlainDate(p.newDate)}`}`,
    ``,
    `Tap Approve change below, or See details to review the full proposal. Nothing changes until you decide.`,
    p.url
  ].join('\n');
}

/** Interactive proposal text (1024 characters max on Meta's side). */
export function buildChangeProposalInteractiveBody(p: {
  creator: string;
  project: string;
  description: string;
  currency: string;
  currentMinor: number;
  newMinor: number;
  deltaMinor: number;
}): string {
  return [
    `${p.creator} proposed a change to "${p.project}":`,
    p.description,
    ``,
    `Total: ${formatMinorSafe(p.currentMinor, p.currency)} to ${formatMinorSafe(p.newMinor, p.currency)} (${formatDeltaMinor(p.deltaMinor, p.currency)})`,
    ``,
    `Tap Approve change, or See details to review the full proposal.`
  ].join('\n');
}

export function buildChangeApprovedBody(p: {
  project: string;
  currency: string;
  newMinor: number;
  revisionsUsed: number;
  revisionsIncluded: number;
}): string {
  const left = Math.max(0, p.revisionsIncluded - p.revisionsUsed);
  return [
    `Change approved for "${p.project}".`,
    ``,
    `New total: ${formatMinorSafe(p.newMinor, p.currency)}.`,
    `Revisions: ${p.revisionsUsed} of ${p.revisionsIncluded} used (${left} left).`,
    `The approval is locked in AgreedLink with a fingerprint.`
  ].join('\n');
}

export function buildChangeRejectedBody(p: { project: string }): string {
  return `Change rejected for "${p.project}". The current terms stay in place. Nothing was charged.`;
}

export function buildDepositReceivedBody(p: {
  project: string;
  currency: string;
  paidMinor: number;
  balanceMinor: number;
}): string {
  return [
    `Deposit received for "${p.project}": ${formatMinorSafe(p.paidMinor, p.currency)}.`,
    p.balanceMinor > 0
      ? `Balance left: ${formatMinorSafe(p.balanceMinor, p.currency)}, due on delivery.`
      : `Paid in full. Nothing left to pay.`,
    `Work can now start.`
  ].join('\n');
}

export function buildCodeSentText(p: { project: string; currency: string; newMinor: number }): string {
  return `Your 6-digit code is on its way. Reply with the 6 digits to approve the change to ${formatMinorSafe(p.newMinor, p.currency)} for "${p.project}".`;
}

export function buildWrongCodeText(attemptsLeft: number): string {
  return attemptsLeft > 0
    ? `Wrong code. Try again — you have ${attemptsLeft} ${attemptsLeft === 1 ? 'try' : 'tries'} left.`
    : `Wrong code. No tries left — tap Approve change again and a new code will be sent.`;
}

export function buildCodeExpiredText(): string {
  return `That code has expired. Tap Approve change again and a new code will be sent.`;
}

export function buildMessageReceivedText(): string {
  return `Thanks — your freelancer has been told and will send a proposal here for you to approve.`;
}

export function buildCodeOnPageText(): string {
  return `Please enter that code on the agreement page to approve. The code only works there.`;
}

export function buildBalancePaidBody(p: { project: string; currency: string; paidMinor: number; totalMinor: number }): string {
  return [
    `Balance paid for "${p.project}": ${formatMinorSafe(p.paidMinor, p.currency)}.`,
    `Paid in full — ${formatMinorSafe(p.totalMinor, p.currency)} in total.`,
    `Thank you.`
  ].join('\n');
}

export function buildBalanceDueBody(p: { project: string; currency: string; balanceMinor: number; dueLabel: string; url: string }): string {
  return [
    `The balance for "${p.project}" is now due: ${formatMinorSafe(p.balanceMinor, p.currency)} (${p.dueLabel}).`,
    ``,
    `Pay it here:`,
    p.url
  ].join('\n');
}

export function buildSettlementProposedBody(p: {
  project: string;
  currency: string;
  refundMinor: number;
  workMinor: number;
  expensesMinor: number;
  url: string;
}): string {
  return [
    `A settlement was proposed for "${p.project}":`,
    `Refund: ${formatMinorSafe(p.refundMinor, p.currency)} (work ${formatMinorSafe(p.workMinor, p.currency)}, expenses ${formatMinorSafe(p.expensesMinor, p.currency)}).`,
    ``,
    `Review it and decide here — nothing moves until both sides agree:`,
    p.url
  ].join('\n');
}

export function buildSettlementAgreedBody(p: { project: string; currency: string; refundMinor: number }): string {
  return [
    `Settlement agreed for "${p.project}".`,
    ``,
    `Refund: ${formatMinorSafe(p.refundMinor, p.currency)} — on its way back to the card it was paid with.`,
    `The agreement is now closed.`
  ].join('\n');
}

export function buildDisputeRaisedBody(p: { project: string; reason: string; url: string }): string {
  return [
    `A dispute was raised on "${p.project}": ${p.reason}.`,
    ``,
    `No refund moves while a dispute is open. Review it here:`,
    p.url
  ].join('\n');
}
