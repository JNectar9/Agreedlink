'use client';

/** Opens the floating AgreedLink Assistant widget from anywhere on the page. */
export function OpenAssistantButton({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <button
      type="button"
      className={className ?? 'btn-secondary'}
      onClick={() => document.querySelector<HTMLButtonElement>('[aria-label="Ask AgreedLink AI"]')?.click()}
    >
      {children}
    </button>
  );
}
