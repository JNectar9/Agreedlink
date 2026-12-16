# Google and GitHub sign-in — setup Jacob must do himself

The code is ready. The buttons say "Continue with Google" and
"Continue with GitHub" on both the sign-up and log-in pages, using
Supabase Auth OAuth (`signInWithOAuth`). No secrets or client IDs are in
the code. **Google/GitHub sign-in will not work until the steps below
are done.** Until then the buttons show as disabled with a note, and
email + password sign-up keeps working exactly as before.

## 1. In Google Cloud (for Google sign-in)

1. Go to https://console.cloud.google.com/ and create (or open) a project.
2. APIs & Services → Credentials → Create Credentials → OAuth client ID.
3. Application type: **Web application**.
4. Authorized redirect URI: add
   `https://<your-supabase-project-ref>.supabase.co/auth/v1/callback`
   (find your project ref in Supabase → Settings → API → Project URL).
5. Copy the **Client ID** and **Client secret**.

## 2. In GitHub (for GitHub sign-in)

1. Go to https://github.com/settings/developers → OAuth Apps → New OAuth App.
2. Homepage URL: `https://agreedlink.vercel.app`
3. Authorization callback URL:
   `https://<your-supabase-project-ref>.supabase.co/auth/v1/callback`
4. Copy the **Client ID** and generate a **Client secret**.

## 3. In Supabase (Dashboard → Authentication → Providers)

1. Enable **Google**: paste the Google Client ID and Client secret. Save.
2. Enable **GitHub**: paste the GitHub Client ID and Client secret. Save.
3. Authentication → URL Configuration → Redirect URLs: add
   `https://agreedlink.vercel.app/auth/callback`
   (and `http://localhost:3000/auth/callback` for local testing).
4. Make sure email confirmation is on if you want new OAuth users to
   confirm their email before they can sign in (Supabase → Authentication
   → Providers → Email → Confirm email).

## 4. In Vercel (the app's environment variables)

Set this variable so the buttons switch on:
