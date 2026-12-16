import { LegalPage } from '@/components/LegalPage';
import { CookiePreferences } from '@/components/CookiePreferences';
import { COOKIES } from '@/lib/legal-documents';

export const metadata = { title: 'Cookie Policy' };

export default function CookiesPage() {
  return (
    <>
      <LegalPage doc={COOKIES} />
      <CookiePreferences />
    </>
  );
}
