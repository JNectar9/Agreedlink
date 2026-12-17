// Server-only helper that turns a recorded deposit-refund request into a real
// Paystack refund. The database only ever RECORDS the request (pending) and the
// outcome (refunded/failed); this is the only place that calls Paystack, with the
// secret key from the server environment.
//
// Flow, all idempotent:
//   1. claim_deposit_refund moves pending -> processing under a row lock, so two
//      server processes can never both refund one deposit.
//   2. Paystack's refund API is called for the original transaction reference.
//   3. complete_deposit_refund records 'refunded' (Paystack processed it) or
//      'failed' (Paystack gave a definite no). A 'pending' answer from Paystack
//      leaves the row 'processing': the refund.processed webhook confirms it
//      when it lands. A network error also leaves it 'processing', so a retry
//      (or the webhook) can still settle it — never mark it failed on a timeout,
//      or a refund that actually went through would be shown as failed.
import { createAdminClient } from '@/lib/supabase/admin';
import { refundPaystackTransaction } from '@/lib/paystack-refunds';
import { appendProofRecordOnce } from '@/lib/proof';

type AdminDb = ReturnType<typeof createAdminClient>;

/** The agreed refund is partial when it is less than the deposit paid. Returns the amountMinor to pass to Paystack, or nothing for a full refund. */
async function depositAmountFor(
  agreementId: string,
  db: AdminDb,
  claim: ClaimRow
): Promise<{ amountMinor?: number }> {
  const refundMinor = Number(claim.amount_minor ?? 0);
  if (refundMinor <= 0) return {};
  const { data } = await db.from('agreement_deposits').select('amount_minor').eq('agreement_id', agreementId).maybeSingle();
  const depositMinor = Number((data as { amount_minor?: number } | null)?.amount_minor ?? 0);
  if (depositMinor > 0 && refundMinor < depositMinor) return { amountMinor: refundMinor };
  return {};
}

export type DepositRefundOutcome =
  | { status: 'none' }
  | { status: 'refunded' }
  | { status: 'processing' }
  | { status: 'failed'; message: string }
  | { status: 'already_refunded' };

type ClaimRow = { found: boolean; status?: string; transaction_reference?: string; amount_minor?: number; currency?: string };

export async function processPendingDepositRefund(agreementId: string): Promise<DepositRefundOutcome> {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  const db = createAdminClient();

  const { data: claimed, error: claimError } = await db.rpc('claim_deposit_refund', { p_agreement: agreementId });
  if (claimError) {
    console.error('[deposit-refund] claim failed', claimError.message);
    return { status: 'failed', message: 'The refund could not be started. Please try again or refund it manually in Paystack.' };
  }
  const claim = claimed as ClaimRow | null;
  if (!claim?.found) return { status: 'none' };
  if (claim.status === 'refunded') return { status: 'already_refunded' };
  if (claim.status === 'failed') return { status: 'failed', message: 'The refund failed. Please try again or refund it manually in Paystack.' };
  if (claim.status !== 'processing') return { status: 'processing' };

  const reference = String(claim.transaction_reference ?? '');
  if (!reference) {
    await db.rpc('complete_deposit_refund', { p_agreement: agreementId, p_status: 'failed', p_error: 'No Paystack transaction reference was recorded for this deposit.' });
    return { status: 'failed', message: 'The refund failed. Please refund it manually in Paystack.' };
  }
  if (!secret) {
    await db.rpc('complete_deposit_refund', { p_agreement: agreementId, p_status: 'failed', p_error: 'PAYSTACK_SECRET_KEY is not set.' });
    console.error('[deposit-refund] PAYSTACK_SECRET_KEY is not set');
    return { status: 'failed', message: 'Refunds are not set up yet. Please refund it manually in Paystack.' };
  }

  const result = await refundPaystackTransaction({
    secret,
    transaction: reference,
    // A settlement refund is a partial refund: only the agreed amount goes
    // back. A full refund (claim amount equals the deposit) keeps the old
    // call exactly as it was — no amount in the body.
    ...(await depositAmountFor(agreementId, db, claim))
  });
  if (!result.ok) {
    if (result.transient) {
      // Do NOT mark failed: the refund may still go through, and the webhook or
      // a retry can settle it. It stays 'processing'.
      console.error('[deposit-refund] transient Paystack error', result.message);
      return { status: 'processing' };
    }
    await db.rpc('complete_deposit_refund', { p_agreement: agreementId, p_status: 'failed', p_error: result.message });
    return { status: 'failed', message: 'Refund failed — do it manually in Paystack.' };
  }
  if (result.status === 'processed') {
    await db.rpc('complete_deposit_refund', {
      p_agreement: agreementId,
      p_status: 'refunded',
      p_paystack_refund_id: result.paystackRefundId
    });
    // Lock the refund into the proof chain. A failed append is logged, never
    // shown as a failed refund: the refund already went through.
    await appendProofRecordOnce({
      agreementId,
      eventType: 'deposit_refunded',
      actorType: 'system',
      detail: { amount_minor: Number(claim.amount_minor ?? 0), currency: String(claim.currency ?? 'NGN'), reference },
      dedupeKey: reference
    });
    return { status: 'refunded' };
  }
  // Paystack accepted the refund and it is on its way; the refund.processed
  // webhook will confirm it. The row stays 'processing' until then.
  return { status: 'processing' };
}
