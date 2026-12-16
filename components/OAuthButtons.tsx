import { Github } from 'lucide-react';
import { oauthAction } from '@/app/auth/actions';

/**
 * Google and GitHub sign-in / sign-up buttons, using Supabase Auth OAuth
 * (signInWithOAuth). No secrets or client IDs are in this code — the
 * providers are configured in Supabase Auth settings, and the buttons are
 * switched on with NEXT_PUBLIC_OAUTH_PROVIDERS (for example "google,github")
 * in Vercel. A provider that is not switched on yet shows as disabled with
 * a clear note, so the button never leads to a dead end.
 * Setup Jacob must do himself: see docs/oauth-setup.md.
 */
export function OAuthButtons({ label }: { label: string }) {
  const enabled = (process.env.NEXT_PUBLIC_OAUTH_PROVIDERS ?? '').split(',').map((p) => p.trim().toLowerCase());
  const google = enabled.includes('google');
  const github = enabled.includes('github');
  const btn =
    'flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border border-brand/50 bg-[#061a45]/70 px-4 text-sm font-medium text-white hover:bg-[#071f52] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#061a45]/70';
  return (
    <div className="pt-2">
      <p className="flex items-center gap-3 text-xs text-blue-300">
        <span className="h-px flex-1 bg-brand/40" />
        {label}
        <span className="h-px flex-1 bg-brand/40" />
      </p>
      <div className="mt-3 flex gap-3">
        <form action={oauthAction.bind(null, 'google')} className="flex flex-1">
          <button className={btn} disabled={!google} title={google ? 'Continue with Google' : 'Google sign-in is not enabled yet — enable it in Supabase Auth, then set NEXT_PUBLIC_OAUTH_PROVIDERS.'}>
            <span aria-hidden="true" className="font-bold text-[#4285F4]">G</span> Continue with Google
          </button>
        </form>
        <form action={oauthAction.bind(null, 'github')} className="flex flex-1">
          <button className={btn} disabled={!github} title={github ? 'Continue with GitHub' : 'GitHub sign-in is not enabled yet — enable it in Supabase Auth, then set NEXT_PUBLIC_OAUTH_PROVIDERS.'}>
            <Github size={18} aria-hidden="true" /> Continue with GitHub
          </button>
        </form>
      </div>
      {!google || !github ? (
        <p className="mt-2 text-xs text-blue-300">
          Google and GitHub sign-in work only after they are enabled in Supabase Auth. Until then, use your email and password.
        </p>
      ) : null}
    </div>
  );
}
