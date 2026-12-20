'use client';
import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import type { ExampleAgreement } from '@/lib/plans';

/**
 * The homepage example: one agreement card with a Naira / Dollar switch.
 * Naira is the default view. The Dollar view is a different project,
 * not the Naira one repriced. Amounts are fixed samples, never converted.
 */
export function ExampleAgreementCard({ examples }: { examples: ExampleAgreement[] }) {
  const [currency, setCurrency] = useState('NGN');
  const ex = examples.find((e) => e.currency === currency) ?? examples[0];
  const switchButton = (code: string) =>
    currency === code
      ? 'rounded-full bg-navy px-4 py-1.5 text-sm font-semibold text-white'
      : 'rounded-full px-4 py-1.5 text-sm font-semibold text-navy';
  return (
    <div>
      <div role="group" aria-label="Example currency" className="inline-flex rounded-full border border-line bg-white p-1 shadow-sm">
        <button type="button" aria-pressed={currency === 'NGN'} onClick={() => setCurrency('NGN')} className={switchButton('NGN')}>₦ Naira</button>
        <button type="button" aria-pressed={currency === 'USD'} onClick={() => setCurrency('USD')} className={switchButton('USD')}>$ Dollar</button>
      </div>
      <div className="card mt-4 max-w-xl !p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-base font-bold text-navy">{ex.project}</p>
          <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">{ex.currency} · {ex.currencyName}</span>
        </div>
        <p className="mt-3 text-2xl font-extrabold text-navy">{ex.price}</p>
        <ul className="mt-3 space-y-1.5 text-sm text-muted">
          <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> 50% deposit paid: {ex.deposit}</li>
          <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Balance: {ex.balance}</li>
          <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Approved and recorded</li>
          <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> {ex.revisions} revision{ex.revisions === '1' ? '' : 's'} included</li>
          <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Agreed change {ex.change} → {ex.newTotal}</li>
        </ul>
      </div>
    </div>
  );
}
