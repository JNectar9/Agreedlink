'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { applyTheme, getStoredTheme, resolveTheme, THEME_CHANGE_EVENT } from '@/lib/theme';

/**
 * Header sun/moon toggle. Flips Light / Dark directly; System is chosen
 * in Settings. Shows the moon in light mode and the sun in dark mode.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const [resolved, setResolved] = useState<'light' | 'dark'>('light');

  useEffect(() => {
    const sync = () => {
      setResolved(resolveTheme(getStoredTheme()));
    };
    sync();
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const toggle = () => {
    applyTheme(resolved === 'dark' ? 'light' : 'dark');
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark"
      title={resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-navy transition-colors hover:bg-brand-soft ${className}`}
    >
      {resolved === 'dark' ? <Sun size={20} aria-hidden="true" /> : <Moon size={20} aria-hidden="true" />}
    </button>
  );
}
