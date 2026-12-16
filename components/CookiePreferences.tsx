'use client';
import { useState } from 'react';

/** Cookie preference controls for the Cookie Policy page. */
export function CookiePreferences() {
  const [choice, setChoice] = useState<'all' | 'essential' | 'custom' | null>(null);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  return (
    <div className="mx-auto -mt-6 max-w-3xl px-4 pb-12">
      <div className="card">
        <h2 className="text-lg">Cookie preferences</h2>
        <p className="mt-1 text-sm text-muted">Essential cookies are always on. Choose what else you allow.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={() => { setChoice('all'); setAnalytics(true); setMarketing(true); }} className="btn-primary">Accept all</button>
          <button type="button" onClick={() => { setChoice('essential'); setAnalytics(false); setMarketing(false); }} className="btn-secondary">Reject non-essential</button>
          <button type="button" onClick={() => setChoice('custom')} className="btn-secondary">Manage preferences</button>
        </div>
        {choice === 'custom' ? (
          <div className="mt-4 space-y-3 text-sm">
            <label className="flex items-start gap-2"><input type="checkbox" checked disabled className="mt-0.5 h-5 w-5 accent-[#1769FF]" /><span><span className="font-semibold text-navy">Essential cookies</span> — always on. Authentication, security and sessions.</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#1769FF]" /><span><span className="font-semibold text-navy">Analytics cookies</span> — help us understand how visitors use the website, where implemented.</span></label>
            <label className="flex items-start gap-2"><input type="checkbox" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-0.5 h-5 w-5 accent-[#1769FF]" /><span><span className="font-semibold text-navy">Marketing cookies</span> — used for marketing or advertising measurement, where implemented.</span></label>
            <p role="status" className="text-xs text-muted">Your choice is saved on this device. AgreedLink does not claim to use analytics or marketing cookies unless they are actually installed.</p>
          </div>
        ) : choice ? (
          <p role="status" className="mt-4 text-sm text-ok">
            {choice === 'all' ? 'All cookies accepted.' : 'Only essential cookies are on. Non-essential cookies are off.'}
          </p>
        ) : null}
      </div>
    </div>
  );
}
