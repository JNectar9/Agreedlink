'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Faq } from '@/components/Faq';
import { FAQ } from '@/lib/faq';

/** Searchable FAQ list (client part of the /faqs page). */
export function FaqSearch() {
  const [query, setQuery] = useState('');
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ;
    return FAQ.filter((item) => `${item.q} ${item.a}`.toLowerCase().includes(q));
  }, [query]);
  return (
    <>
      <label htmlFor="faq-search" className="label mt-6">Search FAQs</label>
      <input
        id="faq-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search, for example “deposit”"
        className="input"
      />
      <div className="mt-6">
        {items.length > 0 ? (
          <Faq items={items} />
        ) : (
          <p className="rounded-xl border border-line bg-white p-4 text-sm text-muted">
            No answer matches “{query}”. Ask the AgreedLink Assistant below, or message us on WhatsApp: +234 802 986 4569.
          </p>
        )}
      </div>
      <p className="mt-8 text-sm text-muted">
        Still stuck? <Link href="/contact" className="font-semibold text-brand">Contact us</Link> — or try the demo on the <Link href="/demo" className="font-semibold text-brand">demo page</Link>.
      </p>
    </>
  );
}
