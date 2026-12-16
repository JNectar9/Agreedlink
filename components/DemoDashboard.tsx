'use client';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, RotateCcw } from 'lucide-react';
import { DEMO_AGREEMENTS, type DemoAgreement } from '@/lib/demo-data';

/**
 * Interactive demo dashboard — SAMPLE DATA ONLY. Nothing here is a real
 * agreement, customer or payment. It never reads the database and never
 * changes a real agreement or setting. "Reset demo" restores the sample data.
 */
export function DemoDashboard() {
  const [agreements, setAgreements] = useState<DemoAgreement[]>(DEMO_AGREEMENTS);
  const [selected, setSelected] = useState<DemoAgreement>(DEMO_AGREEMENTS[0]);
  const [notice, setNotice] = useState('');

  function approve(id: string) {
    setAgreements((list) => list.map((a) => (a.id === id ? { ...a, status: 'Approved' as const } : a)));
    setSelected((a) => (a.id === id ? { ...a, status: 'Approved' as const } : a));
    setNotice('Demo: agreement approved as the client. This is sample data — nothing real changed.');
  }

  function reset() {
    setAgreements(DEMO_AGREEMENTS);
    setSelected(DEMO_AGREEMENTS[0]);
    setNotice('Demo reset to the original sample data.');
  }

  return (
    <>
      {notice ? <p role="status" className="mt-4 rounded-xl border border-line bg-ok-bg p-3 text-sm text-ok">{notice}</p> : null}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-3">
          {agreements.map((a) => (
            <button key={a.id} type="button" onClick={() => setSelected(a)} className={`card w-full !p-4 text-left ${selected.id === a.id ? '!border-brand ring-2 ring-brand/20' : ''}`}>
              <span className="flex items-center justify-between gap-2">
                <span className="font-bold text-navy">{a.project}</span>
                <span className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-navy">{a.status}</span>
              </span>
              <span className="mt-1 block text-sm text-muted">{a.client} · {a.total} · {a.revisions}</span>
            </button>
          ))}
          <button type="button" onClick={reset} className="btn-secondary w-full"><RotateCcw size={16} aria-hidden="true" /> Reset demo</button>
          <Link href="/signup" className="btn-primary w-full">Create your own agreement</Link>
          <Link href="/" className="btn-secondary w-full">Back to homepage</Link>
        </div>
        <div className="card">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Sample agreement</p>
          <h2 className="mt-2 text-2xl">{selected.project}</h2>
          <p className="mt-1 text-sm text-muted">{selected.client} · Version 1</p>
          <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-xl border border-line p-3"><dt className="text-xs text-muted">Total price</dt><dd className="mt-1 text-lg font-extrabold text-navy">{selected.total}</dd></div>
            <div className="rounded-xl border border-line p-3"><dt className="text-xs text-muted">Deposit (50%)</dt><dd className="mt-1 text-lg font-extrabold text-navy">{selected.deposit}</dd></div>
            <div className="rounded-xl border border-line p-3"><dt className="text-xs text-muted">Status</dt><dd className="mt-1 font-semibold text-navy">{selected.status}</dd></div>
            <div className="rounded-xl border border-line p-3"><dt className="text-xs text-muted">Revisions</dt><dd className="mt-1 font-semibold text-navy">{selected.revisions}</dd></div>
          </dl>
          {selected.change ? (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-brand-soft p-3 text-sm text-navy"><CheckCircle2 size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden="true" /> {selected.change}</p>
          ) : null}
          <p className="mt-4 text-sm text-muted">As the client, you can approve this agreement. Approval records the name and time — it does not verify identity.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => approve(selected.id)} disabled={selected.status === 'Approved'} className="btn-primary">Approve agreement</button>
            <Link href="/contact" className="btn-secondary">Ask a question</Link>
          </div>
          <p className="mt-4 text-xs text-muted">Demo only. Approve + deposit payment in one link is being built and tested, so the demo records the deposit in the agreement instead of taking a payment.</p>
        </div>
      </div>
    </>
  );
}
