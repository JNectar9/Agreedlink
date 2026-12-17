import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  buildBalanceDueBody,
  buildBalancePaidBody,
  buildChangeApprovedBody,
  buildChangeProposalBody,
  buildDepositReceivedBody,
  buildDisputeRaisedBody,
  buildSettlementAgreedBody,
  buildSettlementProposedBody,
  buildWrongCodeText,
  extractCode,
  parseButtonAction,
  parseWhatsAppInbound,
  verifyWhatsAppSignature
} from '@/lib/whatsapp-inbound';

const CHANGE_ID = '11111111-2222-3333-4444-555555555555';
const URL = 'https://agreedlink.vercel.app/a/abc123';

function inboundPayload(message: Record<string, unknown>) {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: 'business-1',
        changes: [
          {
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '2348029864569', phone_number_id: '123' },
              contacts: [{ profile: { name: 'Michael Johnson' }, wa_id: '2348029864569' }],
              messages: [message]
            },
            field: 'messages'
          }
        ]
      }
    ]
  };
}

describe('parseWhatsAppInbound', () => {
  it('parses a button reply with its id and title', () => {
    const parsed = parseWhatsAppInbound(
      inboundPayload({
        from: '2348029864569',
        id: 'wamid.button1',
        timestamp: '1790000000',
        type: 'interactive',
        interactive: { type: 'button_reply', button_reply: { id: `al_approve:${CHANGE_ID}`, title: 'Approve change' } }
      })
    );
    expect(parsed).toMatchObject({
      messageId: 'wamid.button1',
      from: '2348029864569',
      profileName: 'Michael Johnson',
      kind: 'button_reply',
      buttonId: `al_approve:${CHANGE_ID}`,
      buttonTitle: 'Approve change'
    });
  });

  it('parses a text message', () => {
    const parsed = parseWhatsAppInbound(
      inboundPayload({
        from: '2348029864569',
        id: 'wamid.text1',
        timestamp: '1790000000',
        type: 'text',
        text: { body: 'Can we add a contact page?' }
      })
    );
    expect(parsed).toMatchObject({ messageId: 'wamid.text1', from: '2348029864569', kind: 'text', text: 'Can we add a contact page?' });
  });

  it('ignores status updates and other objects', () => {
    expect(
      parseWhatsAppInbound({
        object: 'whatsapp_business_account',
        entry: [{ changes: [{ value: { statuses: [{ id: 'wamid.x', status: 'read' }] }, field: 'messages' }] }]
      })
    ).toBeNull();
    expect(parseWhatsAppInbound({ object: 'page', entry: [] })).toBeNull();
    expect(parseWhatsAppInbound(null)).toBeNull();
    expect(parseWhatsAppInbound('not json')).toBeNull();
  });

  it('marks an unknown message type as unsupported instead of crashing', () => {
    const parsed = parseWhatsAppInbound(
      inboundPayload({ from: '2348029864569', id: 'wamid.img1', timestamp: '1790000000', type: 'image', image: { id: 'media-1' } })
    );
    expect(parsed).toMatchObject({ kind: 'unsupported', messageId: 'wamid.img1' });
  });
});

describe('parseButtonAction', () => {
  it('reads approve, details and reject with the change id', () => {
    expect(parseButtonAction(`al_approve:${CHANGE_ID}`)).toEqual({ action: 'approve', changeId: CHANGE_ID });
    expect(parseButtonAction(`al_details:${CHANGE_ID}`)).toEqual({ action: 'details', changeId: CHANGE_ID });
    expect(parseButtonAction(`al_reject:${CHANGE_ID}`)).toEqual({ action: 'reject', changeId: CHANGE_ID });
  });

  it('rejects other buttons, bad ids and bad change ids', () => {
    expect(parseButtonAction('approve')).toBeNull();
    expect(parseButtonAction(`other_approve:${CHANGE_ID}`)).toBeNull();
    expect(parseButtonAction('al_approve:not-a-uuid')).toBeNull();
    expect(parseButtonAction(null)).toBeNull();
  });
});

describe('extractCode', () => {
  it('takes exactly 6 digits and nothing else', () => {
    expect(extractCode('482913')).toBe('482913');
    expect(extractCode('  482913  ')).toBe('482913');
    expect(extractCode('48291')).toBeNull();
    expect(extractCode('4829134')).toBeNull();
    expect(extractCode('my code is 482913')).toBeNull();
    expect(extractCode('Can we add a contact page?')).toBeNull();
    expect(extractCode('')).toBeNull();
  });
});

describe('verifyWhatsAppSignature', () => {
  const secret = 'app-secret';
  const raw = Buffer.from('{"hello":"world"}');
  const good = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;

  it('accepts the right signature and refuses anything else', () => {
    expect(verifyWhatsAppSignature(raw, good, secret)).toBe(true);
    expect(verifyWhatsAppSignature(raw, `sha256=${'0'.repeat(64)}`, secret)).toBe(false);
    expect(verifyWhatsAppSignature(raw, null, secret)).toBe(false);
    expect(verifyWhatsAppSignature(raw, 'not-a-signature', secret)).toBe(false);
    expect(verifyWhatsAppSignature(Buffer.from('{"hello":"mars"}'), good, secret)).toBe(false);
  });
});

describe('message copy (the ₦450,000 example)', () => {
  it('proposal body shows the new total and the link', () => {
    const body = buildChangeProposalBody({
      creator: 'AgreedLink',
      project: 'Business Website Design and Development',
      description: 'Add a contact page.',
      currency: 'NGN',
      currentMinor: 45000000,
      newMinor: 55000000,
      deltaMinor: 10000000,
      currentDate: '2027-01-14',
      newDate: '2027-01-14',
      url: URL
    });
    expect(body).toContain('₦450,000.00');
    expect(body).toContain('₦550,000.00');
    expect(body).toContain('₦100,000.00');
    expect(body).toContain(URL);
    expect(body).not.toContain('Nigeria');
    expect(body).not.toContain('Ghana');
  });

  it('approved body shows the new total and the revision counter', () => {
    const body = buildChangeApprovedBody({
      project: 'Business Website Design and Development',
      currency: 'NGN',
      newMinor: 55000000,
      revisionsUsed: 1,
      revisionsIncluded: 2
    });
    expect(body).toContain('₦550,000.00');
    expect(body).toContain('1 of 2 used');
    expect(body).toContain('1 left');
  });

  it('deposit body shows what was paid and the balance left', () => {
    const body = buildDepositReceivedBody({ project: 'Business Website Design and Development', currency: 'NGN', paidMinor: 22500000, balanceMinor: 32500000 });
    expect(body).toContain('₦225,000.00');
    expect(body).toContain('₦325,000.00');
  });

  it('wrong-code text counts the tries left', () => {
    expect(buildWrongCodeText(4)).toContain('4 tries left');
    expect(buildWrongCodeText(1)).toContain('1 try left');
    expect(buildWrongCodeText(0)).toContain('No tries left');
  });
});

describe('flexible payments message copy (the ₦450,000 example)', () => {
  it('balance paid body shows the amount and paid in full', () => {
    const body = buildBalancePaidBody({ project: 'Business Website Design and Development', currency: 'NGN', paidMinor: 32500000, totalMinor: 55000000 });
    expect(body).toContain('₦325,000.00');
    expect(body).toContain('Paid in full');
    expect(body).toContain('₦550,000.00');
  });

  it('balance due body shows the amount, the trigger and the link', () => {
    const body = buildBalanceDueBody({ project: 'Business Website Design and Development', currency: 'NGN', balanceMinor: 32500000, dueLabel: 'Due on completion', url: URL });
    expect(body).toContain('₦325,000.00');
    expect(body).toContain('Due on completion');
    expect(body).toContain(URL);
  });

  it('settlement proposal body shows the refund figure', () => {
    const body = buildSettlementProposedBody({ project: 'Business Website Design and Development', currency: 'NGN', refundMinor: 7500000, workMinor: 9000000, expensesMinor: 6000000, url: URL });
    expect(body).toContain('₦75,000.00');
    expect(body).toContain('₦90,000.00');
    expect(body).toContain('₦60,000.00');
    expect(body).toContain(URL);
    expect(body).not.toContain('Nigeria');
  });

  it('settlement agreed body shows the refund figure', () => {
    const body = buildSettlementAgreedBody({ project: 'Business Website Design and Development', currency: 'NGN', refundMinor: 7500000 });
    expect(body).toContain('₦75,000.00');
  });

  it('dispute raised body shows the reason and the link', () => {
    const body = buildDisputeRaisedBody({ project: 'Business Website Design and Development', reason: 'Refund amount', url: URL });
    expect(body).toContain('Refund amount');
    expect(body).toContain(URL);
  });
});
