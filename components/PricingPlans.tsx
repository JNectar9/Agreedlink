import Link from 'next/link';
import { CheckCircle2 } from 'lucide-react';
import { PLAN_CONFIG } from '@/lib/plans';
import { PLAN_ORDER, PLAN_TAGLINE, availableFeatures, type PlanId } from '@/lib/pricing-display';
import { nairaShort } from '@/lib/pricing-format';

type Props = {
  /** 'public' is the marketing page. 'billing' is the signed-in page, where buttons start a card payment. */
  mode: 'public' | 'billing';
  /** Monthly prices in naira minor units (kobo). Falls back to the official ₦0 / ₦14,000 / ₦36,000. */
  prices?: Partial<Record<PlanId, number>>;
  /** Active-agreement limits from the database, when known. */
  limits?: Partial<Record<PlanId, number>>;
  currentPlan?: PlanId;
};

/** The three plans, in naira, Paystack card payment only — plus a pay-per-agreement card. */
export function PricingPlans({ mode, prices, limits, currentPlan }: Props) {
  return (
    <div>
    <div className="grid gap-4 lg:grid-cols-3">
      {PLAN_ORDER.map((id) => {
        const plan = PLAN_CONFIG[id];
        const minor = prices?.[id] ?? plan.ngnMinor;
        const headline = id === 'free' ? '₦0' : nairaShort(minor);
        const available = [...availableFeatures(id, limits?.[id]), ...(id === 'pro' ? ['Progress updates'] : [])];
        const featured = id === 'pro';
        const isCurrent = currentPlan === id;
        return (
          <article key={id} aria-labelledby={`plan-${mode}-${id}`} className={`card flex min-w-0 flex-col ${featured ? 'border-brand ring-1 ring-brand/30' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h3 id={`plan-${mode}-${id}`} className="text-xl">{plan.name}</h3>
              {isCurrent ? <span className="rounded-full bg-ok-bg px-2.5 py-1 text-xs font-semibold text-ok">Current plan</span> : featured ? <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">Most popular</span> : null}
            </div>
            <p className="mt-1 text-sm text-muted">{PLAN_TAGLINE[id]}</p>
            <p className="mt-4 text-4xl font-bold text-navy">
              {headline}
              <span className="text-base font-medium text-muted">{id === 'free' ? '' : '/month'}</span>
            </p>
            <p className="mt-1 text-xs text-muted">{id === 'free' ? '3 trial agreements in total. No card required.' : 'Billed in naira.'}</p>

            <div className="mt-5 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-ok">Available now</p>
              <ul className="mt-2 space-y-2 text-sm">
                {available.map((text) => (
                  <li key={text} className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-ok" aria-hidden="true" />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-6">
              {id === 'free' ? (
                mode === 'public'
                  ? <Link href="/signup" className="btn-secondary w-full">Start Free Trial</Link>
                  : (isCurrent ? <p className="text-center text-xs text-muted">Your current plan.</p> : null)
              ) : (
                <Link href={`/dashboard/billing?plan=${id}#card`} className={`${featured ? 'btn-primary' : 'btn-secondary'} w-full`}>
                  {mode === 'public' ? `Choose ${plan.name}` : isCurrent ? `Renew ${plan.name}` : `Choose ${plan.name}`}
                </Link>
              )}
            </div>
          </article>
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
