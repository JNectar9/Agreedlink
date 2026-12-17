// Calls Paystack's refund API, server-side only. The secret key is passed in by
// the caller from the server environment (PAYSTACK_SECRET_KEY) — never in the browser.
// A refund always goes back to the SAME card. With no amount it is a FULL refund of
// the original transaction; with an amount it is a PARTIAL refund of that amount
// (Paystack's refund API takes an optional amount in minor units, and the amount
// must not exceed the original transaction). Paystack decides when the money
// lands back on the card; AgreedLink never promises a landing time.

export type RefundResult =
  | { ok: true; status: 'processed' | 'pending'; paystackRefundId: string | null }
  | { ok: false; transient: boolean; message: string };

/**
 * Asks Paystack to refund one transaction, by its original reference.
 * transient = true means "try again later" (network error, timeout, 429, 5xx),
 * so the caller should leave the refund as processing/pending and let a retry
 * or the refund.processed webhook settle it. transient = false means Paystack
 * gave a definite negative answer (for example, the transaction cannot be
 * refunded), so the caller should record the refund as failed.
 */
export async function refundPaystackTransaction(
  args: { secret: string; transaction: string; amountMinor?: number },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 15_000
): Promise<RefundResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl('https://api.paystack.co/refund', {
      method: 'POST',
      headers: { Authorization: `Bearer ${args.secret}`, 'Content-Type': 'application/json' },
      // No amount: a full refund of the original transaction, back to the same card.
      // With amountMinor: a partial refund of that amount, back to the same card.
      body: JSON.stringify(
        args.amountMinor && args.amountMinor > 0
          ? { transaction: args.transaction, amount: args.amountMinor }
          : { transaction: args.transaction }
      ),
      cache: 'no-store',
      signal: controller.signal
    });
    if (res.status === 429 || res.status >= 500) return { ok: false, transient: true, message: `Paystack HTTP ${res.status}` };
    const body = (await res.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: { id?: number | string; status?: string; refund_reference?: string } | null;
    } | null;
    if (!res.ok || !body?.status || !body.data) {
      return { ok: false, transient: false, message: (body?.message ?? `Paystack HTTP ${res.status}`).slice(0, 200) };
    }
    const dataStatus = String(body.data.status ?? '').toLowerCase();
    if (dataStatus === 'processed') {
      return { ok: true, status: 'processed', paystackRefundId: String(body.data.id ?? body.data.refund_reference ?? '') || null };
    }
    if (dataStatus === 'failed') {
      return { ok: false, transient: false, message: 'Paystack could not process this refund.' };
    }
    // 'pending' (and anything else Paystack reports): the refund was accepted and
    // is on its way. The refund.processed webhook confirms it when it lands.
    return { ok: true, status: 'pending', paystackRefundId: String(body.data.id ?? body.data.refund_reference ?? '') || null };
  } catch (err) {
    return { ok: false, transient: true, message: err instanceof Error ? err.message.slice(0, 200) : 'Network error' };
  } finally {
    clearTimeout(timer);
  }
}
