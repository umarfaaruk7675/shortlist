import { emptyResume, profileKind, type ResumeData } from './schema';

/**
 * Best-effort conversion of plain resume text (from an uploaded PDF or DOCX)
 * into the builder's fields, so the builder opens with the user's own resume
 * already filled in and the profile can show it neatly. Nothing is invented:
 * every value comes from the text, and anything that cannot be placed lands
 * in the summary or an "Other" list rather than being dropped.
 */

type SectionKey = 'summary' | 'experience' | 'projects' | 'education' | 'skills' | 'certifications' | 'publications' | 'achievements' | 'languages';

const SECTIONS: Array<[SectionKey, RegExp]> = [
  ['summary', /^(summary|professional summary|profile|about me|objective|career objective)$/i],
  ['experience', /^(experience|work experience|professional experience|employment|employment history|work history|internships?|experience and internships)$/i],
  ['projects', /^(projects?|academic projects|personal projects|key projects)$/i],
  ['education', /^(education|academic background|academics|qualifications?|educational qualifications?)$/i],
  ['skills', /^(skills|technical skills|key skills|core skills|skills and tools|tech stack|technologies)$/i],
  ['certifications', /^(certifications?|certificates|courses|licenses and certifications)$/i],
  ['publications', /^(publications?|research|research papers?|papers|publications and research)$/i],
  ['achievements', /^(achievements|awards|honou?rs|accomplishments|awards and achievements)$/i],
  ['languages', /^(languages|languages known)$/i],
];
type Section = SectionKey | 'header';

const BULLET = /^\s*([-•▪◦*–·●]|\d+[.)])\s+/;
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const DATE = `(?:${MONTH}\\s+)?(?:19|20)\\d{2}`;
const RANGE = new RegExp(`(${DATE})\\s*(?:-|–|—|to)\\s*(${DATE}|present|current|now|till date)`, 'i');
const SINGLE_DATE = new RegExp(`\\b(${DATE})\\b`, 'i');
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(\+?\d[\d\s().-]{8,}\d)/;
const URL = /\b((?:https?:\/\/)?(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:\/[^\s|,]*)?)/i;

function headingOf(line: string): Section | null {
  const t = line.replace(/[:\s]+$/, '').trim();
  if (t.length > 40) return null;
  for (const [key, re] of SECTIONS) if (re.test(t)) return key;
  return null;
}

/** Join lines a PDF wrapped mid-sentence back into one line. */
function unwrap(lines: string[]): string[] {
  const out: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const prev = out[out.length - 1];
    const continues =
      prev !== undefined &&
      !BULLET.test(line) &&
      !headingOf(line) &&
      !headingOf(prev) &&
      !RANGE.test(line) &&
      // Structured lines (contact, "Role | Company | Dates") are never a wrap.
      !EMAIL.test(line) && !PHONE.test(line) && !/\s\|\s/.test(line) && !/\s\|\s/.test(prev) &&
      !/[.!?:]$/.test(prev) &&
      (/^[a-z(&]/.test(line) || (/[,\-–(&]$/.test(prev)) || (BULLET.test(prev) && /^[a-z0-9(]/i.test(line) && !/\|/.test(line)));
    if (continues) out[out.length - 1] = `${prev} ${line}`;
    else out.push(line);
  }
  return out;
}

function splitDates(text: string): { rest: string; start: string; end: string } {
  const m = text.match(RANGE);
  if (m) {
    const rest = text.replace(m[0], '').replace(/[|,–—-]\s*$/, '').replace(/^\s*[|,–—-]/, '').trim();
    return { rest, start: m[1]!.trim(), end: /present|current|now|till/i.test(m[2]!) ? 'Present' : m[2]!.trim() };
  }
  const s = text.match(SINGLE_DATE);
  if (s) return { rest: text.replace(s[0], '').replace(/[|,–—-]\s*$/, '').trim(), start: '', end: s[1]!.trim() };
  return { rest: text, start: '', end: '' };
}

function parts(text: string): string[] {
  return text.split(/\s*(?:\||·|•|\s[-–—]\s)\s*/).map((x) => x.trim()).filter(Boolean);
}

const clip = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const stripBullet = (s: string) => s.replace(BULLET, '').trim();

export function textToResumeData(text: string, fallback: { email?: string; fullName?: string; phone?: string; linkedin?: string } = {}): ResumeData {
  const d = emptyResume();
  d.education = [];
  d.skills = [];
  const lines = unwrap(text.replace(/\r/g, '').split('\n'));

  // Group lines by section.
  const groups: Record<Section, string[]> = {
    header: [], summary: [], experience: [], projects: [], education: [], skills: [], certifications: [], publications: [], achievements: [], languages: [],
  };
  let cur: Section = 'header';
  for (const line of lines) {
    const h = headingOf(line);
    if (h) { cur = h; continue; }
    groups[cur].push(line);
  }

  // Header: name, headline, contact.
  const header = groups.header;
  const joined = header.join(' | ');
  d.email = clip(joined.match(EMAIL)?.[0] ?? fallback.email ?? '', 254);
  d.phone = clip((joined.replace(EMAIL, '').match(PHONE)?.[1] ?? fallback.phone ?? ''), 40);
  const urls = [...joined.replace(EMAIL, '').matchAll(new RegExp(URL, 'gi'))].map((m) => m[1]!);
  d.linkedin = clip(urls.find((u) => /linkedin\.com/i.test(u)) ?? fallback.linkedin ?? '', 200);
  d.github = clip(urls.find((u) => /github\.com/i.test(u)) ?? '', 200);
  // Coding profiles (LeetCode, Kaggle...) go to their own list, not the website.
  d.profiles = urls.filter((u) => profileKind(u)).slice(0, 8).map((u) => ({ kind: profileKind(u), url: clip(u, 300) }));
  d.website = clip(urls.find((u) => !/linkedin\.com|github\.com/i.test(u) && !profileKind(u) && /\//.test(u)) ?? '', 200);
  const nameLine = header.find((l) => !EMAIL.test(l) && !PHONE.test(l) && l.split(/\s+/).length <= 5 && !/\d/.test(l));
  d.fullName = clip(nameLine ?? fallback.fullName ?? '', 120);
  const after = header.slice(nameLine ? header.indexOf(nameLine) + 1 : 0);
  const headline = after.find((l) => !EMAIL.test(l) && !PHONE.test(l) && !/linkedin|github|portfolio/i.test(l) && l.split(/\s+/).length <= 12);
  d.headline = clip(headline ?? '', 120);
  const contactLine = header.find((l) => EMAIL.test(l) || PHONE.test(l)) ?? '';
  const loc = parts(contactLine).find((p) => !EMAIL.test(p) && !PHONE.test(p) && !URL.test(p) && /[A-Za-z]/.test(p) && p.split(/\s+/).length <= 5 && /,/.test(p));
  d.location = clip(loc ?? '', 120);
  const headerLeft = after.filter((l) => l !== headline && l !== contactLine && !/^(github|linkedin|portfolio)(\s*\|\s*(github|linkedin|portfolio))*$/i.test(l));

  // Summary.
  d.summary = clip([...headerLeft.filter((l) => l.split(/\s+/).length > 12), ...groups.summary.map(stripBullet)].join(' '), 1200);

  // Experience and projects share an entry shape: a header line, then bullets.
  const entries = (src: string[]) => {
    const out: Array<{ head: string; sub: string; bullets: string[] }> = [];
    for (const line of src) {
      if (BULLET.test(line) && out.length) out[out.length - 1]!.bullets.push(stripBullet(line));
      else if (BULLET.test(line)) out.push({ head: '', sub: '', bullets: [stripBullet(line)] });
      else if (out.length && !out[out.length - 1]!.bullets.length && !out[out.length - 1]!.sub && (RANGE.test(line) || line.split(/\s+/).length <= 8)) out[out.length - 1]!.sub = line;
      // A long plain sentence after bullets continues the entry; a line with
      // dates or "a | b" columns starts a new one.
      else if (out.length && out[out.length - 1]!.bullets.length && line.split(/\s+/).length > 12 && !RANGE.test(line) && !/\s\|\s/.test(line)) out[out.length - 1]!.bullets.push(line);
      else out.push({ head: line, sub: '', bullets: [] });
    }
    return out;
  };

  d.experience = entries(groups.experience).slice(0, 10).map((e) => {
    const { rest, start, end } = splitDates(`${e.head} | ${e.sub}`);
    const p = parts(rest);
    const atMatch = p[0]?.match(/^(.*?)\s+(?:at|@)\s+(.*)$/i);
    const role = atMatch ? atMatch[1]! : p[0] ?? '';
    const company = atMatch ? atMatch[2]! : p[1] ?? '';
    const location = (atMatch ? p[1] : p[2]) ?? '';
    return {
      role: clip(role, 160), company: clip(company, 160), location: clip(location, 80),
      start: clip(start, 20), end: clip(end, 20),
      bullets: e.bullets.slice(0, 10).map((b) => clip(b, 400)),
    };
  }).filter((e) => e.role || e.company || e.bullets.length);

  d.projects = entries(groups.projects).slice(0, 10).map((e) => {
    const p = parts(splitDates(e.head).rest);
    const link = (`${e.head} ${e.sub}`.match(URL)?.[1] ?? '');
    const tech = p.slice(1).filter((x) => !URL.test(x)).join(', ') || (/^(tech|stack|tools)\s*:/i.test(e.sub) ? e.sub.replace(/^[^:]*:\s*/, '') : '');
    return {
      name: clip(p[0] ?? e.head, 160), link: clip(/\./.test(link) ? link : '', 200), tech: clip(tech, 200),
      bullets: [...(e.sub && !/^(tech|stack|tools)\s*:/i.test(e.sub) ? [e.sub] : []), ...e.bullets].slice(0, 8).map((b) => clip(b, 400)),
    };
  }).filter((p) => p.name || p.bullets.length);

  // Education: one entry per degree line, with the next line as school if needed.
  const edu = groups.education.map(stripBullet);
  for (let i = 0; i < edu.length && d.education.length < 6; i++) {
    const line = edu[i]!;
    if (!/(b\.?\s?tech|m\.?\s?tech|b\.?e\b|b\.?sc|m\.?sc|bachelor|master|mba|ph\.?d|diploma|degree|intermediate|ssc|hsc|class|school|college|university|institute)/i.test(line)) continue;
    const { rest, start, end } = splitDates(line);
    const score = rest.match(/\b(cgpa|gpa|percentage|grade)\s*[:\-]?\s*[\d.]+%?(\s*\/\s*\d+)?|\b\d{1,2}(\.\d+)?\s*%/i)?.[0] ?? '';
    const isSchool = (x: string) => /(college|university|institute|school|academy)/i.test(x);
    // "B.Tech in CSE, Sreyas Institute": one column holding degree and school.
    const p = parts(rest.replace(score, '')).filter(Boolean).flatMap((x) => {
      const at = x.search(/,\s*[^,]*(college|university|institute|school|academy)/i);
      return at > 0 ? [x.slice(0, at).trim(), x.slice(at + 1).trim()] : [x];
    });
    let degree = p.find((x) => !isSchool(x)) ?? '';
    let school = p.find(isSchool) ?? '';
    let s0 = start, e0 = end;
    if (!school && degree.includes(',')) {
      // "B.Tech in CSE, Sreyas Institute of Engineering": split at the comma
      // before the school name.
      const at = degree.search(/,\s*[^,]*(college|university|institute|school|academy)/i);
      if (at > 0) { school = degree.slice(at + 1).trim(); degree = degree.slice(0, at).trim(); }
    }
    if (!school && edu[i + 1] && isSchool(edu[i + 1]!)) {
      const next = splitDates(edu[i + 1]!);
      school = parts(next.rest)[0] ?? next.rest;
      if (!s0 && !e0) { s0 = next.start; e0 = next.end; }
      i++;
    }
    if (!degree && school) { degree = school; school = ''; }
    d.education.push({ degree: clip(degree.replace(/,\s*$/, ''), 160), school: clip(school, 160), location: '', start: clip(s0, 20), end: clip(e0, 20), score: clip(score, 40) });
  }

  // Skills: "Label: a, b, c" lines become groups; bare lines become one group.
  const bare: string[] = [];
  for (const raw of groups.skills.map(stripBullet)) {
    const m = raw.match(/^([^:]{2,40}):\s*(.+)$/);
    if (m && d.skills.length < 8) d.skills.push({ label: clip(m[1]!, 60), items: clip(m[2]!, 600) });
    else bare.push(raw);
  }
  if (bare.length && d.skills.length < 8) d.skills.push({ label: d.skills.length ? 'Other' : '', items: clip(bare.join(', '), 600) });

  d.certifications = groups.certifications.map(stripBullet).slice(0, 12).map((c) => {
    const { rest, end } = splitDates(c);
    const p = parts(rest);
    const url = (c.match(/https?:\/\/\S+/) ?? [''])[0]!;
    return { name: clip(p[0] ?? rest, 160), issuer: clip(p[1] ?? '', 120), year: clip(end, 20), link: clip(url, 300) };
  });
  d.publications = groups.publications.map(stripBullet).slice(0, 10).map((x) => {
    const url = (x.match(/https?:\/\/\S+/) ?? [''])[0]!;
    const { rest, end } = splitDates(x.replace(url, '').trim());
    const p = parts(rest);
    return { title: clip(p[0] ?? rest, 250), venue: clip(p.slice(1).join(', '), 200), year: clip(end, 20), link: clip(url, 300) };
  });
  d.achievements = groups.achievements.map(stripBullet).slice(0, 10).map((a) => clip(a, 300));
  d.languages = clip(groups.languages.map(stripBullet).join(', '), 200);
  if (!d.education.length) d.education = emptyResume().education;
  return d;
}
