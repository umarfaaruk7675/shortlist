/**
 * Render a builder resume as a one-column, ATS-friendly PDF.
 *
 * Layout: centred name and contact line, uppercase section headings with a
 * hairline rule, entries with the title on the left and dates flush right,
 * bullets with a hanging indent so wrapped lines align under the text.
 * Standard PDF fonts only (Times or Helvetica), so it renders the same in the
 * browser preview, the download and the copy the apply worker uploads.
 */

import { PDFDocument, PDFString, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { compact, dateRange, profileKind, type ResumeData } from './schema';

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

  /** A clickable area over text already drawn (links survive in the PDF). */
  const link = (x: number, w: number, s: number, url: string) => {
    const href = /^(https?:|mailto:)/i.test(url) ? url : `https://${url}`;
    const annot = doc.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [x, y - s * 0.25, x + w, y + s * 0.9], Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(winAnsi(href)) },
    });
    page.node.addAnnot(doc.context.register(annot));
  };
  const bare = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');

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
    const placed = { lw: width(l, lf, s), rx: right - rw, rw, base: y };
    y -= lead;
    return placed;
  };
  /** split() with links on the left and/or right text. */
  const splitLinked = (left: string, right_: string, lf: PDFFont, rf: PDFFont, s: number, color: ReturnType<typeof rgb>, leftUrl?: string, rightUrl?: string) => {
    const p = split(left, right_, lf, rf, s, color);
    const now = y; y = p.base;
    if (leftUrl) link(MX, p.lw, s, leftUrl);
    if (rightUrl && right_) {
      link(p.rx, p.rw, s, rightUrl);
      page.drawLine({ start: { x: p.rx, y: y - 1.4 }, end: { x: p.rx + p.rw, y: y - 1.4 }, thickness: 0.45, color: SOFT });
    }
    y = now;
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
  const items: { t: string; url?: string }[] = [
    { t: d.email, url: d.email ? `mailto:${d.email}` : undefined },
    { t: d.phone },
    { t: d.location },
    // Profiles show as their name (LinkedIn, GitHub, Portfolio) with the link
    // behind it, the way recruiters expect, instead of a long URL.
    { t: d.linkedin ? 'LinkedIn' : '', url: d.linkedin || undefined },
    { t: d.github ? 'GitHub' : '', url: d.github || undefined },
    { t: d.website ? 'Portfolio' : '', url: d.website || undefined },
    ...d.profiles.map((x) => ({
      t: x.kind && x.kind !== 'Other' ? x.kind : profileKind(x.url) || bare(x.url).split('/')[0]!,
      url: x.url,
    })),
  ].filter((c) => c.t);
  if (items.length) {
    const cs = body - 1;
    const sep = '  |  ';
    // Fit as many items as possible on each centred line.
    // Contact details on the first line, profile links on the next.
    let rows: (typeof items)[] = [[]];
    let linksStarted = false;
    for (const c of items) {
      const isProfile = !!c.url && !c.url.startsWith('mailto:');
      if (isProfile && !linksStarted) { linksStarted = true; if (rows[rows.length - 1]!.length) rows.push([]); }
      const tryRow = [...rows[rows.length - 1]!, c];
      if (width(winAnsi(tryRow.map((x) => x.t).join(sep)), font, cs) > right - MX && rows[rows.length - 1]!.length) rows.push([c]);
      else rows[rows.length - 1] = tryRow;
    }
    rows = rows.filter((r) => r.length);
    for (const r of rows) {
      let x = (W - width(winAnsi(r.map((c) => c.t).join(sep)), font, cs)) / 2;
      r.forEach((c, k) => {
        const t = winAnsi(c.t);
        const w = width(t, font, cs);
        // Named links (LinkedIn, GitHub...) are underlined so they read as links.
        const named = !!c.url && !c.url.startsWith('mailto:');
        page.drawText(t, { x, y, size: cs, font, color: named ? INK : SOFT });
        if (named) page.drawLine({ start: { x, y: y - 1.4 }, end: { x: x + w, y: y - 1.4 }, thickness: 0.45, color: SOFT });
        if (c.url) link(x, w, cs, c.url);
        x += w;
        if (k < r.length - 1) { page.drawText(sep, { x, y, size: cs, font, color: SOFT }); x += width(sep, font, cs); }
      });
      y -= cs * 1.45;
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
      splitLinked(p.name, p.link ? (/github\.com/i.test(p.link) ? 'GitHub' : 'Live demo') : '', bold, font, body, INK, p.link || undefined, p.link || undefined);
      if (p.tech) para(p.tech, italic, body, MX, SOFT);
      p.bullets.forEach(bullet);
    });
  }

  if (d.publications.length) {
    heading('Publications');
    d.publications.forEach((x, i) => {
      if (i) y -= 3;
      splitLinked(x.title, x.year, bold, font, body, INK, x.link || undefined);
      if (x.venue || x.link) splitLinked(x.venue, x.link ? 'Read paper' : '', italic, font, body - 0.6, SOFT, undefined, x.link || undefined);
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
    // One value column for every group, so the skills line up down the page.
    // Labels wider than the column wrap inside it.
    const labels = d.skills.map((s) => (s.label ? `${winAnsi(s.label)}:` : ''));
    const col = Math.min(Math.max(...labels.map((l) => width(l, bold, body)), 0) + 10, (right - MX) * 0.3);
    d.skills.forEach((s, k) => {
      if (!s.label) { para(s.items); return; }
      const ll = wrap(labels[k]!, bold, body, col - 8);
      const vl = wrap(s.items, font, body, right - MX - col);
      for (let i = 0; i < Math.max(ll.length, vl.length); i++) {
        ensure(lead);
        if (ll[i]) text(ll[i]!, MX, bold, body, INK);
        if (vl[i]) text(vl[i]!, MX + col, font, body, SOFT);
        y -= lead;
      }
      y -= 1.5;
    });
  }

  if (d.certifications.length) {
    heading('Certifications');
    for (const c of d.certifications) {
      const label = [c.name, c.issuer].filter(Boolean).join(', ') + (c.link ? '  |  Credential' : '');
      splitLinked(label, c.year, font, font, body, SOFT, c.link || undefined);
    }
  }

  if (d.achievements.length) { heading('Achievements'); d.achievements.forEach(bullet); }
  if (d.languages) { heading('Languages'); para(d.languages); }

  return doc.save();
}
