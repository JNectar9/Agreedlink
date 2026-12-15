import Link from 'next/link';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { PLAN_CONFIG, PLAN_ORDER, type PlanId } from '@/lib/plans';
import { nairaShort, type PublicPricing } from '@/lib/pricing-format';

const TAGLINE: Record<PlanId, string> = {
  free: '3 agreements free. No card required.',
  pro: 'Steady client work, every week.',
  premium: 'Many agreements, with reporting and priority support.'
};

const BEST_FOR: Record<PlanId, string> = {
  free: 'Best for: your first 3 agreements',
  pro: 'Best for: regular client work',
  premium: 'Many agreements, with reporting and priority support.'
};

const CTA: Record<PlanId, string> = { free: 'Try 3 agreements free', pro: 'Upgrade to Pro', premium: 'Upgrade to Premium' };

// Built in, every plan — one line each.
const ADDITIONAL_FEATURES = [
  { title: 'Deposit in one link', body: 'Approve and pay the deposit together.' },
  { title: 'Live revision count', body: 'Both sides see revisions left.' },
  { title: 'WhatsApp changes', body: 'Request changes where you chat.' },
  { title: 'Verified proof', body: 'Time, code and record — saved.' }
];

/** The three plans plus an honest "how you can pay" strip. Card payment appears only while an admin has Paystack switched on. */
export function HomePricing({ pricing }: { pricing: PublicPricing }) {
  const { ngnMinor, paystackEnabled } = pricing;
  const ngn = (id: PlanId) => (id === 'free' ? 0 : id === 'pro' ? ngnMinor.pro : ngnMinor.premium);

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        {PLAN_ORDER.map((id) => {
          const plan = PLAN_CONFIG[id];
          const featured = id === 'pro';
          // Only live plan features are listed on the pricing cards, plus Progress updates on Pro (approved preview copy).
          const live = plan.features.filter((f) => f.live);
          const shown = id === 'pro' ? [...live, { text: 'Progress updates', live: true }] : live;
          return (
            <article
              key={id}
              aria-labelledby={`home-plan-${id}`}
              className={`relative flex min-w-0 flex-col rounded-2xl bg-white p-6 shadow-[0_8px_30px_rgba(7,26,61,0.06)] transition duration-200 hover:-translate-y-1 hover:shadow-[0_16px_44px_rgba(7,26,61,0.14)] ${
                featured ? 'border-2 border-brand lg:pb-8' : 'border border-line'
              }`}
            >
              {featured ? (
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-4 py-1 text-xs font-semibold text-white shadow">Most Popular</span>
              ) : null}
              <h3 id={`home-plan-${id}`} className="text-xl font-bold text-navy">{plan.name}</h3>
              <p className="mt-1 text-sm text-muted">{TAGLINE[id]}</p>
              <p className="mt-1 text-xs font-semibold text-brand">{BEST_FOR[id]}</p>

              <p className="mt-4 text-4xl font-extrabold text-navy">
                {id === 'free' ? '₦0' : nairaShort(ngn(id))}
                <span className="text-base font-medium text-muted">{id === 'free' ? '' : ' /month'}</span>
              </p>
              <p className="mt-1 min-h-[2.5rem] text-xs text-muted">
                {id === 'free'
                  ? '3 trial agreements in total. No card required.'
                  : `Billed in naira.`}
              </p>

              <ul className="mt-4 space-y-2.5 text-sm text-ink">
                {shown.map((f) => (
                  <li key={f.text} className="flex items-start gap-2">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
                    <span>{f.text}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-6 pt-1">
                {id === 'free' ? (
                  <Link href="/signup" className="btn-secondary w-full border-brand text-brand">{CTA[id]}</Link>
                ) : (
                  <Link
                    href={`/dashboard/billing?plan=${id}#${paystackEnabled ? 'card' : 'request'}`}
                    className={`${featured ? 'btn-primary' : 'btn-secondary border-brand text-brand'} w-full`}
                  >
                    {CTA[id]}
                  </Link>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <p className="mt-6 text-center text-xs text-muted">No automatic renewal. One payment adds one month. After your 3 trial agreements, choose Pro ₦14,000/month, Premium ₦36,000/month, or ₦2,500 per agreement. When a paid plan ends, your trial does not restart — choose a paid option to create more agreements.</p>

      {/* Pay per agreement — no subscription. The Buy button goes to Billing; checkout is not wired yet. */}
      <div className="mt-6 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold text-navy">No subscription</h3>
            <p className="mt-1 text-2xl font-extrabold text-navy">₦2,500 <span className="text-base font-medium text-muted">/ agreement</span></p>
            <p className="mt-1 text-sm text-muted">Pay only when you need one. Everything included. Credits never expire.</p>
          </div>
          <Link href="/dashboard/billing#per-agreement" className="btn-secondary shrink-0 px-6">Buy one agreement</Link>
        </div>
      </div>

      {/* Built in, every plan. */}
      <div className="mt-8 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-navy">Built in, every plan</h3>
        <p className="mt-1 text-sm text-muted">Included with every plan.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {ADDITIONAL_FEATURES.map((f) => (
            <li key={f.title} className="flex items-start gap-2 text-sm text-ink">
              <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" />
              <span><span className="font-semibold text-navy">{f.title}</span> — {f.body}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className={`mt-6 grid gap-4 ${paystackEnabled ? 'md:grid-cols-2' : ''}`} aria-label="How you can pay">
        {paystackEnabled ? (
          <div className="card">
            <h3 className="flex items-center gap-2 text-lg text-navy"><CreditCard size={18} className="text-brand" aria-hidden="true" /> Pay with Paystack</h3>
            <p className="mt-2 text-sm text-ink">
              Pay by debit or credit card on Paystack&apos;s secure page. Your plan activates once Paystack confirms the payment.
            </p>
            <p className="mt-2 text-xs text-muted">Card checkout is in naira: Pro is ₦14,000 and Premium is ₦36,000 per month. International cards pay the same naira amount; your bank converts it.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
