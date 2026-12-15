import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PLAN_CONFIG, PLAN_ORDER, priceFor } from '@/lib/plans';

/** The three official plans: Trial, Pro and Premium — plus a pay-per-agreement card. */
export function PricingCards({ currentPlan, currency = 'NGN' }: { currentPlan?: string; currency?: string }) {
  return (
    <div>
    <div className="grid gap-4 lg:grid-cols-3">
      {PLAN_ORDER.map((id) => {
        const plan = PLAN_CONFIG[id];
        const price = priceFor(id, currency);
        const featured = id === 'pro';
        // Only live plan features are listed, plus Progress updates on Pro (approved preview copy).
        const shown = [...plan.features.filter((f) => f.live), ...(id === 'pro' ? [{ text: 'Progress updates', live: true }] : [])];
        return (
          <div key={id} className={`card flex min-w-0 flex-col ${featured ? 'border-brand ring-1 ring-brand/30' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xl">{plan.name}</h3>
              {currentPlan === id ? <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Current plan</span> : featured ? <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">Popular</span> : null}
            </div>
            <p className="mt-2 text-3xl font-bold text-navy">{price.headline}</p>
            <p className="mt-1 text-xs text-muted">{price.note}</p>
            <ul className="mt-4 flex-1 space-y-2 text-sm">
              {shown.map((f) => (
                <li key={f.text} className="flex items-start gap-2">
                  <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                  <span>{f.text}</span>
                </li>
              ))}
            </ul>
            <div className="pt-6">
              {id === 'free' ? (
                <Link href="/signup" className="btn-secondary w-full">Start Free Trial</Link>
              ) : (
                <Link href={`/dashboard/billing?plan=${id}`} className={`${featured ? 'btn-primary' : 'btn-secondary'} w-full`}>Choose {plan.name}</Link>
              )}
            </div>
          </div>
        );
      })}
    </div>

      {/* Pay per agreement — no subscription. The Buy button goes to Billing; checkout is not wired yet. */}
      <div id="per-agreement" className="mt-4 scroll-mt-16 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-navy">No subscription</h3>
            <p className="mt-1 text-2xl font-extrabold text-navy">₦2,500 <span className="text-base font-medium text-muted">/ agreement</span></p>
            <p className="mt-1 text-sm text-muted">Pay only when you need one. Everything included. Credits never expire.</p>
          </div>
          <Link href="/dashboard/billing#per-agreement" className="btn-secondary shrink-0 px-6">Buy one agreement</Link>
        </div>
      </div>
    </div>
  );
}
