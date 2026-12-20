import { MessageCircle, Bot, Send, Clock } from 'lucide-react';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { ChatAssistant } from '@/components/ChatAssistant';
import { OpenAssistantButton } from '@/components/OpenAssistantButton';
import { SITE, whatsappAvailable, whatsappLink } from '@/lib/site';
import { SUPPORT_CATEGORIES } from '@/lib/support';
import { sendContactAction } from './actions';

export const metadata = { title: 'Contact us' };
export const dynamic = 'force-dynamic';

export default function ContactPage({ searchParams }: { searchParams: { error?: string; sent?: string } }) {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-4 py-12">
        <div className="max-w-2xl">
          <h1 className="text-3xl sm:text-4xl">We&apos;re Here to Help.</h1>
          <p className="mt-3 text-muted">Have questions about AgreedLink? Need help with an agreement, approval, deposit or your account? Our support team is ready to assist.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a href="#contact-form" className="btn-primary">Start a Conversation</a>
            <OpenAssistantButton className="btn-secondary">Chat with AgreedLink AI</OpenAssistantButton>
          </div>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <div className="card">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#128c4a]/10 text-[#128c4a] dark:bg-[#25D366]/15 dark:text-[#25D366]" aria-hidden="true"><MessageCircle size={20} /></span>
            <h2 className="mt-3 text-lg">WhatsApp Support</h2>
            <p className="mt-1 text-sm text-muted">Message the AgreedLink team directly. Best for quick help with an agreement.</p>
            <p className="mt-3 font-semibold text-navy">{SITE.phone}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {whatsappAvailable ? <a className="btn-secondary !min-h-[40px] !px-3 !py-1 text-xs" href={whatsappLink('Hello AgreedLink, I need help with my agreement.')} target="_blank" rel="noopener noreferrer">Open WhatsApp</a> : null}
              <a className="btn-secondary !min-h-[40px] !px-3 !py-1 text-xs" href={`tel:${SITE.phone}`}>Call</a>
            </div>
          </div>
          <div className="card">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true"><Bot size={20} /></span>
            <h2 className="mt-3 text-lg">Need an Answer Right Now?</h2>
            <p className="mt-1 text-sm text-muted">Chat with our AI assistant for quick answers about AgreedLink, account setup, agreements, approvals and payments.</p>
            <p className="mt-3 text-xs text-muted">AI assistant, not a human. It will offer WhatsApp or a support ticket when it can&apos;t help.</p>
            <OpenAssistantButton className="btn-primary mt-3 !min-h-[40px] !px-3 !py-1 text-xs">Start AI Chat</OpenAssistantButton>
          </div>
          <div className="card">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true"><Send size={20} /></span>
            <h2 className="mt-3 text-lg">Send an Inquiry</h2>
            <p className="mt-1 text-sm text-muted">Use the form below for account, billing or partnership questions. You get a reference number.</p>
            <p className="mt-3 text-xs text-muted">No support email is published yet. WhatsApp is the fastest way to reach us.</p>
            <a href="#contact-form" className="btn-secondary mt-3 !min-h-[40px] !px-3 !py-1 text-xs">Write to us</a>
          </div>
        </div>

        <div id="contact-form" className="card mt-10 scroll-mt-20">
          <h2 className="text-xl">Send us a message</h2>
          <p className="mt-1 text-sm text-muted">Tell us what happened. Short is fine. Don&apos;t send passwords or card details.</p>
          {searchParams.sent ? (
            <div className="mt-4">
              <Notice ok={`Thank you. Your inquiry has been submitted. Reference: ${searchParams.sent}. Our support team can follow up using the contact details you provided.`} />
              <p className="mt-3 text-sm text-muted">For anything urgent, message us on WhatsApp: {SITE.phone}.</p>
            </div>
          ) : (
            <form action={sendContactAction} className="mt-4 space-y-4">
              <Notice error={searchParams.error} />
              <input type="hidden" name="ts" value={Date.now()} />
              <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
                <label htmlFor="company_site">Leave this empty</label>
                <input id="company_site" name="company_site" tabIndex={-1} autoComplete="off" />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label htmlFor="name" className="label">Full name</label><input id="name" name="name" required maxLength={100} autoComplete="name" className="input" /></div>
                <div><label htmlFor="email" className="label">Email address</label><input id="email" name="email" type="email" required maxLength={254} autoComplete="email" className="input" /></div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="category" className="label">Inquiry category</label>
                  <select id="category" name="category" required className="input" defaultValue="general">
                    {SUPPORT_CATEGORIES.map((c) => (<option key={c.id} value={c.id}>{c.label}</option>))}
                  </select>
                </div>
                <div><label htmlFor="subject" className="label">Subject</label><input id="subject" name="subject" required minLength={2} maxLength={150} placeholder="e.g. My client cannot open the approval link" className="input" /></div>
              </div>
              <div>
                <label htmlFor="phone" className="label">WhatsApp number (optional)</label>
                <input id="phone" name="phone" type="tel" maxLength={20} autoComplete="tel" placeholder="+234 802 986 4569" className="input" />
                <p className="hint">So we can reply to you on WhatsApp. Leave it blank if you prefer email.</p>
              </div>
              <div><label htmlFor="message" className="label">Message</label><textarea id="message" name="message" required minLength={10} maxLength={5000} rows={5} className="input" /></div>
              <SubmitButton pendingText="Sending…">Send inquiry</SubmitButton>
              <p className="hint">We store your name, email, phone number (if given), and message so we can reply. See the Privacy Policy.</p>
            </form>
          )}
          <p className="mt-4 flex items-start gap-2 text-xs text-muted"><Clock size={14} className="mt-0.5 shrink-0" aria-hidden="true" /> We do not promise a response time. For anything urgent about an agreement, contact the person who sent it to you.</p>
        </div>
      </main>
      <SiteFooter />
      <ChatAssistant />
    </>
  );
}
