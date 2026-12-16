'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { SearchableSelect } from './SearchableSelect';
import { confirmPayoutAction, verifyPayoutAccountAction } from '@/app/dashboard/actions';

export type PayoutBank = { name: string; code: string };
export type PayoutSaved = { bankName: string; last4: string; currency: string; verifiedAt: string | null } | null;

/**
 * Bank payouts. A client's deposit goes straight to this bank, minus
 * Paystack's card fee. AgreedLink keeps nothing and never holds the money.
 * Only the last 4 digits of the account number are stored.
 */
export function PayoutSetup({ banks, banksAvailable, currency, saved }: { banks: PayoutBank[]; banksAvailable: boolean; currency: string; saved: PayoutSaved }) {
  const router = useRouter();
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [resolvedName, setResolvedName] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [pending, startTransition] = useTransition();

  const selectedBank = banks.find((b) => b.code === bankCode);
  const last4 = accountNumber.slice(-4);

  function verify() {
    setError('');
    setDone('');
    setResolvedName('');
    startTransition(async () => {
      const result = await verifyPayoutAccountAction(bankCode, accountNumber);
      if (result.ok) setResolvedName(result.accountName);
      else setError(result.error);
    });
  }

  function confirm() {
    if (!selectedBank) return;
    setError('');
    setDone('');
    startTransition(async () => {
      const result = await confirmPayoutAction(bankCode, selectedBank.name, accountNumber, resolvedName);
      if (result.ok) {
        setDone('Payouts saved. Deposits will go straight to this bank.');
        setBankCode('');
        setAccountNumber('');
        setResolvedName('');
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <div className="card space-y-4">
      <div>
        <h2 className="text-lg">Bank payouts</h2>
        <p className="hint">Deposits go straight to your bank, minus Paystack&apos;s card fee. AgreedLink keeps nothing and never holds the money.</p>
      </div>

      {saved ? (
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-navy">
          Payouts are set up: <span className="font-semibold">{saved.bankName} ••••{saved.last4}</span> ({saved.currency})
          {saved.verifiedAt ? ` · verified ${new Date(saved.verifiedAt).toLocaleDateString()}` : ''}. Change the details below to move deposits to a different bank.
        </p>
      ) : (
        <p className="rounded-xl bg-brand-soft p-3 text-sm text-navy">No bank set up yet. Until you add one, clients cannot pay deposits on your agreements.</p>
      )}

      {!banksAvailable ? (
        <p className="text-sm text-muted">The bank list could not be loaded. Try again later.</p>
      ) : (
        <>
          <div>
            <SearchableSelect
              id="payout_bank"
              name="payout_bank"
              label={`Bank (${currency})`}
              options={banks.map((b) => ({ value: b.code, label: b.name, keywords: b.name }))}
              value={bankCode}
              onChange={(v) => { setBankCode(v); setResolvedName(''); setError(''); setDone(''); }}
              placeholder="Search banks"
            />
          </div>
          <div>
            <label htmlFor="payout_account" className="label">Account number</label>
            <input
              id="payout_account"
              name="payout_account"
              inputMode="numeric"
              autoComplete="off"
              maxLength={17}
              value={accountNumber}
              onChange={(e) => { setAccountNumber(e.target.value.replace(/[^0-9]/g, '').slice(0, 17)); setResolvedName(''); setError(''); setDone(''); }}
              className="input"
              placeholder="e.g. 0123456789"
            />
          </div>

          {error ? <p className="rounded-xl bg-bad-bg p-3 text-sm font-medium text-bad">{error}</p> : null}
          {done ? <p className="rounded-xl bg-ok-bg p-3 text-sm font-medium text-ok">{done}</p> : null}

          {resolvedName && selectedBank ? (
            <div className="rounded-xl border border-line bg-page p-3">
              <p className="text-sm text-muted">This account belongs to:</p>
              <p className="mt-1 font-semibold text-navy">{resolvedName}</p>
              <p className="mt-1 text-sm text-muted">{selectedBank.name} ••••{last4} ({currency})</p>
              <p className="hint">Check the name is yours. Paystack is not liable for payouts sent to a wrong account.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={confirm} disabled={pending} className="btn-primary">
                  {pending ? 'Saving…' : saved ? 'Save new bank details' : 'Confirm payouts'}
                </button>
                <button type="button" onClick={() => setResolvedName('')} disabled={pending} className="btn-secondary">Use a different account</button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={verify} disabled={pending || !bankCode || accountNumber.length < 6} className="btn-primary">
              {pending ? 'Checking…' : 'Verify account'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
