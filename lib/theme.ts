/**
 * Theme: Light / Dark / System. The choice lives in localStorage only —
 * no database migration, no env vars. The `dark` class on <html> drives
 * Tailwind's dark: variants and the CSS variables in globals.css.
 * Default is System, so a first-time visitor follows their device.
 */

export type ThemeChoice = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'agreedlink-theme';
export const THEME_CHANGE_EVENT = 'agreedlink-theme-change';

export function getStoredTheme(): ThemeChoice {
  if (typeof window === 'undefined') return 'system';
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark' || value === 'system') return value;
  } catch {
    // Storage blocked (private mode): fall back to System.
  }
  return 'system';
}

export function resolveTheme(choice: ThemeChoice): ResolvedTheme {
  if (choice === 'dark') return 'dark';
  if (choice === 'light') return 'light';
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** Apply a choice: persist it, set the class on <html>, and tell every toggle on the page. */
export function applyTheme(choice: ThemeChoice): ResolvedTheme {
  const resolved = resolveTheme(choice);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked: the theme still applies for this visit.
  }
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = resolved;
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
  return resolved;
}

/**
 * Inline script for <head>: applies the saved theme before first paint so
 * there is no light flash. It also keeps following the device while the
 * stored choice is System.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k='agreedlink-theme';var c=localStorage.getItem(k);if(c!=='light'&&c!=='dark'&&c!=='system'){c='system';}var d=document.documentElement;function set(r){d.classList.toggle('dark',r==='dark');d.setAttribute('data-theme',r);d.style.colorScheme=r;}function res(){return (c==='dark'||(c==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches))?'dark':'light';}set(res());window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(){try{if((localStorage.getItem(k)||'system')==='system'){set(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');window.dispatchEvent(new Event('agreedlink-theme-change'));}}catch(e){}});}catch(e){}})();`;
