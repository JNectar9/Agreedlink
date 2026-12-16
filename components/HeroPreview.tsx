import { CheckCircle2, FileText, GitCompare, History, Lock } from 'lucide-react';

/**
 * Example agreement card shown beside the homepage hero, matching the
 * approved design preview. This is sample data for illustration only —
 * it is not a real agreement, customer, or payment.
 */
export function HeroPreview() {
  return (
    <div className="relative mx-auto w-full max-w-2xl pb-8 sm:pb-12" aria-hidden="true">
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_28px_70px_rgba(7,26,61,0.3)]">
        <div className="border-b border-line bg-brand-soft px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-bold text-navy"><FileText size={16} className="text-brand" aria-hidden="true" /> Website Redesign</p>
            <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Approved</span>
          </div>
          <p className="mt-1 text-xs text-muted">Example Studio → Example Client · Version 2</p>
        </div>
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl border border-line p-2.5">
              <p className="text-base font-extrabold text-navy">₦550,000</p>
              <p className="text-[10px] text-muted">Total price</p>
            </div>
            <div className="rounded-xl border border-line p-2.5">
              <p className="text-base font-extrabold text-navy">Day 18</p>
              <p className="text-[10px] text-muted">Deadline</p>
            </div>
            <div className="rounded-xl border border-line p-2.5">
              <p className="text-base font-extrabold text-navy">1 of 2 used</p>
              <p className="text-[10px] text-muted">Revisions</p>
            </div>
          </div>
          <p className="mt-3 flex items-start gap-2 text-xs text-ink">
            <Lock size={14} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
            <span><span className="font-semibold text-navy">Approved and locked.</span> This version cannot be silently edited.</span>
          </p>
          <p className="mt-2 text-xs text-muted">Deposit: ₦225,000 (50%) — recorded in the agreement.</p>
          <div className="mt-3 rounded-xl bg-page p-3">
            <p className="flex items-center gap-2 text-xs font-semibold text-navy"><GitCompare size={14} className="text-brand" aria-hidden="true" /> Change approved: booking page added, +₦100,000 and +4 days.</p>
            <p className="mt-1 flex items-center gap-2 text-xs text-muted"><History size={14} aria-hidden="true" /> Version 1 (₦450,000) is preserved in the history.</p>
          </div>
          <p className="mt-3 flex items-center gap-2 text-xs text-muted"><CheckCircle2 size={14} className="text-ok" aria-hidden="true" /> Approved by Example Client · name and time recorded</p>
        </div>
      </div>
      <p className="absolute bottom-0 right-0 text-[10px] text-muted">Example — sample data for illustration</p>
    </div>
  );
}
