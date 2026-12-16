import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { ChatAssistant } from '@/components/ChatAssistant';
import { FaqSearch } from '@/components/FaqSearch';

export const metadata = { title: 'Frequently asked questions' };

/** Dedicated FAQ page — searchable. The homepage only links here. */
export default function FaqsPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 py-12">
        <h1 className="text-3xl">Frequently asked questions</h1>
        <p className="mt-3 text-muted">Answers about agreements, approvals, deposits and using AgreedLink.</p>
        <FaqSearch />
      </main>
      <SiteFooter />
      <ChatAssistant />
    </>
  );
}
