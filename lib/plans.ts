// Official plan definitions. The agreement limits here are mirrored in the database (table
// public.plans, migration 0004) which is what actually enforces them. A unit test keeps the two in sync.
// Prices are in naira, in minor units (kobo): Pro ₦14,000 = 1,400,000 kobo, Premium ₦36,000 = 3,600,000 kobo.
// That is the amount Paystack actually charges, so the price shown is the price paid. International
// cards pay the same naira amount; the cardholder's bank converts it.
import { currencyDisplayMode, currencyExponent } from './money';

export type PlanId = 'free' | 'pro' | 'premium';
export type PlanFeature = { text: string; live: boolean };
export type PlanConfig = { id: PlanId; name: string; ngnMinor: number; activeAgreements: number; features: PlanFeature[] };

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'premium'];

/**
 * One agreement bought on its own, in minor units (kobo): ₦2,500.
 * This is the fallback price shown when the database has no saved price yet.
 * The real price lives in subscription_config (price_per_agreement_ngn_minor) and is
 * what Paystack charges; an admin can change it in Admin → Update prices.
 * One payment grants agreement credits (see my_agreement_credits); credits never expire.
 */
export const PER_AGREEMENT_NGN_MINOR = 250000;

/**
 * Fee for one revision beyond the included count, in minor units (kobo): ₦5,000.
 * This is only the FALLBACK. The real value lives in subscription_config
 * (price_extra_revision_ngn_minor) and is changed in Admin → Update prices.
 * It applies only to naira agreements: a naira fee cannot be added to a
 * dollar/pound total without an exchange rate, and none is ever invented.
 */
export const EXTRA_REVISION_NGN_MINOR = 500000;

export const PLAN_CONFIG: Record<PlanId, PlanConfig> = {
  free: {
    id: 'free',
    name: 'Trial',
    ngnMinor: 0,
    activeAgreements: 3,
    features: [
      { text: '3 trial agreements in total, ever', live: true },
      { text: 'Basic agreement tracking', live: true },
      { text: 'Standard support', live: true },
      { text: '1 saved template', live: true }
    ]
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    ngnMinor: 1400000,
    activeAgreements: 50,
    features: [
      { text: 'Everything in Trial', live: true },
      { text: 'Up to 50 active agreements at one time', live: true },
      { text: 'Customer approval links and approval workflow', live: true },
      { text: 'Agreement history and tracking', live: true },
      { text: '10 saved templates', live: true },
      { text: 'Attachments up to 10 MB per file (100 MB in total)', live: true },
      { text: 'PDF export', live: true },
      { text: 'Customer invitations by email', live: false }
    ]
  },
  premium: {
    id: 'premium',
    name: 'Premium',
    ngnMinor: 3600000,
    activeAgreements: 200,
    features: [
      { text: 'Everything in Pro', live: true },
      { text: 'Up to 200 active agreements at one time', live: true },
      { text: 'Priority support', live: true },
      { text: 'Advanced templates and reusable workflows', live: false },
      { text: 'Advanced reporting', live: true },
      { text: 'Attachments up to 50 MB per file (250 MB in total)', live: true },
      { text: 'Team collaboration and shared workspace', live: false }
    ]
  }
};

export function isPlanId(value: unknown): value is PlanId {
  return value === 'free' || value === 'pro' || value === 'premium';
}

export function formatNaira(amount: number): string {
  return `₦${amount.toLocaleString('en-NG')}`;
}

export type ExampleAgreement = {
  currency: string;
  currencyName: string;
  project: string;
  price: string;
  deposit: string;
  balance: string;
  revisions: string;
  change: string;
  newTotal: string;
};

/**
 * Fixed example agreements shown on the homepage. These are sample amounts only — they are
 * never computed from exchange rates and never converted. Do not add live pricing here.
 * Only Naira and Dollar. The Dollar example is a different project, not the Naira one repriced.
 */
export const EXAMPLE_AGREEMENTS: ExampleAgreement[] = [
  { currency: 'NGN', currencyName: 'Naira', project: 'Wedding outfit', price: '₦450,000', deposit: '₦225,000', balance: '₦225,000', revisions: '2', change: '+₦100,000', newTotal: '₦550,000' },
  { currency: 'USD', currencyName: 'Dollar', project: 'Logo + website', price: '$1,000', deposit: '$500', balance: '$500', revisions: '2', change: '+$200', newTotal: '$1,200' }
];

/**
 * Confirmed subscription prices, in minor units, per currency. Only prices that JNectar has confirmed belong here.
 * Today that is naira only (Pro 1,400,000 kobo = ₦14,000; Premium 3,600,000 kobo = ₦36,000), the amount
 * Paystack charges. Add a currency only when that exact price is confirmed and set up for payment.
 * No exchange rate is ever applied automatically.
 */
export const CONFIRMED_PRICES: Record<PlanId, Record<string, number>> = {
  free: {},
  pro: { NGN: 1400000 },
  premium: { NGN: 3600000 }
};

/** Currencies offered in the pricing page selector. Only Naira and Dollar. */
export const PRICING_CURRENCIES = ['NGN', 'USD'];

function formatWhole(minor: number, currency: string): string {
  const exponent = currencyExponent(currency);
  const whole = minor % 10 ** exponent === 0;
  return new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: currencyDisplayMode(currency), minimumFractionDigits: whole ? 0 : exponent, maximumFractionDigits: whole ? 0 : exponent }).format(minor / 10 ** exponent);
}

/** What to show for a plan in the chosen currency, without inventing any exchange rate. */
export function priceFor(id: PlanId, currency: string): { headline: string; note: string } {
  const cur = currency.toUpperCase();
  if (id === 'free') return { headline: '₦0', note: 'Try 3 agreements free. No card required. After your 3rd agreement, choose Pro, Premium, or ₦2,500 per agreement.' };
  const confirmed = CONFIRMED_PRICES[id][cur];
  if (confirmed !== undefined) return { headline: `${formatWhole(confirmed, cur)}/month`, note: `Confirmed price in ${cur}.` };
  const ngn = CONFIRMED_PRICES[id].NGN;
  return { headline: `${formatWhole(ngn, 'NGN')}/month`, note: `Priced in naira. A fixed ${cur} price has not been confirmed, so no ${cur} amount is shown and nothing is converted.` };
}
