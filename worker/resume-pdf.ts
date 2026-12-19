/**
 * Render resume text as a plain, single-column PDF for upload.
 *
 * Deliberately simple: one standard font, no tables, no columns, no images.
 * That is what applicant tracking systems parse best, and it matches the
 * formatting rules the tailoring step follows.
 */

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/** The standard PDF fonts only cover Latin-1; replace what they cannot draw. */
function latin1(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2022\u25AA\u25E6\u2023\u2043]/g, '-')
    .replace(/\u20B9/g, 'INR ')
    .replace(/\u2026/g, '...')
    .replace(/\r\n?/g, '\n')
    // Tabs cannot be measured by the standard fonts and would abort the batch.
    .replace(/[\t\v\f]+/g, ' ')
    .replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '');
}

export async function resumePdf(text: string, name: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${name || 'Resume'} - Resume`);
  doc.setAuthor(name || '');
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const W = 595.28, H = 841.89, M = 54;
  const size = 10.5, lead = 14.5, max = W - M * 2;
  let page = doc.addPage([W, H]);
  let y = H - M;

  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };

  const lines = latin1(text).split('\n');
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { y -= lead * 0.6; if (y < M) newPage(); continue; }

    // A short all-caps line or one ending in a colon reads as a heading.
    const heading = line.length < 48 && (/^[A-Z0-9 &/,.-]+$/.test(line.trim()) || /:$/.test(line.trim()));
    const f = heading ? bold : font;
    const s = heading ? size + 1 : size;

    const words = line.split(/(\s+)/);
    let cur = '';
    for (const w of words) {
      const next = cur + w;
      if (f.widthOfTextAtSize(next, s) > max && cur.trim()) {
        if (y < M) newPage();
        page.drawText(cur.trimEnd(), { x: M, y, size: s, font: f, color: rgb(0.07, 0.07, 0.09) });
        y -= lead;
        cur = w.trimStart();
      } else {
        cur = next;
      }
    }
    if (cur.trim()) {
      if (y < M) newPage();
      page.drawText(cur.trimEnd(), { x: M, y, size: s, font: f, color: rgb(0.07, 0.07, 0.09) });
      y -= heading ? lead + 2 : lead;
    }
  }
  return doc.save();
}
