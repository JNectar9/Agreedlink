import Link from 'next/link';
import { AlertTriangle, ArrowUp } from 'lucide-react';
import { SiteHeader } from './SiteHeader';
import { SiteFooter } from './SiteFooter';
import type { LegalDocument } from '@/lib/legal-documents';
import { PrintButton } from './PrintButton';
import { LEGAL_LAST_UPDATED, LEGAL_VERSION } from '@/lib/legal-documents';

/**
 * Legal document page: title, version, last-updated date, table of contents,
 * readable sections, print-friendly layout, back-to-top, and links to the
 * other legal documents. The draft warning is always shown for v1.0.
 */
export function LegalPage({ doc }: { doc: LegalDocument }) {
  const others: { href: string; label: string }[] = [
    { href: '/terms', label: 'Terms of Service' },
    { href: '/privacy', label: 'Privacy Policy' },
    { href: '/cookies', label: 'Cookie Policy' }
  ].filter((o) => o.href !== `/${doc.type === 'terms' ? 'terms' : doc.type === 'privacy' ? 'privacy' : 'cookies'}`);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <p className="text-sm font-semibold text-brand">AgreedLink · Version {LEGAL_VERSION} · Last updated {LEGAL_LAST_UPDATED}</p>
        <h1 className="mt-2 text-3xl">{doc.title}</h1>
        <p role="note" className="mt-4 flex items-start gap-2 rounded-lg border border-warn/30 bg-warn-bg p-3 text-sm text-warn">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            First draft — Version {LEGAL_VERSION}. This document has not been reviewed by a lawyer. Bracketed items such as [VERIFIED LEGAL ENTITY NAME] are placeholders that must be verified before publication. Do not treat this as legal advice or as proof that AgreedLink is compliant, registered, certified or approved.
          </span>
        </p>
        <nav aria-label="Contents" className="card mt-6 !p-5">
          <h2 className="text-base">Contents</h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm">
            {doc.sections.map((s, i) => (
              <li key={s.heading}>
                <a href={`#section-${i + 1}`} className="text-brand hover:underline">{s.heading.replace(/^\d+\.\s*/, '')}</a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="mt-6 space-y-4 leading-relaxed text-ink">
          {doc.sections.map((s, i) => (
            <section key={s.heading} id={`section-${i + 1}`} className="scroll-mt-20">
              <h2 className="mt-8 text-xl">{s.heading}</h2>
              {s.body.map((p, j) => (
                <p key={j} className="mt-3 text-[15px]">{p}</p>
              ))}
            </section>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-line pt-6 print:hidden">
          <PrintButton />
          <a href="#top" className="btn-secondary">
            <ArrowUp size={16} aria-hidden="true" /> Back to top
          </a>
          {others.map((o) => (
            <Link key={o.href} href={o.href} className="text-sm font-semibold text-brand hover:underline">{o.label}</Link>
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
