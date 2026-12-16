'use client';

/** Print button for legal pages. Kept separate so LegalPage can stay a Server Component. */
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn-secondary">
      Print this page
    </button>
  );
}
