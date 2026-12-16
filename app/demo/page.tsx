import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { DemoDashboard } from '@/components/DemoDashboard';

export const metadata = { title: 'Try the demo' };

/** Demo page — server shell around the sample-data demo dashboard. */
export default function DemoPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 py-10">
        <p className="inline-flex rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-navy">Demo — sample data only</p>
        <h1 className="mt-4 text-3xl">Try AgreedLink without signing up</h1>
        <p className="mt-2 max-w-2xl text-muted">
          Explore sample agreements, see how approval works, and try a change request. Nothing here is real, and nothing you do changes a real agreement.
        </p>
        <DemoDashboard />
      </main>
      <SiteFooter />
    </>
  );
}
