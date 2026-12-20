'use client';
import { useEffect, useState } from 'react';
import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { applyTheme, getStoredTheme, resolveTheme, THEME_CHANGE_EVENT, type ThemeChoice } from '@/lib/theme';

/**
 * Settings → Appearance. Three choices: Light, Dark, System (follows the
 * device). The choice is saved on this device and stays in sync with the
 * header sun/moon toggle. Each card shows a small picture of its own mode.
 */

type Option = { value: ThemeChoice; label: string; sub: string; Icon: typeof Sun };

const OPTIONS: Option[] = [
  { value: 'light', label: 'Light', sub: 'Bright, like today.', Icon: Sun },
  { value: 'dark', label: 'Dark', sub: 'Easy on the eyes at night.', Icon: Moon },
  { value: 'system', label: 'System', sub: 'Follows your phone or computer.', Icon: Monitor }
];

/** A tiny fake app screen. Colours are fixed so each card always shows its own mode. */
function Thumb({ mode }: { mode: ThemeChoice }) {
  if (mode === 'system') {
    return (
      <div className="flex h-16 overflow-hidden rounded-lg border border-line" aria-hidden="true">
        <div className="flex-1 p-1.5" style={{ background: '#f5f7fc' }}>
          <div className="h-2.5 rounded-sm" style={{ background: '#ffffff' }} />
          <div className="mt-1.5 h-1.5 w-4/5 rounded-sm" style={{ background: '#c9d6ee' }} />
          <div className="mt-1 h-1.5 w-3/5 rounded-sm" style={{ background: '#c9d6ee' }} />
        </div>
        <div className="flex-1 p-1.5" style={{ background: '#060f22' }}>
          <div className="h-2.5 rounded-sm" style={{ background: '#0e1d3a' }} />
          <div className="mt-1.5 h-1.5 w-4/5 rounded-sm" style={{ background: '#33507f' }} />
          <div className="mt-1 h-1.5 w-3/5 rounded-sm" style={{ background: '#33507f' }} />
        </div>
      </div>
    );
  }
  const dark = mode === 'dark';
  return (
    <div className="h-16 rounded-lg border border-line p-1.5" style={{ background: dark ? '#060f22' : '#f5f7fc' }} aria-hidden="true">
      <div className="flex items-center gap-1 rounded-sm px-1 py-1" style={{ background: dark ? '#0e1d3a' : '#ffffff' }}>
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: dark ? '#2f6bff' : '#155eef' }} />
        <span className="h-1.5 w-8 rounded-sm" style={{ background: dark ? '#33507f' : '#c9d6ee' }} />
      </div>
      <div className="mt-1.5 rounded-sm p-1.5" style={{ background: dark ? '#0e1d3a' : '#ffffff' }}>
        <div className="h-1.5 w-4/5 rounded-sm" style={{ background: dark ? '#33507f' : '#c9d6ee' }} />
        <div className="mt-1 h-1.5 w-3/5 rounded-sm" style={{ background: dark ? '#33507f' : '#c9d6ee' }} />
      </div>
    </div>
  );
}

export function AppearancePicker() {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  const [resolved, setResolved] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const sync = () => {
      const stored = getStoredTheme();
      setChoice(stored);
      setResolved(resolveTheme(stored));
    };
    sync();
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return (
    <section className="card space-y-4" aria-labelledby="appearance-h">
      <div>
        <h2 id="appearance-h" className="text-lg">Appearance</h2>
        <p className="hint">Choose how AgreedLink looks on this device.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Appearance">
        {OPTIONS.map(({ value, label, sub, Icon }) => {
          const selected = choice === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => applyTheme(value)}
              className={`relative rounded-2xl border-2 p-3 text-left transition-colors ${selected ? 'border-brand bg-brand-soft/50' : 'border-line bg-white hover:bg-brand-soft/40'}`}
            >
              <Thumb mode={value} />
              <span className="mt-3 flex items-center gap-2 text-sm font-semibold text-navy">
                <Icon size={16} className="text-brand" aria-hidden="true" /> {label}
              </span>
              <span className="mt-0.5 block text-xs text-muted">{sub}</span>
              <span
                aria-hidden="true"
                className={`absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-full border ${selected ? 'border-brand bg-brand text-white' : 'border-line bg-white'}`}
              >
                {selected ? <Check size={12} strokeWidth={3} /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted">
        {choice === 'system'
          ? `Following your device — right now that is ${resolved === 'dark' ? 'Dark' : 'Light'}.`
          : `You are seeing ${resolved === 'dark' ? 'Dark' : 'Light'} mode.`}
      </p>
    </section>
  );
}
