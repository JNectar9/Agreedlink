import type { Config } from 'tailwindcss';

/**
 * Theme colours are CSS variables (see app/globals.css): the light values
 * are the existing AgreedLink colours, and `.dark` on <html> swaps them
 * for the approved dark navy palette. Navy stays dark navy in both modes
 * (sidebars, footers and banners are navy by design); text on navy uses
 * white or blue-100, which read in both modes.
 */
const config: Config = {
  darkMode: 'class',
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#071A3D', 2: '#0C2757' },
        brand: {
          DEFAULT: 'rgb(var(--color-brand) / <alpha-value>)',
          hover: 'rgb(var(--color-brand-hover) / <alpha-value>)',
          soft: 'rgb(var(--color-brand-soft) / <alpha-value>)'
        },
        page: 'rgb(var(--color-page) / <alpha-value>)',
        ink: 'rgb(var(--color-ink) / <alpha-value>)',
        muted: 'rgb(var(--color-muted) / <alpha-value>)',
        line: 'rgb(var(--color-line) / <alpha-value>)',
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        surface2: 'rgb(var(--color-surface2) / <alpha-value>)',
        ok: { DEFAULT: '#15803D', bg: 'rgb(var(--color-ok-bg) / <alpha-value>)' },
        warn: { DEFAULT: '#B45309', bg: 'rgb(var(--color-warn-bg) / <alpha-value>)' },
        bad: { DEFAULT: '#B91C1C', bg: 'rgb(var(--color-bad-bg) / <alpha-value>)' }
      },
      fontFamily: { sans: ['var(--font-inter)', 'system-ui', 'sans-serif'] },
      keyframes: {
        loadbar: { '0%': { transform: 'translateX(-110%)' }, '100%': { transform: 'translateX(260%)' } },
        fadeUp: { '0%': { opacity: '0', transform: 'translateY(14px)' }, '100%': { opacity: '1', transform: 'none' } }
      },
      animation: { loadbar: 'loadbar 1.3s ease-in-out infinite', 'fade-up': 'fadeUp 0.6s ease-out both' }
    }
  },
  plugins: []
};

export default config;
