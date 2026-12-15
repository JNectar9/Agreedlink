import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PricingPlans } from '@/components/PricingPlans';
import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';
import { SITE } from '@/lib/site';

export const metadata = {
  title: 'Pricing',
  description: 'Try 3 agreements free. Pro ₦14,000 per month, Premium ₦36,000 per month, in naira. Pay by card through Paystack.'
};

/** Signed-in visitors see the payment instructions; administrators also see the price control. Everyone else sees neither. */
async function viewer(): Promise<{ signedIn: boolean; isAdmin: boolean; instructions: string; supportEmail: string }> {
  const anonymous = { signedIn: false, isAdmin: false, instructions: '', supportEmail: SITE.email };
  if (!isSupabaseConfigured()) return anonymous;
  try {
    const supabase = createClient();
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) return anonymous;
    const [adminRes, cfgRes] = await Promise.all([supabase.rpc('is_admin'), supabase.rpc('subscription_public_config')]);
    const cfg = (cfgRes.data ?? null) as { payment_instructions?: string; support_email?: string } | null;
    return {
      signedIn: true,
      isAdmin: adminRes.data === true,
      instructions: cfg?.payment_instructions?.trim() ?? '',
      supportEmail: cfg?.support_email?.trim() || SITE.email
    };
  } catch {
    return anonymous;
  }
}

const QUESTIONS = [
  { q: 'How do I upgrade?', a: 'Open Billing and pay by card through Paystack.' },
  { q: 'When does my plan start?', a: 'Once Paystack confirms the payment.' },
  { q: 'Does it renew automatically?', a: 'No. One card payment adds one month. Pay again before it ends.' },
  { q: 'What happens after my 3 trial agreements?', a: 'You can still view, finish and approve your existing agreements, but you cannot create new ones until you choose Pro (₦14,000 per month), Premium (₦36,000 per month), or pay ₦2,500 per agreement. Your trial does not restart.' },
  { q: 'What happens when my plan ends?', a: 'You return to your trial being used up. Nothing is deleted, but you cannot create new agreements until you choose Pro, Premium, or pay ₦2,500 per agreement.' }
];

export default async function PricingPage() {
  const v = await viewer();
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <header className="max-w-2xl">
          <h1 className="text-3xl sm:text-4xl">Simple pricing</h1>
          <p className="mt-3 text-muted">Try 3 agreements free. No card required. After your 3rd agreement, choose Pro ₦14,000/month, Premium ₦36,000/month, or ₦2,500 per agreement. Prices in naira.</p>
          {v.isAdmin ? (
            <Link href="/dashboard/admin/subscriptions#settings" className="btn-secondary mt-4"><ShieldCheck size={16} aria-hidden="true" /> Update prices (admin)</Link>
          ) : null}
        </header>

        <div className="mt-8"><PricingPlans mode="public" /></div>

        <section aria-labelledby="how-paid-plans-work" className="mt-12 grid gap-4 lg:grid-cols-2">
          <div className="card">
            <h2 id="how-paid-plans-work" className="text-xl">Paying by card through Paystack</h2>
            <p className="mt-2 text-sm text-ink">Pay by debit or credit card on Paystack&apos;s secure page. Your plan activates once Paystack confirms the payment.</p>
            <Link href="/dashboard/billing#card" className="btn-primary mt-5 w-full sm:w-auto">Go to Billing</Link>
          </div>
        </section>

        {/* Built in, every plan. */}
        <section aria-labelledby="more-features" className="mt-12 rounded-2xl border border-line bg-white p-6 shadow-sm">
          <h2 id="more-features" className="text-xl">Built in, every plan</h2>
          <p className="mt-2 text-sm text-muted">Included with every plan.</p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            <li className="text-sm text-ink"><span className="font-semibold text-navy">Deposit in one link</span> — approve and pay the deposit together.</li>
            <li className="text-sm text-ink"><span className="font-semibold text-navy">Live revision count</span> — both sides see revisions left.</li>
            <li className="text-sm text-ink"><span className="font-semibold text-navy">WhatsApp changes</span> — request changes where you chat.</li>
            <li className="text-sm text-ink"><span className="font-semibold text-navy">Verified proof</span> — time, code and record — saved.</li>
          </ul>
        </section>

        <section aria-labelledby="pricing-questions" className="mt-12">
          <h2 id="pricing-questions" className="text-2xl">Questions</h2>
          <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-white">
            {QUESTIONS.map((item) => (
              <details key={item.q} className="group p-4">
                <summary className="cursor-pointer text-sm font-semibold text-navy sm:text-base">{item.q}</summary>
                <p className="mt-2 text-sm text-ink">{item.a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted">More questions? <Link href="/contact" className="font-semibold text-brand">Contact us</Link>.</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
