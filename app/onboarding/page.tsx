import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/data';
import { getAcceptanceStatus, recordCurrentAcceptance, recordMarketingConsent } from '@/lib/legal-consent';
import { Notice } from '@/components/Notice';
import { SubmitButton } from '@/components/SubmitButton';
import { AvatarUploader } from '@/components/AvatarUploader';
import { TimezoneField } from '@/components/TimezoneField';
import { paystackCurrencyOptions, paystackCurrencyOrDefault } from '@/lib/money';
import { ONBOARDING_INDUSTRIES, ONBOARDING_ROLES, defaultCurrencyFor } from '@/lib/onboarding';
import { signedAvatarUrl } from '@/lib/avatar';
import { completeOnboardingAction, saveOnboardingStepAction } from './actions';

export const metadata = { title: 'Welcome — set up your account' };
export const dynamic = 'force-dynamic';

const COUNTRIES = [
  'Afghanistan',
  'Albania',
  'Algeria',
  'Andorra',
  'Angola',
  'Antigua and Barbuda',
  'Argentina',
  'Armenia',
  'Australia',
  'Austria',
  'Azerbaijan',
  'Bahamas',
  'Bahrain',
  'Bangladesh',
  'Barbados',
  'Belarus',
  'Belgium',
  'Belize',
  'Benin',
  'Bhutan',
  'Bolivia',
  'Bosnia and Herzegovina',
  'Botswana',
  'Brazil',
  'Brunei',
  'Bulgaria',
  'Burkina Faso',
  'Burundi',
  'Cambodia',
  'Cameroon',
  'Canada',
  'Cape Verde',
  'Central African Republic',
  'Chad',
  'Chile',
  'China',
  'Colombia',
  'Comoros',
  'Congo',
  'Costa Rica',
  'Croatia',
  'Cuba',
  'Cyprus',
  'Czech Republic',
  'Denmark',
  'Djibouti',
  'Dominica',
  'Dominican Republic',
  'Ecuador',
  'Egypt',
  'El Salvador',
  'Equatorial Guinea',
  'Eritrea',
  'Estonia',
  'Eswatini',
  'Ethiopia',
  'Fiji',
  'Finland',
  'France',
  'Gabon',
  'Gambia',
  'Georgia',
  'Germany',
  'Ghana',
  'Greece',
  'Grenada',
  'Guatemala',
  'Guinea',
  'Guinea-Bissau',
  'Guyana',
  'Haiti',
  'Honduras',
  'Hungary',
  'Iceland',
  'India',
  'Indonesia',
  'Iran',
  'Iraq',
  'Ireland',
  'Israel',
  'Italy',
  'Ivory Coast',
  'Jamaica',
  'Japan',
  'Jordan',
  'Kazakhstan',
  'Kenya',
  'Kiribati',
  'Kuwait',
  'Kyrgyzstan',
  'Laos',
  'Latvia',
  'Lebanon',
  'Lesotho',
  'Liberia',
  'Libya',
  'Liechtenstein',
  'Lithuania',
  'Luxembourg',
  'Madagascar',
  'Malawi',
  'Malaysia',
  'Maldives',
  'Mali',
  'Malta',
  'Marshall Islands',
  'Mauritania',
  'Mauritius',
  'Mexico',
  'Micronesia',
  'Moldova',
  'Monaco',
  'Mongolia',
  'Montenegro',
  'Morocco',
  'Mozambique',
  'Myanmar',
  'Namibia',
  'Nauru',
  'Nepal',
  'Netherlands',
  'New Zealand',
  'Nicaragua',
  'Niger',
  'Nigeria',
  'North Korea',
  'North Macedonia',
  'Norway',
  'Oman',
  'Pakistan',
  'Palau',
  'Palestine',
  'Panama',
  'Papua New Guinea',
  'Paraguay',
  'Peru',
  'Philippines',
  'Poland',
  'Portugal',
  'Qatar',
  'Romania',
  'Russia',
  'Rwanda',
  'Saint Kitts and Nevis',
  'Saint Lucia',
  'Saint Vincent and the Grenadines',
  'Samoa',
  'San Marino',
  'Sao Tome and Principe',
  'Saudi Arabia',
  'Senegal',
  'Serbia',
  'Seychelles',
  'Sierra Leone',
  'Singapore',
  'Slovakia',
  'Slovenia',
  'Solomon Islands',
  'Somalia',
  'South Africa',
  'South Korea',
  'South Sudan',
  'Spain',
  'Sri Lanka',
  'Sudan',
  'Suriname',
  'Sweden',
  'Switzerland',
  'Syria',
  'Taiwan',
  'Tajikistan',
  'Tanzania',
  'Thailand',
  'Togo',
  'Tonga',
  'Trinidad and Tobago',
  'Tunisia',
  'Turkey',
  'Turkmenistan',
  'Tuvalu',
  'Uganda',
  'Ukraine',
  'United Arab Emirates',
  'United Kingdom',
  'United States',
  'Uruguay',
  'Uzbekistan',
  'Vanuatu',
  'Vatican City',
  'Venezuela',
  'Vietnam',
  'Yemen',
  'Zambia',
  'Zimbabwe',
  'Other',
];
const STEP_TITLES = ['About you', 'How you will use AgreedLink', 'Your business', 'Your currency', 'You are ready'];

export default async function OnboardingPage({ searchParams }: { searchParams: { step?: string; error?: string; ok?: string } }) {
  const { supabase, user, profile } = await requireSession();

  // Email sign-up users accepted the Terms on the form but may have no
  // session yet when they confirmed by email. Record it now from metadata.
  let acceptance = await getAcceptanceStatus(user.id);
  if (!acceptance.terms && user.user_metadata?.terms_accepted === 'true') {
    await recordCurrentAcceptance('signup_form');
    acceptance = await getAcceptanceStatus(user.id);
  }
  if (!acceptance.terms && user.user_metadata?.marketing_consent === 'true') {
    await recordMarketingConsent(true);
  }

  if (profile.onboarding_completed_at && acceptance.terms) redirect('/dashboard');

  const savedStep = Math.min(Math.max(profile.onboarding_step ?? 0, 0), 4);
  const requested = Number(searchParams.step ?? '') || savedStep + 1;
  const step = Math.min(Math.max(requested, 1), 5);
  // Resume where the user left off: they cannot jump ahead of saved progress.
  if (step > savedStep + 1) redirect(`/onboarding?step=${savedStep + 1}`);

  const zones: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['UTC'];
  const zoneList = Array.from(new Set(['UTC', ...zones]));
  const avatarUrl = await signedAvatarUrl(supabase, profile.avatar_path);
  const name = profile.display_name || user.email || 'A';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'A';
  const roles = new Set(profile.roles ?? []);
  const suggestedCurrency = defaultCurrencyFor(profile.country || '', profile.timezone || '');

  return (
    <div className="mx-auto min-h-screen max-w-xl px-4 py-10">
      <p className="text-sm font-semibold text-brand">AgreedLink · Step {step} of 5</p>
      <h1 className="mt-2 text-3xl">{STEP_TITLES[step - 1]}</h1>
      <div className="mt-4 flex gap-1.5" aria-label={`Step ${step} of 5`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`h-2 flex-1 rounded-full ${n <= step ? 'bg-brand' : 'bg-line'}`} />
        ))}
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />

      {step === 1 ? (
        <div className="mt-6 space-y-5">
          <AvatarUploader userId={user.id} currentUrl={avatarUrl} initials={initials} hasPhoto={Boolean(profile.avatar_path)} onboarding />
          <form action={saveOnboardingStepAction.bind(null, 1)} className="card space-y-4">
            <div>
              <label htmlFor="full_name" className="label">Full name</label>
              <input id="full_name" name="full_name" defaultValue={profile.display_name} required maxLength={120} autoComplete="name" className="input" />
            </div>
            <div>
              <label htmlFor="country" className="label">Country</label>
              <select id="country" name="country" required defaultValue={profile.country || ''} className="input">
                <option value="" disabled>Choose your country</option>
                {COUNTRIES.map((c) => (<option key={c} value={c}>{c}</option>))}
              </select>
            </div>
            <TimezoneField defaultValue={profile.timezone} zones={zoneList} />
            {!acceptance.terms ? (
              <label className="flex items-start gap-3 text-sm text-navy">
                <input type="checkbox" name="agree" required className="mt-0.5 h-5 w-5 shrink-0 accent-[#1769FF]" />
                <span>I have read and agree to the <Link href="/terms" target="_blank" rel="noopener" className="font-semibold text-brand underline">Terms of Service</Link> and acknowledge the <Link href="/privacy" target="_blank" rel="noopener" className="font-semibold text-brand underline">Privacy Policy</Link>.</span>
              </label>
            ) : (
              <p className="rounded-xl bg-ok-bg p-3 text-sm text-ok">Terms of Service and Privacy Policy already accepted.</p>
            )}
            <label className="flex items-start gap-3 text-sm text-navy">
              <input type="checkbox" name="marketing" className="mt-0.5 h-5 w-5 shrink-0 accent-[#1769FF]" />
              <span>I would like to receive product updates and marketing communications from AgreedLink. Optional.</span>
            </label>
            <SubmitButton pendingText="Saving…">Continue</SubmitButton>
          </form>
        </div>
      ) : null}

      {step === 2 ? (
        <form action={saveOnboardingStepAction.bind(null, 2)} className="card mt-6 space-y-4">
          <p className="text-sm font-semibold text-navy">How will you primarily use AgreedLink?</p>
          <p className="hint">Choose all that apply.</p>
          {ONBOARDING_ROLES.map((role) => (
            <label key={role} className="flex items-start gap-3 rounded-xl border border-line p-3 text-sm text-navy hover:border-brand">
              <input type="checkbox" name="roles" value={role} defaultChecked={roles.has(role)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1769FF]" />
              <span>{role}</span>
            </label>
          ))}
          <SubmitButton pendingText="Saving…">Continue</SubmitButton>
        </form>
      ) : null}

      {step === 3 ? (
        <form action={saveOnboardingStepAction.bind(null, 3)} className="card mt-6 space-y-4">
          <p className="text-sm text-muted">No registered business? Leave the business name blank and continue.</p>
          <div>
            <label htmlFor="business_name" className="label">Business or professional name (optional)</label>
            <input id="business_name" name="business_name" defaultValue={profile.business_name} maxLength={120} className="input" />
          </div>
          <div>
            <label htmlFor="industry" className="label">Industry</label>
            <select id="industry" name="industry" defaultValue={profile.industry || ''} className="input">
              <option value="" disabled>Choose your industry</option>
              {ONBOARDING_INDUSTRIES.map((i) => (<option key={i} value={i}>{i}</option>))}
              <option value="">Prefer not to say</option>
            </select>
          </div>
          <div>
            <label htmlFor="business_website" className="label">Business website (optional)</label>
            <input id="business_website" name="business_website" inputMode="url" defaultValue={profile.business_website ?? ''} maxLength={200} placeholder="https://" className="input" />
          </div>
          <SubmitButton pendingText="Saving…">Continue</SubmitButton>
        </form>
      ) : null}

      {step === 4 ? (
        <form action={saveOnboardingStepAction.bind(null, 4)} className="card mt-6 space-y-4">
          <div>
            <label htmlFor="default_currency" className="label">Default currency</label>
            <select id="default_currency" name="default_currency" defaultValue={paystackCurrencyOrDefault(profile.default_currency || suggestedCurrency)} className="input">
              {paystackCurrencyOptions().map((c) => (
                <option key={c.code} value={c.code}>{c.code}  {c.name}  ({c.symbol})</option>
              ))}
            </select>
            <p className="hint">Used for new agreements only. Only currencies Paystack accepts are listed. Your subscription is always billed in naira — Pro ₦14,000/month, Premium ₦36,000/month, or ₦2,500 per agreement.</p>
          </div>
          <p className="text-sm text-muted">You can change this later in Settings.</p>
          <SubmitButton pendingText="Saving…">Continue</SubmitButton>
        </form>
      ) : null}

      {step === 5 ? (
        <div className="card mt-6 text-center">
          <h2 className="text-2xl">Welcome to AgreedLink.</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted">You&apos;re ready to create clearer agreements, manage client approvals and keep your work organized.</p>
          <form action={completeOnboardingAction} className="mt-6">
            <SubmitButton pendingText="Opening your dashboard…">Go to Dashboard</SubmitButton>
          </form>
        </div>
      ) : null}

      <p className="mt-6 text-center text-sm text-muted">
        You can update all of this later in <Link href="/dashboard/settings" className="font-semibold text-brand">Settings</Link>.
      </p>
    </div>
  );
}
