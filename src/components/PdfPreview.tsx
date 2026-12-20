'use client';

import { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { ResumeData } from '@/lib/resume/schema';

/**
 * Shows a resume as real PDF pages: either the file the user uploaded (src)
 * or one rendered from the resume builder (data). Pages are drawn onto
 * canvases with PDF.js, so it looks the same on phones, where browsers will
 * not show a PDF inside a page.
 */
export function PdfPreview({ src, data, fileName }: { src?: string; data?: ResumeData; fileName: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let made: string | null = null;
    (async () => {
      try {
        let bytes: Uint8Array;
        if (src) {
          const res = await fetch(src);
          if (!res.ok) throw new Error(`fetch ${res.status}`);
          bytes = new Uint8Array(await res.arrayBuffer());
        } else if (data) {
          const { renderResumePdf } = await import('@/lib/resume/pdf');
          bytes = await renderResumePdf(data);
        } else return;
        if (cancelled) return;
        made = URL.createObjectURL(new Blob([bytes.slice() as BlobPart], { type: 'application/pdf' }));
        setUrl(made);

        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        const host = box.current;
        if (!host || cancelled) return;
        host.replaceChildren();
        const width = host.clientWidth || 640;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        for (let n = 1; n <= Math.min(doc.numPages, 6); n++) {
          const page = await doc.getPage(n);
          const base = page.getViewport({ scale: 1 });
          const view = page.getViewport({ scale: (width / base.width) * ratio });
          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(view.width);
          canvas.height = Math.floor(view.height);
          canvas.className = 'pdfp-page';
          canvas.setAttribute('aria-label', `Resume page ${n}`);
          host.appendChild(canvas);
          await page.render({ canvas, viewport: view }).promise;
          if (cancelled) return;
        }
        setState('ready');
      } catch (e) {
        console.error('resume preview failed', e);
        if (!cancelled) setState('error');
      }
    })();
    return () => { cancelled = true; if (made) URL.revokeObjectURL(made); };
  }, [src, data]);

  return (
    <div className="pdfp">
      <div className="pdfp-bar">
        <span>{fileName}</span>
        {url && <a className="btn btn-ghost btn-sm" href={url} download={fileName}><Download /> Download</a>}
      </div>
      {state === 'loading' && <div className="pdfp-skel"><span className="spin" /> Loading your resume…</div>}
      {state === 'error' && <p className="fine">Could not show the preview. Try Download instead.</p>}
      <div ref={box} className="pdfp-pages" />
    </div>
  );
}
