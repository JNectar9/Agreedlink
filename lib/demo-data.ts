// Demo data for /demo. SAMPLE DATA ONLY — no real agreements, customers or
// payments. The demo never reads the database, never touches a real
// agreement, and never changes any setting. Reset = reload the page.

export type DemoAgreement = {
  id: string;
  project: string;
  client: string;
  total: string;
  deposit: string;
  status: 'Approved' | 'Awaiting approval' | 'Change to review';
  revisions: string;
  change: string | null;
};

export const DEMO_AGREEMENTS: DemoAgreement[] = [
  {
    id: 'demo-1',
    project: 'Website Redesign',
    client: 'Example Client',
    total: '₦450,000',
    deposit: '₦225,000 (50%)',
    status: 'Approved',
    revisions: '1 of 2 used',
    change: 'Booking page added — +₦100,000, approved. Total is now ₦550,000.'
  },
  {
    id: 'demo-2',
    project: 'Logo + Website',
    client: 'Sample Studio',
    total: '$1,000',
    deposit: '$500 (50%)',
    status: 'Awaiting approval',
    revisions: '0 of 2 used',
    change: null
  },
  {
    id: 'demo-3',
    project: 'Ankara Outfit Set',
    client: 'Demo Fashion House',
    total: '₦150,000',
    deposit: '₦75,000 (50%)',
    status: 'Change to review',
    revisions: '1 of 1 used',
    change: 'Add a second outfit — +₦20,000, waiting for your decision.'
  }
];
