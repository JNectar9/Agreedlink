'use client';
import { useState } from 'react';

const TILES = [
  { code: 'NGN', title: 'Naira', sub: 'NGN · card through Paystack', hint: 'Price will be in Naira. The client pays the deposit by card through Paystack.' },
  { code: 'USD', title: 'Dollar', sub: 'USD · card through Paystack', hint: 'Price will be in Dollar (USD). The client pays the deposit by card through Paystack.' }
] as const;

/**
 * Currency choice on the new-agreement form: two tiles, Naira or Dollar.
 * Naira is the default. Submits the ISO code as `currency`, same as before.
 */
export function CurrencyTiles({ defaultValue }: { defaultValue: string }) {
  const [value, setValue] = useState(defaultValue === 'USD' ? 'USD' : 'NGN');
  return (
    <div>
      <span className="label">Currency</span>
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Currency">
        {TILES.map((t) => (
          <label key={t.code} className={`cursor-pointer rounded-2xl border p-4 ${value === t.code ? 'border-brand bg-brand-soft ring-1 ring-brand/30' : 'border-line bg-white'}`}>
            <input type="radio" name="currency" value={t.code} checked={value === t.code} onChange={() => setValue(t.code)} className="sr-only" />
            <span className="block text-base font-bold text-navy">{t.title} — {t.sub}</span>
            <span className="mt-1 block text-sm text-muted">{t.hint}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
