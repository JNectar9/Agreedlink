'use server';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { parseStep1, parseStep2, parseStep3, parseStep4 } from '@/lib/onboarding';
import { getAcceptanceStatus, recordCurrentAcceptance, recordMarketingConsent } from '@/lib/legal-consent';
import { isValidTimeZone } from '@/lib/time';
import { isPaystackCurrency } from '@/lib/money';

function go(step: number, kind: 'error' | 'ok', message: string): never {
  redirect(`/onboarding?step=${step}&${kind}=${encodeURIComponent(message)}`);
}

async function session() {
  const supabase = createClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();
  if (!user) redirect('/signin');
  return { supabase, user };
}

/** Step 1 also records Terms + Privacy acceptance when it is still missing.
 * OAuth users never saw the sign-up form, so the checkbox is required for
 * them here. Email sign-up users already ticked it — their acceptance is
 * recorded from the sign-up metadata instead, and the box is not shown. */
export async function saveOnboardingStepAction(step: number, formData: FormData) {
  const { supabase, user } = await session();
  const input = Object.fromEntries(formData);
  const acceptance = await getAcceptanceStatus(user.id);
  const cameFromSignup = user.user_metadata?.terms_accepted === 'true';

  if (step === 1) {
    if (!acceptance.terms) {
      if (cameFromSignup) {
        await recordCurrentAcceptance('signup_form');
      } else if (formData.get('agree') !== 'on') {
        go(1, 'error', 'Please agree to the Terms of Service and Privacy Policy to continue.');
      } else {
        await recordCurrentAcceptance('oauth_onboarding');
      }
    }
    if (formData.get('marketing') === 'on') await recordMarketingConsent(true);
    const parsed = parseStep1(input);
    if (!parsed.ok) go(1, 'error', parsed.error);
    if (!isValidTimeZone(parsed.data.timezone)) go(1, 'error', 'Choose a valid time zone.');
    // Also stamp the legacy terms_accepted_at field, so the acceptance is
    // recorded even before migration 20261118 (legal tables) has been run.
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: parsed.data.full_name, country: parsed.data.country, timezone: parsed.data.timezone, onboarding_step: 1, terms_accepted_at: new Date().toISOString() })
      .eq('id', user.id);
    if (error) go(1, 'error', 'Your details could not be saved. Run the latest database migration (20261119) and try again.');
    go(2, 'ok', 'Saved. Next: how you will use AgreedLink.');
  }

  if (step === 2) {
    const parsed = parseStep2(input);
    if (!parsed.ok) go(2, 'error', parsed.error);
    const { error } = await supabase.from('profiles').update({ roles: parsed.data.roles, onboarding_step: 2 }).eq('id', user.id);
    if (error) go(2, 'error', 'Your role could not be saved. Run the latest database migration (20261119) and try again.');
    go(3, 'ok', 'Saved. Next: your business.');
  }

  if (step === 3) {
    const parsed = parseStep3(input);
    if (!parsed.ok) go(3, 'error', parsed.error);
    const { error } = await supabase
      .from('profiles')
      .update({ business_name: parsed.data.business_name, industry: parsed.data.industry, business_website: parsed.data.business_website, onboarding_step: 3 })
      .eq('id', user.id);
    if (error) go(3, 'error', 'Your business details could not be saved. Run the latest database migration (20261119) and try again.');
    go(4, 'ok', 'Saved. Next: your currency.');
  }

  if (step === 4) {
    const parsed = parseStep4(input);
    if (!parsed.ok) go(4, 'error', parsed.error);
    if (!isPaystackCurrency(parsed.data.currency)) go(4, 'error', 'Choose a currency Paystack supports: NGN, USD, GHS, KES or ZAR.');
    const { error } = await supabase
      .from('profiles')
      .update({ default_currency: parsed.data.currency, onboarding_step: 4 })
      .eq('id', user.id);
    if (error) go(4, 'error', 'Your currency could not be saved. Run the latest database migration (20261119) and try again.');
    go(5, 'ok', 'Saved. You are ready.');
  }

  redirect('/onboarding?step=1');
}

export async function completeOnboardingAction() {
  const { supabase, user } = await session();
  const acceptance = await getAcceptanceStatus(user.id);
  if (!acceptance.terms) redirect('/onboarding?step=1&error=' + encodeURIComponent('Please agree to the Terms of Service and Privacy Policy to continue.'));
  const { error } = await supabase
    .from('profiles')
    .update({ onboarding_step: 5, onboarding_completed_at: new Date().toISOString() })
    .eq('id', user.id);
  if (error) go(5, 'error', 'Onboarding could not be finished. Run the latest database migration (20261119) and try again.');
  redirect('/dashboard');
}

/** Called after the browser has uploaded a photo to the private avatars bucket, from onboarding Step 1. */
export async function saveOnboardingAvatarAction(path: string) {
  const { supabase, user } = await session();
  const pattern = new RegExp(`^${user.id}/avatar-\\d{10,16}\\.(jpg|png|webp)$`);
  if (typeof path !== 'string' || !pattern.test(path)) go(1, 'error', 'That photo could not be saved.');
  const { data: signed, error: readError } = await supabase.storage.from('avatars').createSignedUrl(path, 60);
  if (readError || !signed) go(1, 'error', 'The photo upload did not complete. Please try again.');
  const { data: before } = await supabase.from('profiles').select('avatar_path').eq('id', user.id).maybeSingle();
  const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', user.id);
  if (error) go(1, 'error', 'Your photo could not be saved. Run the latest database migration (0004) and try again.');
  if (before?.avatar_path && before.avatar_path !== path) await supabase.storage.from('avatars').remove([before.avatar_path]);
  go(1, 'ok', 'Profile photo updated.');
}
