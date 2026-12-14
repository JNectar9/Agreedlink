import Link from 'next/link';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { PLAN_CONFIG, PLAN_ORDER, type PlanId } from '@/lib/plans';
import { type PublicPricing } from '@/lib/pricing-format';
import { usdShort } from '@/lib/subscriptions';

const TAGLINE: Record<PlanId, string> = {
  free: 'For trying AgreedLink on a real project — get your first approval in writing.',
  pro: 'For freelancers and consultants with a steady flow of client work.',
  premium: 'For small businesses managing many agreements at once.'
};

const BEST_FOR: Record<PlanId, string> = {
  free: 'Best for: your first real agreement',
  pro: 'Best for: regular client work, every week',
  premium: 'Best for: a busy pipeline, with reporting and priority support'
};

const CTA: Record<PlanId, string> = { free: 'Get Started Free', pro: 'Upgrade to Pro', premium: 'Upgrade to Premium' };

// Added features being tested for a later phase — shown separately, never as live plan features.
const COMING_SOON = [
  { title: 'Approval + deposit in one link', body: 'Your client approves and pays the deposit in the same step.' },
  { title: 'Live revision counter', body: 'See revisions used and remaining, and price extra revisions clearly.' },
  { title: 'WhatsApp-native change requests', body: 'Clients request changes from WhatsApp, recorded against the agreement.' },
  { title: 'Verified proof of approval', body: 'A tamper-evident record of who approved what, and when.' }
];

/** The three plans plus an honest "how you can pay" strip. Card payment appears only while an admin has Paystack switched on. */
export function HomePricing({ pricing }: { pricing: PublicPricing }) {
  const { usdMinor, paystackEnabled } = pricing;
  const usd = (id: PlanId) => (id === 'free' ? 0 : id === 'pro' ? usdMinor.pro : usdMinor.premium);

  return (
    <div>
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        {PLAN_ORDER.map((id) => {
          const plan = PLAN_CONFIG[id];
          const featured = id === 'pro';
          // Only features that work today are listed. Planned features are not advertised on the pricing cards.
          const live = plan.features.filter((f) => f.live);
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
                {id === 'free' ? '$0' : usdShort(usd(id))}
                <span className="text-base font-medium text-muted"> /month</span>
              </p>
              <p className="mt-1 min-h-[2.5rem] text-xs text-muted">
                {id === 'free'
                  ? 'No payment needed. No card required.'
                  : `Billed in US dollars.`}
              </p>

              <ul className="mt-4 space-y-2.5 text-sm text-ink">
                {live.map((f) => (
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

      <p className="mt-6 text-center text-xs text-muted">No automatic renewal. One payment adds one month. Upgrade anytime — when a plan ends, you return to Free and nothing is deleted.</p>

      {/* Additional features, being tested — clearly labelled, not sold as live. */}
      <div className="mt-8 rounded-2xl border border-line bg-white p-6 shadow-sm">
        <h3 className="text-base font-bold text-navy">More features, being tested for a later phase</h3>
        <p className="mt-1 text-sm text-muted">These are not available yet. They will only be offered once they are built and tested.</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {COMING_SOON.map((f) => (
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
              Pay by debit or credit card on Paystack&apos;s secure page, including international Visa and Mastercard where your card issuer allows. Your plan activates once Paystack confirms the payment.
            </p>
            <p className="mt-2 text-xs text-muted">Card checkout is in US dollars: Pro is $9 and Premium is $24 per month.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
