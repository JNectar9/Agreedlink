import Link from 'next/link';
import { ArrowRight, CheckCircle2, Clock, GitCompare, History, Link2, ListChecks, MessageCircle, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { HeroPreview } from '@/components/HeroPreview';
import { HomePricing } from '@/components/HomePricing';
import { Faq } from '@/components/Faq';
import { FAQ } from '@/lib/faq';
import { EXAMPLE_AGREEMENTS } from '@/lib/plans';
import { loadPublicPricing } from '@/lib/public-pricing';

export const dynamic = 'force-dynamic';

// Three highlights only. Public links and "work with confidence" are covered in the feature list further down.
const highlights = [
  { title: 'Get Client Approval', body: 'Share your work and get a clear yes — recorded with a name and timestamp.', Icon: ShieldCheck },
  { title: 'Manage Changes', body: 'Price, date and scope changes are proposed, compared and approved in writing.', Icon: GitCompare },
  { title: 'Track Everything', body: 'Every version and decision stays in one complete history.', Icon: History }
];

const flow = [
  { title: 'AGREE', body: 'Price, work, date — one link.' },
  { title: 'VERIFY', body: 'Client approves. Proof saved.' },
  { title: 'WORK', body: 'Deposit paid. Updates shared.' },
  { title: 'PAY', body: 'Changes priced. Balance paid.' }
];

const builtIn = [
  { title: 'Deposit in one link', body: 'Approve and pay the deposit together.' },
  { title: 'Live revision count', body: 'Both sides see revisions left.' },
  { title: 'WhatsApp changes', body: 'Request changes where you chat.' },
  { title: 'Verified proof', body: 'Time, code and record — saved.' }
];

const clientSteps = [
  { title: 'Open the link', body: 'No account, no app to install. It works on any phone or computer.' },
  { title: 'Review the terms', body: 'Scope, price, deadline and revisions — all in one place.' },
  { title: 'Approve or ask', body: 'Approve, ask a question or decline. You are notified of the decision.' }
];

const problems = [
  { title: 'What did we originally agree on?', body: 'Without a shared record, each side remembers the scope a little differently.' },
  { title: 'Was that extra revision included?', body: 'A written revision limit makes it easy to see when new work starts.' },
  { title: 'Did we agree to the new price and deadline?', body: 'Changes recorded with a decision give both sides one place to look.' }
];

const features = [
  { title: 'Public approval links', body: 'Clients approve without creating an account. Send by WhatsApp, email, or any app.', Icon: Link2 },
  { title: 'Locked approved versions', body: 'Once approved, terms cannot be silently edited. Changes need a new approval.', Icon: ShieldCheck },
  { title: 'Revision limits in writing', body: 'State what counts as a revision — and what is not included.', Icon: ListChecks },
  { title: 'Change requests', body: 'Compare current and proposed price, date, and scope side by side.', Icon: GitCompare },
  { title: 'Updated prices and deadlines', body: 'Current terms always match the last approved version.', Icon: RefreshCw },
  { title: 'Activity history', body: 'Every action is logged with who did it, what changed, and when.', Icon: History },
  { title: 'Link opened status', body: 'See when a link was first and last opened.', Icon: Clock },
  { title: 'Notifications and templates', body: 'Know the moment a customer decides, and start faster from a template.', Icon: MessageCircle }
];

export default async function HomePage() {
  const pricing = await loadPublicPricing();

  // The payment answer follows what is actually switched on, so the page never promises a method that is not live.
  const payAnswer = pricing.paystackEnabled
    ? 'You can pay by card through Paystack. Pro is ₦14,000 per month and Premium is ₦36,000 per month. A card payment activates your plan once Paystack confirms it. Sign in and open Billing to choose.'
    : 'Online card payment through Paystack is not available yet.';
  const faqItems = FAQ.map((item) => (item.q === 'How do I pay for Pro or Premium?' ? { q: 'How do I pay for Pro or Premium?', a: payAnswer } : item));

  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-gradient-to-b from-white to-brand-soft">
          <div aria-hidden="true" className="absolute -right-32 top-4 hidden h-[560px] w-[560px] rounded-full bg-brand/10 lg:block" />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:py-16 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:py-20">
            <div className="animate-fade-up">
              <p className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy shadow-sm">
                <Sparkles size={14} className="text-brand" aria-hidden="true" /> For Freelancers &amp; Small Businesses
              </p>
              <h1 className="mt-5 text-4xl font-extrabold leading-[1.08] text-navy sm:text-5xl lg:text-[3.4rem]">
                No more
                <span className="block text-brand">&ldquo;I never said that.&rdquo;</span>
              </h1>
              <p className="mt-5 max-w-lg text-base text-muted sm:text-lg">
                Agree the work. Get the deposit. Prove every change — in one link.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/signup" className="btn-primary px-6">Try 3 agreements free <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link href="#examples" className="btn-secondary px-6">See a client page</Link>
              </div>
              <p className="mt-5 flex items-center gap-1.5 text-xs font-medium text-muted"><CheckCircle2 size={15} className="text-brand" aria-hidden="true" /> No card required</p>
            </div>
            <div className="animate-fade-up [animation-delay:150ms]"><HeroPreview /></div>
          </div>
        </section>

        {/* Three highlights */}
        <section className="mx-auto max-w-6xl px-4 pb-4 pt-8 sm:pt-10">
          <ul className="grid divide-y divide-line rounded-2xl border border-line bg-white/80 shadow-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {highlights.map(({ title, body, Icon }) => (
              <li key={title} className="flex flex-col items-center px-5 py-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand" aria-hidden="true"><Icon size={24} /></span>
                <h2 className="mt-3 text-base font-bold text-navy">{title}</h2>
                <p className="mt-1 max-w-[18rem] text-sm text-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* How it works — AGREE → VERIFY → WORK → PAY */}
        <section id="how-it-works" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-16">
          <div className="text-center">
            <span aria-hidden="true" className="mx-auto block h-0.5 w-12 bg-brand" />
            <h2 className="mt-3 text-3xl font-extrabold text-navy sm:text-4xl">One link, start to finish</h2>
          </div>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {flow.map(({ title, body }, i) => (
              <li key={title} className="relative rounded-2xl border border-line bg-white p-5 text-center shadow-sm">
                <span className="absolute -top-3 left-1/2 flex h-7 w-7 -translate-x-1/2 items-center justify-center rounded-full bg-brand text-xs font-bold text-white" aria-hidden="true">{i + 1}</span>
                <p className="mt-2 text-sm font-extrabold tracking-wide text-brand">{title}</p>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* What your client sees */}
        <section className="bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4">
            <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
            <p className="mt-3 text-sm font-semibold text-navy">For your client</p>
            <h2 className="mt-1 max-w-xl text-3xl font-extrabold text-navy sm:text-4xl">For your client, it&apos;s just one link</h2>
            <p className="mt-3 max-w-2xl text-muted">No signup. Your client opens the link, reviews it, and decides.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {clientSteps.map((s, i) => (
                <div key={s.title} className="card">
                  <p className="text-xs font-bold uppercase tracking-wide text-brand">Step {i + 1}</p>
                  <h3 className="mt-2 text-lg">{s.title}</h3>
                  <p className="mt-2 text-sm text-muted">{s.body}</p>
                </div>
              ))}
            </div>
            {/* Example of what a client sees — Version 1, sample data for illustration only. */}
            <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-line bg-page p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-base font-bold text-navy">Website Redesign</p>
                <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">Version 1</span>
              </div>
              <p className="mt-1 text-sm text-muted">5 pages · 14 days · 2 revisions included</p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <p className="text-2xl font-extrabold text-navy">₦450,000</p>
                <span className="rounded-full bg-brand px-4 py-2 text-xs font-semibold text-white">Approve agreement</span>
              </div>
              <p className="mt-3 text-xs text-muted">Example — sample data for illustration. Approval records the name and time; it does not verify identity.</p>
            </div>
          </div>
        </section>

        {/* Examples — fixed sample amounts, never converted */}
        <section id="examples" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-16">
          <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
          <p className="mt-3 text-sm font-semibold text-navy">Examples</p>
          <h2 className="mt-1 text-3xl font-extrabold text-navy sm:text-4xl">Agreements in any currency</h2>
          <p className="mt-3 max-w-2xl text-muted">Same link, your country, your price.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {EXAMPLE_AGREEMENTS.map((ex) => (
              <li key={ex.country} className="card !p-5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-base font-bold text-navy">{ex.project}</p>
                  <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">{ex.country} · {ex.currency}</span>
                </div>
                <p className="mt-3 text-2xl font-extrabold text-navy">{ex.price}</p>
                <ul className="mt-3 space-y-1.5 text-sm text-muted">
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Approved</li>
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> 50% deposit paid: {ex.deposit}</li>
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> {ex.revisions} revision{ex.revisions === '1' ? '' : 's'} included</li>
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Agreed change {ex.change} → {ex.newTotal}</li>
                </ul>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">Examples — sample data for illustration only. Amounts are fixed examples, not converted prices.</p>
        </section>

        {/* Pricing */}
        <section id="pricing" className="scroll-mt-16 bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4">
            <div className="text-center">
              <span aria-hidden="true" className="mx-auto block h-0.5 w-12 bg-brand" />
              <h2 className="mt-3 text-3xl font-extrabold text-navy sm:text-4xl">Simple, Transparent Pricing</h2>
              <p className="mx-auto mt-2 max-w-xl text-muted">Try 3 agreements free. No card required. Prices in naira. Upgrade anytime. No automatic renewal.</p>
            </div>
            <div className="mt-10"><HomePricing pricing={pricing} /></div>
          </div>
        </section>

        {/* What you get */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-16">
          <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
          <p className="mt-3 text-sm font-semibold text-navy">Features</p>
          <h2 className="mt-1 text-2xl sm:text-3xl">Everything you need to prove what was agreed</h2>
          <p className="mt-3 max-w-2xl text-muted">Agree the work, track changes, keep the record.</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ title, body, Icon }) => (
              <li key={title} className="card !p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true"><Icon size={20} /></span>
                <h3 className="mt-3 text-base">{title}</h3>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </li>
            ))}
          </ul>
          <div className="mt-8 rounded-2xl border border-line bg-white p-6 shadow-sm">
            <h3 className="text-base font-bold text-navy">Built in, every plan</h3>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {builtIn.map((f) => (
                <li key={f.title} className="text-sm text-muted"><span className="font-semibold text-navy">{f.title}</span> — {f.body}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Why */}
        <section className="bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4">
            <h2 className="max-w-xl text-2xl sm:text-3xl">Small misunderstandings can become expensive.</h2>
            <p className="mt-3 max-w-2xl text-muted">A clear record gives both sides the same facts about scope, revisions, price, and dates.</p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {problems.map((p) => (<div key={p.title} className="card"><h3 className="text-lg">{p.title}</h3><p className="mt-2 text-sm text-muted">{p.body}</p></div>))}
            </div>
          </div>
        </section>

        <section id="faq" className="mx-auto max-w-3xl scroll-mt-16 px-4 py-14 sm:py-16">
          <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
          <p className="mt-3 text-sm font-semibold text-navy">Questions</p>
          <h2 className="mt-1 text-2xl sm:text-3xl">Frequently asked questions</h2>
          <div className="mt-6"><Faq items={faqItems} /></div>
        </section>

        {/* Closing banner */}
        <section className="px-4 pb-14">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-navy px-6 py-10 sm:px-10">
            <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand/30 blur-2xl" />
            <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <h2 className="text-2xl !text-white sm:text-3xl">Start every project with clarity and confidence.</h2>
                <p className="mt-2 text-blue-100">Try 3 agreements free. No card required. After your 3rd agreement, choose Pro, Premium, or ₦2,500 per agreement. Your client needs no account to approve it.</p>
              </div>
              <Link href="/signup" className="btn-primary shrink-0 px-6">Try 3 agreements free <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
