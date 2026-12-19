/**
 * Render a builder resume as a one-column, ATS-friendly PDF.
 *
 * Layout: centred name and contact line, uppercase section headings with a
 * hairline rule, entries with the title on the left and dates flush right,
 * bullets with a hanging indent so wrapped lines align under the text.
 * Standard PDF fonts only (Times or Helvetica), so it renders the same in the
 * browser preview, the download and the copy the apply worker uploads.
 */

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { compact, dateRange, type ResumeData } from './schema';

/** The standard fonts cover WinAnsi only; swap out what they cannot draw. */
export function winAnsi(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u25AA\u25E6\u2023\u2043]/g, '-')
    .replace(/\u20B9/g, 'INR ')
    .replace(/\u2026/g, '...')
    // Tabs and line breaks cannot be measured by the standard fonts; wrapped
    // text splits on whitespace anyway, and single-line fields want a space.
    .replace(/[\t\n\r\v\f]+/g, ' ')
    .replace(/[^\x20-\x7E\xA0-\xFF\u2022\u20AC]/g, '');
}

/** Letters the standard fonts cannot draw, which winAnsi would silently drop. */
export function unsupportedLetters(s: string): string[] {
  // Compose first ("Jose" + U+0301 becomes "José"); a mark that still stands
  // alone afterwards would be dropped too.
  return [...new Set([...s.normalize('NFC')].filter((ch) => /[\p{L}\p{M}]/u.test(ch) && ch.codePointAt(0)! > 0xff))];
}

const INK = rgb(0.07, 0.07, 0.09);
const SOFT = rgb(0.28, 0.28, 0.32);
const RULE = rgb(0.75, 0.75, 0.78);

export async function renderResumePdf(raw: ResumeData): Promise<Uint8Array> {
  const d = compact(raw);
  const doc = await PDFDocument.create();
  doc.setTitle(`${winAnsi(d.fullName)} - Resume`);
  doc.setAuthor(winAnsi(d.fullName));
  doc.setCreator('Shortliz');

  const classic = d.style !== 'modern';
  const font = await doc.embedFont(classic ? StandardFonts.TimesRoman : StandardFonts.Helvetica);
  const bold = await doc.embedFont(classic ? StandardFonts.TimesRomanBold : StandardFonts.HelveticaBold);
  const italic = await doc.embedFont(classic ? StandardFonts.TimesRomanItalic : StandardFonts.HelveticaOblique);

  const W = 595.28, H = 841.89, MX = 50, MT = 46, MB = 46;
  const body = classic ? 10.6 : 9.8;
  const lead = body * 1.32;
  const right = W - MX;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - MT;

  const ensure = (h: number) => { if (y - h < MB) { page = doc.addPage([W, H]); y = H - MT; } };
  const width = (t: string, f: PDFFont, s: number) => f.widthOfTextAtSize(t, s);
  const text = (t: string, x: number, f: PDFFont, s: number, color = INK) =>
    page.drawText(winAnsi(t), { x, y, size: s, font: f, color });

  /** Word-wrap into lines no wider than `max`. */
  const wrap = (t: string, f: PDFFont, s: number, max: number) => {
    const words = winAnsi(t).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const next = cur ? `${cur} ${w}` : w;
      if (width(next, f, s) > max && cur) { lines.push(cur); cur = w; } else cur = next;
    }
    if (cur) lines.push(cur);
    return lines;
  };

  const para = (t: string, f = font, s = body, x = MX, color = SOFT) => {
    for (const l of wrap(t, f, s, right - x)) { ensure(lead); text(l, x, f, s, color); y -= lead; }
  };

  const bullet = (t: string) => {
    const indent = MX + 12;
    const lines = wrap(t, font, body, right - indent);
    lines.forEach((l, i) => {
      ensure(lead);
      if (i === 0) text('\u2022', MX + 2, font, body, INK);
      text(l, indent, font, body, SOFT);
      y -= lead;
    });
  };

  /** Left text and right text on one line, right flush to the margin. */
  const split = (left: string, right_: string, lf: PDFFont, rf: PDFFont, s: number, color = INK) => {
    ensure(lead);
    const rw = right_ ? width(winAnsi(right_), rf, s) : 0;
    const room = right - MX - rw - 12;
    let l = winAnsi(left);
    if (width(l, lf, s) > room) {
      while (l && width(`${l}...`, lf, s) > room) l = l.slice(0, -1);
      l = `${l.trimEnd()}...`;
    }
    text(l, MX, lf, s, color);
    if (right_) text(right_, right - rw, rf, s, color);
    y -= lead;
  };

  const heading = (t: string) => {
    ensure(lead * 3);
    y -= 7;
    const s = body + 0.6;
    const label = t.toUpperCase();
    // letter-spaced heading
    let x = MX;
    for (const ch of label) { page.drawText(ch, { x, y, size: s, font: bold, color: INK }); x += width(ch, bold, s) + 0.9; }
    y -= 4;
    page.drawLine({ start: { x: MX, y }, end: { x: right, y }, thickness: 0.6, color: RULE });
    y -= lead - 1;
  };

  // Header
  const nameSize = classic ? 22 : 20;
  const nameW = width(winAnsi(d.fullName), bold, nameSize);
  y -= nameSize * 0.2;
  page.drawText(winAnsi(d.fullName), { x: (W - nameW) / 2, y, size: nameSize, font: bold, color: INK });
  y -= nameSize * 0.75;
  if (d.headline) {
    const hw = width(winAnsi(d.headline), italic, body + 0.6);
    y -= 2;
    page.drawText(winAnsi(d.headline), { x: (W - hw) / 2, y, size: body + 0.6, font: italic, color: SOFT });
    y -= lead;
  }
  const contact = [d.email, d.phone, d.location, d.linkedin.replace(/^https?:\/\/(www\.)?/, ''), d.website.replace(/^https?:\/\/(www\.)?/, '')].filter(Boolean);
  if (contact.length) {
    const cs = body - 1;
    // Fit as many items as possible on each centred line.
    let rows: string[][] = [[]];
    for (const c of contact) {
      const tryRow = [...rows[rows.length - 1]!, c];
      if (width(winAnsi(tryRow.join('  |  ')), font, cs) > right - MX && rows[rows.length - 1]!.length) rows.push([c]);
      else rows[rows.length - 1] = tryRow;
    }
    rows = rows.filter((r) => r.length);
    for (const r of rows) {
      const t = winAnsi(r.join('  |  '));
      page.drawText(t, { x: (W - width(t, font, cs)) / 2, y, size: cs, font, color: SOFT });
      y -= cs * 1.4;
    }
  }
  y -= 2;

  if (d.summary) { heading('Summary'); para(d.summary); }

  if (d.experience.length) {
    heading('Experience');
    d.experience.forEach((e, i) => {
      if (i) y -= 4;
      split(e.role || e.company, dateRange(e.start, e.end), bold, font, body);
      if (e.role && (e.company || e.location)) split(e.company, e.location, italic, italic, body, SOFT);
      e.bullets.forEach(bullet);
    });
  }

  if (d.projects.length) {
    heading('Projects');
    d.projects.forEach((p, i) => {
      if (i) y -= 4;
      split(p.name, p.link.replace(/^https?:\/\/(www\.)?/, ''), bold, font, body);
      if (p.tech) para(p.tech, italic, body, MX, SOFT);
      p.bullets.forEach(bullet);
    });
  }

  if (d.education.length) {
    heading('Education');
    d.education.forEach((e, i) => {
      if (i) y -= 4;
      split(e.degree || e.school, dateRange(e.start, e.end), bold, font, body);
      const second = [e.degree ? e.school : '', e.score].filter(Boolean).join(', ');
      if (second || e.location) split(second, e.location, italic, italic, body, SOFT);
    });
  }

  if (d.skills.length) {
    heading('Skills');
    for (const s of d.skills) {
      if (!s.label) { para(s.items); continue; }
      const label = `${winAnsi(s.label)}: `;
      const lw = width(label, bold, body);
      const lines = wrap(s.items, font, body, right - MX - lw);
      lines.forEach((l, i) => {
        ensure(lead);
        if (i === 0) text(label, MX, bold, body, INK);
        text(l, MX + lw, font, body, SOFT);
        y -= lead;
      });
    }
  }

  if (d.certifications.length) {
    heading('Certifications');
    for (const c of d.certifications) split([c.name, c.issuer].filter(Boolean).join(', '), c.year, font, font, body, SOFT);
  }

  if (d.achievements.length) { heading('Achievements'); d.achievements.forEach(bullet); }
  if (d.languages) { heading('Languages'); para(d.languages); }

  return doc.save();
}
