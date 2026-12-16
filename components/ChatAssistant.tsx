'use client';
import { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { ASSISTANT_OPENING, QUICK_QUESTIONS } from '@/lib/support-knowledge';
import { SITE, whatsappLink } from '@/lib/site';
import { SUPPORT_CATEGORIES } from '@/lib/support';

type Msg = { role: 'user' | 'assistant'; text: string; time: string };

function stamp(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/**
 * AgreedLink Assistant — floating chat widget. Answers come from the
 * server API route, which answers from the structured knowledge base first
 * and only uses an AI provider when one is configured server-side.
 * The assistant never claims to be human and never gives legal advice.
 */
export function ChatAssistant() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([{ role: 'assistant', text: ASSISTANT_OPENING, time: stamp() }]);
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState('');
  const [showEscalate, setShowEscalate] = useState(false);
  const [escName, setEscName] = useState('');
  const [escEmail, setEscEmail] = useState('');
  const [escCategory, setEscCategory] = useState('general');
  const [escRef, setEscRef] = useState('');
  const [escMessage, setEscMessage] = useState('');
  const [escConsent, setEscConsent] = useState(true);
  const [escDone, setEscDone] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, typing, open]);

  useEffect(() => {
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);

  async function ask(text: string) {
    const clean = text.trim();
    if (!clean || typing) return;
    setError('');
    setMessages((m) => [...m, { role: 'user', text: clean.slice(0, 600), time: stamp() }]);
    setInput('');
    setTyping(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: clean.slice(0, 600), history: messages.slice(-8).map((m) => ({ role: m.role, text: m.text })) })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.answer) throw new Error(data.error ?? 'The assistant could not answer right now.');
      setMessages((m) => [...m, { role: 'assistant', text: String(data.answer), time: stamp() }]);
    } catch {
      setError('The assistant could not answer right now. Try again, or message us on WhatsApp.');
      setMessages((m) => [...m, { role: 'assistant', text: 'Sorry — I could not answer that just now. Please try again, or tap “Talk to a human” below.', time: stamp() }]);
    } finally {
      setTyping(false);
    }
  }

  async function submitEscalation(e: React.FormEvent) {
    e.preventDefault();
    if (escName.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(escEmail.trim()) || escMessage.trim().length < 5) {
      setError('Please add your name, a valid email, and a short description.');
      return;
    }
    setSending(true);
    setError('');
    try {
      const summary = escConsent ? messages.slice(-8).map((m) => `${m.role === 'user' ? 'You' : 'Assistant'}: ${m.text}`).join('\n') : '';
      const res = await fetch('/api/assistant/escalate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: escName.trim(), email: escEmail.trim(), category: escCategory, agreement_reference: escRef.trim(), message: escMessage.trim(), chat_summary: summary })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.reference) throw new Error('Could not submit the ticket.');
      setEscDone(`Your inquiry has been submitted. Reference: ${data.reference}. Our support team can follow up using the contact details you provided. For anything urgent, WhatsApp us on ${SITE.phone}.`);
      setMessages((m) => [...m, { role: 'assistant', text: `Your inquiry has been submitted. Reference: ${data.reference}. Our support team can follow up using the contact details you provided.`, time: stamp() }]);
      setShowEscalate(false);
    } catch {
      setError('Your ticket could not be submitted. Please try again, or message us on WhatsApp.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-3 z-40 flex flex-col items-end gap-3 sm:bottom-4 sm:right-4">
      {open ? (
        <div role="dialog" aria-label="AgreedLink Assistant chat" className="flex max-h-[70vh] w-[min(92vw,24rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-2xl">
          <div className="flex items-center justify-between bg-navy px-4 py-3 text-white">
            <div>
              <p className="text-sm font-semibold">AgreedLink Assistant</p>
              <p className="text-xs text-blue-200">AI support · quick answers · not a human</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10" aria-label="Close chat"><X size={18} aria-hidden="true" /></button>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto bg-page p-4">
            {messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm shadow-sm ${m.role === 'user' ? 'rounded-br-none bg-brand text-white' : 'rounded-bl-none bg-white text-ink'}`}>{m.text}</div>
                <span className="mt-1 text-[10px] text-muted">{m.role === 'user' ? 'You' : 'AgreedLink Assistant'} · {m.time}</span>
              </div>
            ))}
            {typing ? <p className="text-xs text-muted">Assistant is typing…</p> : null}
            <div ref={bottomRef} />
          </div>
          {error ? <p role="alert" className="border-t border-line bg-bad-bg px-4 py-2 text-xs text-bad">{error}</p> : null}
          {escDone ? <p role="status" className="border-t border-line bg-ok-bg px-4 py-2 text-xs text-ok">{escDone}</p> : null}
          <div className="border-t border-line bg-white px-3 py-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.slice(0, 4).map((q) => (
                <button key={q} type="button" onClick={() => ask(q)} disabled={typing} className="rounded-full border border-line bg-brand-soft px-2.5 py-1 text-xs font-medium text-navy hover:bg-brand-soft/70 disabled:opacity-60">{q}</button>
              ))}
              <button type="button" onClick={() => setShowEscalate((v) => !v)} className="rounded-full border border-line px-2.5 py-1 text-xs font-semibold text-brand">Talk to a human</button>
            </div>
          </div>
          {showEscalate ? (
            <form onSubmit={submitEscalation} className="space-y-2 border-t border-line bg-white p-3">
              <p className="text-xs font-semibold text-navy">WhatsApp is fastest: <a className="text-brand underline" href={whatsappLink('Hello AgreedLink, I need help.')} target="_blank" rel="noopener noreferrer">open WhatsApp</a>. Or leave a ticket:</p>
              <input value={escName} onChange={(e) => setEscName(e.target.value)} placeholder="Your name" maxLength={120} className="input !min-h-[40px]" />
              <input value={escEmail} onChange={(e) => setEscEmail(e.target.value)} type="email" placeholder="Your email" maxLength={254} className="input !min-h-[40px]" />
              <select value={escCategory} onChange={(e) => setEscCategory(e.target.value)} className="input !min-h-[40px]" aria-label="Inquiry category">
                {SUPPORT_CATEGORIES.map((c) => (<option key={c.id} value={c.id}>{c.label}</option>))}
              </select>
              <input value={escRef} onChange={(e) => setEscRef(e.target.value)} placeholder="Agreement reference (optional)" maxLength={120} className="input !min-h-[40px]" />
              <textarea value={escMessage} onChange={(e) => setEscMessage(e.target.value)} placeholder="What do you need help with?" rows={3} maxLength={2000} className="input" />
              <label className="flex items-start gap-2 text-xs text-muted">
                <input type="checkbox" checked={escConsent} onChange={(e) => setEscConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#1769FF]" />
                <span>Include a summary of this chat with my ticket.</span>
              </label>
              <button type="submit" disabled={sending} className="btn-primary w-full">{sending ? 'Sending…' : 'Submit ticket'}</button>
            </form>
          ) : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="flex gap-2 border-t border-line bg-white p-3"
          >
            <label htmlFor="assistant-input" className="sr-only">Ask about agreements, approval, pricing</label>
            <input id="assistant-input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about agreements, approval, pricing…" maxLength={600} className="input !min-h-[44px] flex-1" />
            <button type="submit" disabled={typing || !input.trim()} className="btn-primary !px-3" aria-label="Send message"><Send size={18} aria-hidden="true" /></button>
          </form>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? 'Close AgreedLink Assistant' : 'Ask AgreedLink AI'}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg hover:bg-brand-hover sm:h-14 sm:w-14"
      >
        {open ? <X size={26} aria-hidden="true" /> : <MessageCircle size={26} aria-hidden="true" />}
      </button>
    </div>
  );
}
