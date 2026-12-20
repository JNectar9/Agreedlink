import Link from 'next/link';
import { Menu } from 'lucide-react';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { isSupabaseConfigured } from '@/lib/env';
import { createClient } from '@/lib/supabase/server';

const links = [
  { href: '/', label: 'Home' },
  { href: '/#how-it-works', label: 'How It Works' },
  { href: '/#features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/faqs', label: 'FAQs' },
  { href: '/contact', label: 'Contact' }
];

/** True when the visitor has a valid login. Any problem simply counts as signed out; it never signs anyone out. */
async function isSignedIn(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const {
      data: { user }
    } = await createClient().auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

export async function SiteHeader() {
  const signedIn = await isSignedIn();
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" aria-label="AgreedLink home"><Logo /></Link>
        <nav className="hidden items-center gap-6 text-sm font-medium text-ink lg:flex" aria-label="Main">
          {links.map((l) => (<Link key={l.href} href={l.href} className="hover:text-brand">{l.label}</Link>))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <ThemeToggle />
          <Link href="/demo" className="btn-secondary">Try Demo</Link>
          {signedIn ? (
            <Link href="/dashboard" className="btn-primary">Go to Dashboard</Link>
          ) : (
            <>
              <Link href="/signin" className="btn-secondary">Log in</Link>
              <Link href="/signup" className="btn-primary">Get Started</Link>
            </>
          )}
        </div>
        <details className="relative lg:hidden">
          <summary className="btn-secondary list-none cursor-pointer" aria-label="Open menu"><Menu size={18} aria-hidden="true" /> Menu</summary>
          <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-line bg-white p-2 shadow-lg">
            {links.map((l) => (<Link key={l.href} href={l.href} className="block rounded-xl px-3 py-3 text-sm font-medium hover:bg-brand-soft">{l.label}</Link>))}
            <div className="flex items-center justify-between px-3 py-2">
              <span className="text-sm font-medium text-navy">Appearance</span>
              <ThemeToggle />
            </div>
            <Link href="/demo" className="block rounded-xl px-3 py-3 text-sm font-medium hover:bg-brand-soft">Try Demo</Link>
            {signedIn ? (
              <Link href="/dashboard" className="btn-primary mt-1 w-full">Go to Dashboard</Link>
            ) : (
              <>
                <Link href="/signin" className="block rounded-xl px-3 py-3 text-sm font-medium hover:bg-brand-soft">Log in</Link>
                <Link href="/signup" className="btn-primary mt-1 w-full">Get Started</Link>
              </>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}
