import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Route handler test: the webhook must always answer 200 for a well-formed
// request, even when the payload is not a message, so Meta stops retrying.
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: () => ({ get: () => null }) }));

import { GET, POST } from '@/app/api/whatsapp/webhook/route';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function postRequest(body: unknown) {
  return new NextRequest('http://localhost/api/whatsapp/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

describe('WhatsApp webhook route', () => {
  it('GET verification returns the challenge when the token matches', async () => {
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'verify-me');
    const req = new NextRequest(
      'http://localhost/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=challenge-123'
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('challenge-123');
  });

  it('GET verification refuses a wrong token', async () => {
    vi.stubEnv('WHATSAPP_VERIFY_TOKEN', 'verify-me');
    const req = new NextRequest(
      'http://localhost/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=challenge-123'
    );
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('POST answers 200 on an unknown payload and never crashes', async () => {
    const res = await POST(postRequest({ object: 'page', entry: [] }));
    expect(res.status).toBe(200);
    const res2 = await POST(postRequest({ object: 'whatsapp_business_account', entry: [] }));
    expect(res2.status).toBe(200);
  });

  it('POST answers 200 on invalid JSON instead of retrying forever', async () => {
    const req = new NextRequest('http://localhost/api/whatsapp/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json'
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
  });
});
