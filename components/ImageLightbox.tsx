'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Download, Eye, EyeOff, X } from 'lucide-react';
import { toggleVisibilityAction } from '@/app/dashboard/attachments/visibility-actions';
import { formatBytes } from '@/lib/attachments';
import { formatFileDate } from '@/lib/attachment-visibility';

/**
 * A thumbnail that opens a larger view inside the app (no new tab, no download). Has loading and error states.
 * showPreviewButton adds a "Preview" button under the thumbnail that opens the same view.
 */
export function ImageLightbox({ src, alt, downloadHref, showPreviewButton = false }: { src: string; alt: string; downloadHref?: string; showPreviewButton?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = () => dialog.current?.showModal();

  if (failed) {
    return <div className="flex h-40 w-full items-center justify-center rounded-xl border border-line bg-page p-3 text-center text-sm text-muted">Preview not available. Use Download to open this file.</div>;
  }

  return (
    <>
      <button type="button" onClick={open} aria-label={`Enlarge ${alt}`}
        className={`relative block w-full overflow-hidden rounded-xl border border-line bg-page ${loaded ? '' : 'min-h-[10rem] animate-pulse'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} loading="lazy" onLoad={() => setLoaded(true)} onError={() => setFailed(true)} className="mx-auto max-h-64 w-full object-contain" />
      </button>
      {showPreviewButton ? <button type="button" onClick={open} className="btn-secondary"><Eye size={16} aria-hidden="true" /> Preview</button> : null}
      <dialog ref={dialog} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}
        className="m-auto max-h-[92vh] w-[min(96vw,64rem)] rounded-2xl border-0 bg-white p-3 backdrop:bg-black/70" aria-label={alt}>
        <div className="flex items-center justify-between gap-2 pb-2">
          <p className="min-w-0 break-words text-sm font-semibold text-navy">{alt}</p>
          <button type="button" onClick={() => dialog.current?.close()} className="btn-secondary shrink-0" aria-label="Close"><X size={16} aria-hidden="true" /> Close</button>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="mx-auto max-h-[75vh] max-w-full object-contain" />
        {downloadHref ? <a href={downloadHref} className="btn-primary mt-3 w-full sm:w-auto">Download</a> : null}
      </dialog>
    </>
  );
}

/** One picture in the owner gallery. viewUrl/downloadUrl are app routes that check access; thumbUrl is a short-lived private link. */
export type GalleryPicture = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  customerVisible: boolean;
  viewUrl: string;
  downloadUrl: string;
  thumbUrl: string | null;
};

/**
 * Owner picture gallery: featured picture large, thumbnails below, tap to open a full-size viewer with
 * prev/next, count and Download. Private pictures are only ever shown here, to the owner — the
 * "visible to client" count counts visible pictures only.
 * Sender: the database stores no uploader per file and only the owner can upload, so the sender is always the owner.
 * Caption: there is no caption field in the database, so the file name is shown instead.
 */
export function PictureGallery({ pictures, ownerName, agreementId, otherFilesCount }: { pictures: GalleryPicture[]; ownerName: string; agreementId: string; otherFilesCount: number }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [featured, setFeatured] = useState(0);
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const current = pictures[Math.min(featured, pictures.length - 1)];
  const visibleCount = pictures.filter((p) => p.customerVisible).length;
  const open = openIndex === null ? null : pictures[openIndex];

  useEffect(() => {
    if (openIndex === null) { dialog.current?.close(); return; }
    if (!dialog.current?.open) dialog.current?.showModal();
  }, [openIndex]);

  if (pictures.length === 0 || !current) return null;

  async function toggleVisibility() {
    setNote(null);
    setBusy(true);
    const result = await toggleVisibilityAction(current.id, !current.customerVisible);
    setBusy(false);
    if (!result.ok) { setNote(result.error); return; }
    router.refresh();
  }

  const go = (dir: 1 | -1) => setOpenIndex((i) => (i === null ? i : Math.min(pictures.length - 1, Math.max(0, i + dir))));

  return (
    <div className="mt-3 space-y-3">
      <p className="text-sm text-muted">{visibleCount} of {pictures.length} visible to client{otherFilesCount > 0 ? ` · ${otherFilesCount} other file${otherFilesCount === 1 ? '' : 's'} on the attachments page` : ''}. Private pictures are never shown to the client.</p>

      {/* Featured picture */}
      <button type="button" onClick={() => { setOpenIndex(featured); }} aria-label={`Enlarge ${current.fileName}`}
        className="relative block w-full overflow-hidden rounded-xl border border-line bg-page">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current.thumbUrl ?? current.viewUrl} alt={current.fileName} loading="lazy" className="mx-auto max-h-80 w-full object-contain" />
        <span className={`pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${current.customerVisible ? 'bg-ok-bg text-ok' : 'bg-slate-100 text-slate-700'}`}>
          {current.customerVisible ? <><Eye size={14} aria-hidden="true" /> Visible to client</> : <><EyeOff size={14} aria-hidden="true" /> Private — only you</>}
        </span>
      </button>
      <div className="min-w-0">
        <p className="break-words font-bold text-navy">{current.fileName}</p>
        <p className="text-sm text-muted">Added by {ownerName} · {formatFileDate(current.createdAt)} · {formatBytes(current.sizeBytes)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a href={current.downloadUrl} className="btn-secondary"><Download size={16} aria-hidden="true" /> Download</a>
        <button type="button" onClick={toggleVisibility} disabled={busy} className="btn-secondary disabled:opacity-60">
          {busy ? 'Saving…' : current.customerVisible ? <><EyeOff size={16} aria-hidden="true" /> Make private</> : <><Eye size={16} aria-hidden="true" /> Make visible</>}
        </button>
        <a href={`/dashboard/agreements/${agreementId}/attachments`} className="btn-secondary">All attachments</a>
      </div>
      {note ? <p role="alert" className="rounded-lg border border-bad/30 bg-bad-bg p-3 text-sm text-bad">{note}</p> : null}

      {/* Thumbnails */}
      {pictures.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="All pictures">
          {pictures.map((p, i) => (
            <li key={p.id} className="shrink-0">
              <button type="button" onClick={() => setFeatured(i)} aria-label={`Show ${p.fileName}`} aria-pressed={i === featured}
                className={`block h-20 w-20 overflow-hidden rounded-xl border-2 bg-page ${i === featured ? 'border-brand' : 'border-line'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumbUrl ?? p.viewUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Full-size viewer */}
      <dialog ref={dialog} onClose={() => setOpenIndex(null)} onClick={(e) => { if (e.target === dialog.current) setOpenIndex(null); }}
        className="m-auto max-h-[92vh] w-[min(96vw,64rem)] rounded-2xl border-0 bg-white p-3 backdrop:bg-black/70" aria-label={open?.fileName ?? 'Picture'}>
        {open ? (
          <>
            <div className="flex items-center justify-between gap-2 pb-2">
              <p className="min-w-0 break-words text-sm font-semibold text-navy">{open.fileName}</p>
              <button type="button" onClick={() => setOpenIndex(null)} className="btn-secondary shrink-0" aria-label="Close"><X size={16} aria-hidden="true" /> Close</button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.thumbUrl ?? open.viewUrl} alt={open.fileName} className="mx-auto max-h-[70vh] max-w-full object-contain" />
            <p className="mt-2 text-sm text-muted">Added by {ownerName} · {formatFileDate(open.createdAt)} · {formatBytes(open.sizeBytes)} · {open.customerVisible ? 'Visible to client' : 'Private — only you'}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => go(-1)} disabled={openIndex === 0} className="btn-secondary disabled:opacity-60"><ChevronLeft size={16} aria-hidden="true" /> Previous</button>
              <span className="text-sm text-muted">{(openIndex ?? 0) + 1} of {pictures.length}</span>
              <button type="button" onClick={() => go(1)} disabled={openIndex === pictures.length - 1} className="btn-secondary disabled:opacity-60">Next <ChevronRight size={16} aria-hidden="true" /></button>
              <a href={open.downloadUrl} className="btn-primary"><Download size={16} aria-hidden="true" /> Download</a>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
