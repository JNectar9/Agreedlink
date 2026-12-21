AgreedLink
Approve the work. Agree on the changes.
Business Agreements for Every Service. Clear Agreements. Protected Work. Confident Payments.
Created by JNectar.
AgreedLink helps freelancers and small custom-service businesses send one link, get client approval in writing, and keep a locked history of agreed work and changes.
What it does:
Approval + deposit in one link. The client approves and pays the deposit by card through Paystack. The money goes straight to the freelancer's bank — AgreedLink keeps 0% of deposits.
Live revision counter. Included revisions are counted, and extra work is priced before it begins.
WhatsApp-native change requests. Changes are requested, approved and paid for in WhatsApp, and every decision is recorded in AgreedLink.
Verified proof. Before approving, the client confirms with a WhatsApp code. Each approval is locked with a timestamp, device and fingerprint, and a PDF proof can be downloaded.
Flexible payments. Balance payments when work is done, and fair cancellation settlements both sides agree on. If they disagree, they can raise a dispute.
Naira and Dollar. Agreements, deposits and payouts in NGN or USD, paid by card through Paystack.
Dark mode and light mode. In Settings, plus a switch in the header.
Google and GitHub sign-in, 5-step onboarding, templates, clients, notifications, billing, AI support chatbot and a support inbox.
AgreedLink is not a bank or a law firm. Payments are processed by Paystack. It does not verify identities and does not guarantee legal enforceability. The Terms, Privacy Policy and Cookie Policy are starter drafts that need review by a qualified professional before publication.
Plans
Trial — ₦0. 3 agreements in total, ever.
Pro — ₦14,000/month.
Premium — ₦36,000/month.
Per agreement — ₦2,500. One credit, one more agreement, never expires.
Subscriptions are billed in naira through Paystack.
What this version contains
Working journey: sign up -> create agreement -> share customer link -> customer approves (with a WhatsApp code), declines, or asks a question -> customer pays the deposit by card -> creator proposes a change -> customer approves, rejects, or asks a question -> new version and history are saved -> balance paid when due.
Included: landing, about, pricing, FAQ, contact and legal pages; Supabase email/password sign up, sign in, sign out, plus Google and GitHub; dashboard with real counts, search and filters; create/list/view agreements; share links with copy, WhatsApp, email and device sharing; customer page with optional WhatsApp verification; change proposals with side-by-side comparison; immutable versions and append-only history; link-opened status; in-app and WhatsApp notifications; settings (name, business, time zone, default currency); integer minor-unit money; UTC timestamps shown in the viewer's time zone; file attachments; 5-step onboarding; saved templates; AI support chatbot; dark mode and light mode.
Not included (see docs/REMAINING.md and docs/UPGRADE_PLAN.md): automatic emails or reminders, Legal Assist, organisations/teams, invoices/receipts, additional languages, rate limiting.
Status
The app is live at https://agreedlink.vercel.app. npm run build passes. Some unit tests still expect the old prices and need updating — run the commands in section 6 and treat any failure as a real finding.
1. Import the ZIP into GitHub Codespaces (Android friendly)
Tip: in Chrome on Android, open the menu and tick Desktop site for the GitHub pages below.
Open your repository on github.com. Tap Code -> Codespaces -> Create codespace on main. Wait for the editor to load.
In the Explorer panel (file list), long-press an empty area -> Upload... -> choose agreedlink.zip.
If Upload does not appear: leave the codespace, go to your repo, tap Add file -> Upload files, upload the ZIP, commit it, then reopen the codespace and run git pull.
Open the terminal (menu -> Terminal -> New Terminal) and run:
unzip -o agreedlink.zip
cp -a agreedlink/. .
rm -rf agreedlink agreedlink.zip
ls
   cp -a overwrites files with the same name (for example an existing README.md). If your repo already has files you care about, copy them somewhere first.
Install dependencies:
npm install
Save your work to GitHub:
git add -A
git commit -m "Add AgreedLink first milestone"
git push
2. Supabase setup
Create a free project at supabase.com. Save the database password somewhere safe.
Open SQL Editor -> New query. Run every file in supabase/migrations/ in filename order, each in its own new query, each only once. Keep Confirm email switched ON in Supabase: customer verification depends on it.
Open Project Settings -> API. Copy the Project URL, the anon public key, and the service_role key. The service_role key is a secret: never commit it, never put it in a variable that starts with NEXT_PUBLIC_.
Open Authentication -> URL Configuration. Set Site URL to your app URL (see section 3) and add YOUR_APP_URL/auth/callback under Redirect URLs.
Open Authentication -> Providers -> Email. Leave "Confirm email" on for real use. For quick testing you may turn it off.
3. Environment configuration
cp .env.example .env.local
openssl rand -base64 48
Open .env.local in the editor and fill in the values:
Variable
What to put
NEXT_PUBLIC_SUPABASE_URL
Project URL from step 2.3
NEXT_PUBLIC_SUPABASE_ANON_KEY
anon public key
SUPABASE_SERVICE_ROLE_KEY
service_role key (secret)
SHARE_TOKEN_SECRET
the random string printed by openssl (at least 32 characters)
NEXT_PUBLIC_SITE_URL
http://localhost:3000 locally, or your Codespaces forwarded URL such as https://NAME-3000.app.github.dev, or your production domain. No trailing slash
PAYSTACK_SECRET_KEY
secret, server-only. Needed for deposits, balance payments and payouts. Without it, card payments are unavailable
WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID
secret, server-only. Needed for WhatsApp codes and messages. Without them, approvals still work but no code is sent
WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET, CRON_SECRET
secret, server-only. Needed for the WhatsApp webhook and scheduled messages
NEXT_PUBLIC_CONTACT_EMAIL, NEXT_PUBLIC_CONTACT_PHONE, NEXT_PUBLIC_CONTACT_WHATSAPP
optional. Default to JNectar's verified details in lib/site.ts. Set only to override
NEXT_PUBLIC_COMPANY_ADDRESS, NEXT_PUBLIC_SOCIAL_*
optional. Shown only when filled in
NEXT_PUBLIC_OAUTH_PROVIDERS, NEXT_PUBLIC_COMPANY_WEBSITE
optional. Google and GitHub buttons stay hidden unless the provider is listed here and switched on in Supabase. The website defaults to https://jnectar.tech
ADMIN_EMAILS
optional, server-only. Your login email. Lets you see real platform statistics (total users, subscribers) on your dashboard
PUBLIC_STATS_MIN_USERS
optional. The home page shows real user and agreement counts only once there are this many real users (default 25)
RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL
optional, server-only. Email alerts for contact messages. Messages are always saved in Supabase even without these
.env.local is ignored by git. Restart npm run dev after any change.
4. Run the app
npm run dev
Codespaces shows a forwarded port 3000 notification: tap Open in Browser. To test a customer link from a different phone, open the Ports tab, right-click port 3000, and set Port Visibility to Public. A public port is reachable by anyone who has the URL, so set it back to Private when you finish.
5. Try the main journey
Sign up (confirm the email if confirmation is on), sign in.
Create an agreement. On the detail page copy the customer link.
Open the link in a private/incognito tab. Approve it using a name (and the WhatsApp code, if set up).
Pay the deposit by card on the customer page.
Back in the dashboard, open the agreement, tap Propose a change, save it.
Reload the customer link. Compare the terms, then approve or reject.
Check the History section: every step appears, with its source label.
6. Test commands
npm run typecheck          # TypeScript
npm run lint               # ESLint
npm test                   # Vitest unit tests (no network or database needed)
npm run build              # production build

npx playwright install --with-deps chromium
npm run test:e2e           # smoke tests on a phone-sized and desktop browser; no Supabase needed
Database integration tests (authorization, append-only history, conflicting decisions) run against a real Supabase project. Use a separate test project, never your real one:
Create a second Supabase project and run the migrations in it.
In .env.local set TEST_SUPABASE_URL, TEST_SUPABASE_ANON_KEY, TEST_SUPABASE_SERVICE_ROLE_KEY to that test project's values.
Run npm run test:integration. Without those variables the tests are skipped, not passed.
7. Deploy (Vercel)
Push the code to GitHub (section 1, step 5).
At vercel.com choose Add New -> Project, import the repo (framework: Next.js).
Add the environment variables from section 3 (leave the TEST_* ones out). Set NEXT_PUBLIC_SITE_URL to the production URL. Add PAYSTACK_SECRET_KEY for payments.
Deploy. Then update Supabase Site URL and Redirect URLs to the production URL.
Before sharing publicly: have the privacy and terms pages reviewed by a qualified professional, and read docs/REMAINING.md.
Security notes
Browsers can only read their own rows (Row Level Security). All writes go through database functions that check ownership and state.
Customer actions run on the server with the service role key and receive only a SHA-256 hash of the link token. Tokens are 256-bit random values; the database also holds an AES-256-GCM encrypted copy so you can copy a link again.
Anyone who holds a customer link can respond on it. Use Revoke link or New link if a link goes to the wrong person.
Customer names are typed text and are recorded as "name entered by the customer", not as verified identity.
Trial is 3 agreements in total, ever. Pro and Premium are billed monthly through Paystack; per-agreement credits are ₦2,500 each.
See docs/FILES.md for what each file does.
