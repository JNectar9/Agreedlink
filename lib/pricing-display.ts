// What the /pricing and /dashboard/billing pages say about each plan.
//
// AVAILABLE lists only things that exist in the product today (checked against the code and database):
//  - the agreement limits (Trial: 3 in total, Pro: 50 active, Premium: 200 active) are enforced by the database function that creates agreements;
//  - private approval links, change requests with comparison, version and activity history, and ready-made
//    templates are available to every plan;
//  - support levels are a service JNectar provides, not software.
// INCLUDED features are read straight from PLAN_CONFIG (the entries marked live: false). Prices and
// limits themselves are not stored here.
import { PLAN_CONFIG, PLAN_ORDER, type PlanId } from './plans';

export { PLAN_ORDER };
export type { PlanId };

export const PLAN_TAGLINE: Record<PlanId, string> = {
  free: 'Try AgreedLink — 3 agreements free, no card required.',
  pro: 'For freelancers with a steady flow of work.',
  premium: 'For small businesses with many agreements at once.'
};

/** Things that exist today, for one plan. `activeLimit` comes from the database when known, else from PLAN_CONFIG. */
export function availableFeatures(id: PlanId, activeLimit: number = PLAN_CONFIG[id].activeAgreements): string[] {
  const limit = `Up to ${activeLimit} active agreements at one time`;
  if (id === 'free') {
    return [
      '3 trial agreements in total, ever',
      'Private approval links: your customer needs no account',
      'Change requests with a side-by-side comparison',
      'Version and activity history',
      'Ready-made agreement templates',
      '1 saved template',
      'Standard support'
    ];
  }
  if (id === 'pro') return ['Everything in Trial', limit, '10 saved templates', 'PDF export', 'Attachments up to 10 MB per file (100 MB in total)'];
  return ['Everything in Pro', limit, 'Priority support', 'Attachments up to 50 MB per file (250 MB in total)', 'Advanced reporting'];
}

/** Additional features included with a plan. */
export function includedFeatures(id: PlanId): string[] {
  return PLAN_CONFIG[id].features.filter((f) => !f.live).map((f) => f.text);
}
