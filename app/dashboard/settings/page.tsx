import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { requireSession } from '@/lib/data';
import { isOwnerEmail } from '@/lib/admin';
import { SITE } from '@/lib/site';
import { signedAvatarUrl } from '@/lib/avatar';
import { Notice } from '@/components/Notice';
import { AppearancePicker } from '@/components/AppearancePicker';
import { SubmitButton } from '@/components/SubmitButton';
import { AvatarUploader } from '@/components/AvatarUploader';
import { TimezoneField } from '@/components/TimezoneField';
import { paystackCurrencyOptions, paystackCurrencyOrDefault } from '@/lib/money';
import { COUNTRIES } from '@/lib/countries';
import { listBanks } from '@/lib/paystack-subaccounts';
import { PayoutSetup } from '@/components/PayoutSetup';
import { CurrencyField } from '@/components/CurrencyField';
import { signOutAction } from '@/app/auth/actions';
import { updateSettingsAction } from '../actions';

export const metadata = { title: 'Settings' };

export default async function SettingsPage({ searchParams }: { searchParams: { error?: string; ok?: string } }) {
  const { supabase, user, profile } = await requireSession();
  const zones: string[] = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? ['UTC'];
  const zoneList = Array.from(new Set(['Africa/Lagos', 'UTC', ...zones]));
  const avatarUrl = await signedAvatarUrl(supabase, profile.avatar_path);
  const name = profile.display_name || user.email || 'A';
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || 'A';
  // Only the platform owner sees JNectar's own phone pre-filled, and only while that field is empty.
  const owner = isOwnerEmail(user.email);
  const biz = {
    name: profile.business_name || (owner ? SITE.company : ''),
    email: profile.business_email || '',
    phone: profile.business_phone || (owner ? SITE.phone : ''),
    website: profile.business_website || ''
  };
  // Bank list for payouts, in the freelancer's own currency. If Paystack
  // cannot be reached, the payouts card explains it instead of breaking Settings.
  const payoutCurrency = paystackCurrencyOrDefault(profile.default_currency);
  let payoutBanks: { name: string; code: string }[] = [];
  let payoutBanksAvailable = true;
  const payoutSecret = process.env.PAYSTACK_SECRET_KEY;
  if (!payoutSecret) {
    payoutBanksAvailable = false;
  } else {
    const listed = await listBanks({ secret: payoutSecret, currency: payoutCurrency });
    if (listed.ok) payoutBanks = listed.banks;
    else payoutBanksAvailable = false;
  }

  return (
    <div className="max-w-xl space-y-5">
      <div>
        <h1 className="text-2xl sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted">Your account, business and preferences — all in one place.</p>
      </div>
      <Notice error={searchParams.error} ok={searchParams.ok} />
      <AppearancePicker />
      <Link href="/affiliate" className="relative flex items-center justify-between gap-3 overflow-hidden rounded-2xl bg-navy p-5 text-white shadow-[0_8px_30px_rgba(7,26,61,0.25)]">
        <span><span className="block text-lg font-semibold text-white">Earn with referrals</span><span className="mt-1 block text-sm text-blue-100">Share AgreedLink and earn commissions when people you refer subscribe.</span></span>
        <ChevronRight size={18} className="shrink-0 text-white" aria-hidden="true" />
      </Link>
      <AvatarUploader userId={user.id} currentUrl={avatarUrl} initials={initials} hasPhoto={Boolean(profile.avatar_path)} />

      <form action={updateSettingsAction} className="card space-y-4">
        <h2 className="text-lg">Your account</h2>
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input id="email" value={user.email ?? ''} readOnly className="input bg-page" />
        </div>
        <div>
          <label htmlFor="display_name" className="label">Full name</label>
          <input id="display_name" name="display_name" defaultValue={profile.display_name} maxLength={120} autoComplete="name" className="input" />
        </div>
        <div>
          <label htmlFor="phone" className="label">Phone number (optional)</label>
          <input id="phone" name="phone" type="tel" defaultValue={profile.phone ?? ''} maxLength={30} autoComplete="tel" className="input" />
          <p className="hint">Include country code (e.g. +234...)</p>
        </div>
        <div>
          <label htmlFor="country" className="label">Country</label>
          <select id="country" name="country" defaultValue={profile.country ?? ''} className="input">
            <option value="" disabled>Choose your country</option>
            {profile.country && !(COUNTRIES as readonly string[]).includes(profile.country) ? (<option value={profile.country}>{profile.country}</option>) : null}
            {COUNTRIES.map((c) => (<option key={c} value={c}>{c}</option>))}
          </select>
        </div>

        <div className="border-t border-line pt-4">
          <h2 className="text-lg">Business information</h2>
          <p className="hint">Optional. Shown to your customers on the approval page. Leave a field blank to show nothing. The address is never filled in for you.</p>
        </div>
        <div>
          <label htmlFor="business_name" className="label">Business name</label>
          <input id="business_name" name="business_name" defaultValue={biz.name} maxLength={120} className="input" />
        </div>
        <div>
          <label htmlFor="business_phone" className="label">Business phone or WhatsApp</label>
          <input id="business_phone" name="business_phone" type="tel" defaultValue={biz.phone} maxLength={40} className="input" />
        </div>
        <div>
          <label htmlFor="business_website" className="label">Website</label>
          <input id="business_website" name="business_website" inputMode="url" defaultValue={biz.website} maxLength={200} placeholder="https://" className="input" />
        </div>
        <div>
          <label htmlFor="business_email" className="label">Business email</label>
          <input id="business_email" name="business_email" type="email" defaultValue={biz.email} maxLength={254} className="input" />
        </div>
        <div>
          <label htmlFor="business_address" className="label">Business address</label>
          <textarea id="business_address" name="business_address" defaultValue={profile.business_address ?? ''} maxLength={300} rows={2} className="input" />
        </div>

        <div className="border-t border-line pt-4"><h2 className="text-lg">Preferences</h2></div>
        <div className="rounded-xl border border-brand/20 bg-brand-soft p-3 text-sm text-navy">
          <p className="font-semibold">Default currency is for new agreements only.</p>
          <p className="mt-1 text-muted">Your subscription is always billed in naira — Pro ₦14,000/month, Premium ₦36,000/month, or ₦2,500 per agreement — paid by card through Paystack. Your default currency never changes what you pay.</p>
        </div>
        <TimezoneField defaultValue={profile.timezone} zones={zoneList} />
        <CurrencyField id="default_currency" name="default_currency" label="Default currency" defaultValue={payoutCurrency} currencies={paystackCurrencyOptions()} detectUserCurrency hint="Used for new agreements only." />

        <div className="border-t border-line pt-4">
          <h2 className="text-lg">WhatsApp notifications</h2>
          <p className="hint">WhatsApp messages come only after you opt in here. AgreedLink never messages you on WhatsApp without this.</p>
        </div>
        <div>
          <label htmlFor="whatsapp_phone" className="label">WhatsApp number (optional)</label>
          <input id="whatsapp_phone" name="whatsapp_phone" type="tel" defaultValue={profile.whatsapp_phone ?? ''} maxLength={30} autoComplete="tel" className="input" />
          <p className="hint">Include country code (e.g. +234...)</p>
        </div>
        <label htmlFor="whatsapp_opt_in" className="flex cursor-pointer items-start gap-2 text-sm text-navy">
          <input id="whatsapp_opt_in" name="whatsapp_opt_in" type="checkbox" defaultChecked={profile.whatsapp_opt_in === true} className="mt-0.5 h-5 w-5 shrink-0 accent-[#1769FF]" />
          <span>Send me AgreedLink updates on WhatsApp</span>
        </label>

        <div className="sticky bottom-[68px] z-10 -mx-5 border-t border-line bg-white/95 p-3 backdrop-blur sm:-mx-6 md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
          <SubmitButton pendingText="Saving…" className="w-full md:w-auto">Save settings</SubmitButton>
        </div>
      </form>
      <PayoutSetup
        banks={payoutBanks}
        banksAvailable={payoutBanksAvailable}
        currency={payoutCurrency}
        saved={profile.paystack_subaccount_code ? { bankName: profile.payout_bank_name ?? '', last4: profile.payout_account_last4 ?? '', currency: profile.payout_currency ?? payoutCurrency, verifiedAt: profile.payout_verified_at ?? null } : null}
      />
      <form action={signOutAction}><button className="btn-secondary w-full sm:w-auto">Log out</button></form>
      <div className="card space-y-2">
        <h2 className="text-lg">Legal documents</h2>
        <p className="text-sm text-muted">Review the documents you accepted, and the versions you accepted.</p>
        <p className="flex flex-wrap gap-3 text-sm">
          <Link href="/terms" className="font-semibold text-brand">Terms of Service</Link>
          <Link href="/privacy" className="font-semibold text-brand">Privacy Policy</Link>
          <Link href="/cookies" className="font-semibold text-brand">Cookie Policy</Link>
        </p>
      </div>
    </div>
  );
}
