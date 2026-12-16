import Link from 'next/link';
import { ArrowRight, CheckCircle2, FileText, GitCompare, History, Link2, ListChecks, MessageCircle, RefreshCw, ShieldCheck, Sparkles, Users, Wallet } from 'lucide-react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { HeroPreview } from '@/components/HeroPreview';
import { EXAMPLE_AGREEMENTS } from '@/lib/plans';
import { ChatAssistant } from '@/components/ChatAssistant';

export const dynamic = 'force-dynamic';

const problems = [
  { title: 'What did we originally agree on?', body: 'Without a shared record, each side remembers the scope a little differently.' },
  { title: 'The scope changed — but who approved it?', body: 'Extra work starts, and nobody agreed the new price or deadline in writing.' },
  { title: 'Was that extra revision included?', body: 'A written revision limit makes it easy to see when new work starts.' },
  { title: 'When is the deposit due?', body: 'Payment expectations are not properly documented, so money becomes awkward.' },
  { title: 'Where was that decision made?', body: 'Important decisions are scattered across WhatsApp messages and emails.' }
];

const steps = [
  { title: 'Create an agreement', body: 'Define the work, deliverables, price, deposit, responsibilities and deadline.' },
  { title: 'Share and get approval', body: 'Send one link to your customer so they can review and approve the agreement.' },
  { title: 'Manage the work and changes', body: 'Keep records of requested changes, updated prices, deadlines and project decisions.' }
];

const features = [
  { title: 'Agreement creation', body: 'Write the work, price and deadline in one clear agreement.', Icon: FileText },
  { title: 'Customer approval links', body: 'Your client approves without creating an account.', Icon: Link2 },
  { title: 'Electronic acceptance records', body: 'Every approval is saved with a name and time.', Icon: ShieldCheck },
  { title: 'Deposit and payment terms', body: 'Record the deposit and payment terms in the agreement.', Icon: Wallet },
  { title: 'Change management', body: 'Changes are proposed, compared and approved in writing.', Icon: GitCompare },
  { title: 'Agreement version history', body: 'Every version stays in one complete history.', Icon: History },
  { title: 'Project and deliverable tracking', body: 'See what was agreed, what changed, and what is left.', Icon: ListChecks },
  { title: 'Client records', body: 'Keep every client and their agreements in one place.', Icon: Users }
];

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        {/* Hero — the protected title is unchanged. */}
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
              <p className="mt-4 text-xl font-bold text-navy">Agree on the work. Protect every commitment.</p>
              <p className="mt-3 max-w-lg text-base text-muted sm:text-lg">
                AgreedLink helps freelancers and small businesses put their agreements in writing, get client approval, manage changes and collect deposits through one simple link.
              </p>
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Link href="/signup" className="btn-primary px-6">Get Started <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link href="/demo" className="btn-secondary px-6">Try Demo</Link>
              </div>
              <p className="mt-5 flex items-center gap-1.5 text-xs font-medium text-muted"><CheckCircle2 size={15} className="text-brand" aria-hidden="true" /> Try 3 agreements free · No card required</p>
            </div>
            <div className="animate-fade-up [animation-delay:150ms]"><HeroPreview /></div>
          </div>
        </section>

        {/* Problem and solution */}
        <section className="mx-auto max-w-6xl px-4 py-14 sm:py-16">
          <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
          <h2 className="mt-3 max-w-xl text-3xl font-extrabold text-navy sm:text-4xl">Small misunderstandings can become expensive</h2>
          <p className="mt-3 max-w-2xl text-muted">AgreedLink brings every decision together in one place — so both sides look at the same facts.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {problems.slice(0, 3).map((p) => (<div key={p.title} className="card"><h3 className="text-lg">{p.title}</h3><p className="mt-2 text-sm text-muted">{p.body}</p></div>))}
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {problems.slice(3).map((p) => (<div key={p.title} className="card"><h3 className="text-lg">{p.title}</h3><p className="mt-2 text-sm text-muted">{p.body}</p></div>))}
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="scroll-mt-16 bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4">
            <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
            <h2 className="mt-3 text-3xl font-extrabold text-navy sm:text-4xl">How AgreedLink works</h2>
            <p className="mt-3 max-w-2xl text-muted">Three steps. One link.</p>
            <ol className="mt-8 grid gap-4 md:grid-cols-3">
              {steps.map((s, i) => (
                <li key={s.title} className="relative rounded-2xl border border-line bg-page p-5 shadow-sm">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-sm font-bold text-white" aria-hidden="true">{i + 1}</span>
                  <h3 className="mt-3 text-lg">{s.title}</h3>
                  <p className="mt-1 text-sm text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:py-16">
          <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
          <p className="mt-3 text-sm font-semibold text-navy">Features</p>
          <h2 className="mt-1 text-3xl font-extrabold text-navy sm:text-4xl">Everything you need to prove what was agreed</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ title, body, Icon }) => (
              <li key={title} className="card !p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true"><Icon size={20} /></span>
                <h3 className="mt-3 text-base">{title}</h3>
                <p className="mt-1 text-sm text-muted">{body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 rounded-xl border border-line bg-white p-4 text-sm text-muted">
            Being built and tested — not live yet: approve + deposit payment in one link, the live revision counter, WhatsApp-native change requests, and verified proof. Today you can record the deposit in the agreement, track changes and versions, and share links by WhatsApp.
          </p>
        </section>

        {/* Who it is for */}
        <section className="bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4">
            <span aria-hidden="true" className="block h-0.5 w-12 bg-brand" />
            <h2 className="mt-3 text-3xl font-extrabold text-navy sm:text-4xl">Who AgreedLink is for</h2>
            <div className="mt-8 grid gap-4 md:grid-cols-2">
              <div className="card">
                <h3 className="text-lg">Freelancers and independent professionals</h3>
                <p className="mt-2 text-sm text-muted">For developers, designers, consultants, marketers and other service providers who want clear agreements with their clients.</p>
              </div>
              <div className="card">
                <h3 className="text-lg">Small businesses and service providers</h3>
                <p className="mt-2 text-sm text-muted">For businesses that need a simple way to document customer requirements, pricing, deadlines and approvals.</p>
              </div>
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
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> 50% deposit: {ex.deposit}</li>
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> {ex.revisions} revision{ex.revisions === '1' ? '' : 's'} included</li>
                  <li className="flex items-center gap-1.5"><CheckCircle2 size={15} className="shrink-0 text-brand" aria-hidden="true" /> Agreed change {ex.change} → {ex.newTotal}</li>
                </ul>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">Examples — sample data for illustration only. Amounts are fixed examples, not converted prices.</p>
        </section>

        {/* FAQ call-to-action (no long FAQ on the homepage) + pricing link */}
        <section className="mx-auto max-w-6xl px-4 pb-14">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card flex flex-col items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl">Have questions about AgreedLink?</h2>
                <p className="mt-2 text-sm text-muted">Find answers to common questions about agreements, approvals, deposits and using the platform.</p>
              </div>
              <Link href="/faqs" className="btn-secondary">Explore FAQs <MessageCircle size={16} aria-hidden="true" /></Link>
            </div>
            <div className="card flex flex-col items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl">Simple pricing, in naira</h2>
                <p className="mt-2 text-sm text-muted">Trial ₦0 for 3 agreements. Then Pro, Premium, or ₦2,500 per agreement. See the full Pricing page.</p>
              </div>
              <Link href="/pricing" className="btn-secondary">View Pricing <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        {/* Closing banner */}
        <section className="px-4 pb-14">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-navy px-6 py-10 sm:px-10">
            <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand/30 blur-2xl" />
            <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
              <div className="max-w-2xl">
                <h2 className="text-2xl !text-white sm:text-3xl">Stop relying on verbal agreements. Start working with clarity.</h2>
                <p className="mt-2 text-blue-100">Put your work, pricing and client approvals in one place with AgreedLink.</p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/signup" className="btn-primary shrink-0 px-6">Create Your Agreement <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link href="/demo" className="btn-secondary shrink-0 px-6 !bg-white/10 !text-white hover:!bg-white/20">Try the Demo</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
      <ChatAssistant />
    </>
  );
}
