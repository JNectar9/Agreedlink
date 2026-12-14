'use client';
import { useMemo, useState } from 'react';
import { SearchableSelect, type SelectOption } from './SearchableSelect';

type Currency = { code: string; name: string; symbol: string };
const POPULAR = ['NGN', 'USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR'];

/** Searchable list of world currencies (code, name, symbol). Submits the ISO code, for example NGN. */
export function CurrencyField({ id, name, label, defaultValue, currencies, hint, detectUserCurrency }: { id: string; name: string; label: string; defaultValue: string; currencies: Currency[]; hint?: string; detectUserCurrency?: boolean }) {
  // When detectUserCurrency is on, a stored 'USD' is treated as "never set" (USD is the old
  // database default) and the currency for the device locale is shown instead, with USD as
  // the fallback. A stored non-USD currency is always shown as-is. This only affects the
  // currency used for new agreements — subscription billing is always US dollars.
  const detectedCurrency = useMemo(() => {
    if (!detectUserCurrency) return '';
    try {
      const locale = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';
      return new Intl.NumberFormat(locale).resolvedOptions().currency || '';
    } catch { return ''; }
  }, [detectUserCurrency]);
  const effectiveDefault = detectUserCurrency && defaultValue === 'USD' && detectedCurrency && currencies.some((c) => c.code === detectedCurrency) ? detectedCurrency : defaultValue;
  const wasUsdDefault = Boolean(detectUserCurrency && defaultValue === 'USD' && effectiveDefault !== 'USD');
  const [value, setValue] = useState(effectiveDefault);
  const options: SelectOption[] = useMemo(
    () => currencies.map((c) => ({ value: c.code, label: `${c.code}  ${c.name}  (${c.symbol})`, group: POPULAR.includes(c.code) ? 'Popular' : 'All currencies', keywords: `${c.name} ${c.symbol}` })),
    [currencies]
  );
  return (
    <div>
      <SearchableSelect id={id} name={name} label={label} options={options} value={value} onChange={setValue} placeholder="Search by code, name or symbol" />
      {wasUsdDefault ? <p className="hint">Your saved currency was US dollars, so this is showing the currency for your device instead. Save settings to keep it.</p> : null}
      {hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}
