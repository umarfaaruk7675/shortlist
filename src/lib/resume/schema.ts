import { z } from 'zod';

/**
 * A resume built in Shortliz's builder. Stored on the resume row as
 * parsed.builder, so the same data renders the PDF the user downloads and the
 * PDF the apply worker uploads.
 */

const line = (max = 160) => z.string().trim().max(max).default('');

export const educationSchema = z.object({
  degree: line(), school: line(), location: line(80), start: line(20), end: line(20), score: line(40),
});

export const experienceSchema = z.object({
  role: line(), company: line(), location: line(80), start: line(20), end: line(20),
  bullets: z.array(z.string().trim().max(400)).max(10).default([]),
});

export const projectSchema = z.object({
  name: line(), link: line(200), tech: line(200), bullets: z.array(z.string().trim().max(400)).max(8).default([]),
});

export const certificationSchema = z.object({ name: line(), issuer: line(120), year: line(20), link: line(300) });

export const publicationSchema = z.object({ title: line(250), venue: line(200), year: line(20), link: line(300) });

/** Coding and portfolio profiles shown as named links in the resume header. */
export const PROFILE_KINDS = [
  'LeetCode', 'HackerRank', 'CodeChef', 'Codeforces', 'GeeksforGeeks', 'Kaggle', 'Hugging Face',
  'Stack Overflow', 'Google Scholar', 'Medium', 'Dev.to', 'Behance', 'Dribbble', 'X', 'YouTube', 'Other',
] as const;

const PROFILE_HOSTS: Array<[RegExp, (typeof PROFILE_KINDS)[number]]> = [
  [/leetcode\.com/i, 'LeetCode'], [/hackerrank\.com/i, 'HackerRank'], [/codechef\.com/i, 'CodeChef'],
  [/codeforces\.com/i, 'Codeforces'], [/geeksforgeeks\.org/i, 'GeeksforGeeks'], [/kaggle\.com/i, 'Kaggle'],
  [/huggingface\.co/i, 'Hugging Face'], [/stackoverflow\.com/i, 'Stack Overflow'], [/scholar\.google/i, 'Google Scholar'],
  [/medium\.com/i, 'Medium'], [/dev\.to/i, 'Dev.to'], [/behance\.net/i, 'Behance'], [/dribbble\.com/i, 'Dribbble'],
  [/(twitter|x)\.com/i, 'X'], [/youtube\.com|youtu\.be/i, 'YouTube'],
];

/** Which platform a profile URL belongs to, or '' when unknown. */
export function profileKind(url: string): string {
  return PROFILE_HOSTS.find(([re]) => re.test(url))?.[1] ?? '';
}

export const profileLinkSchema = z.object({ kind: line(40), url: line(300) });

export const skillGroupSchema = z.object({ label: line(60), items: line(600) });

export const resumeDataSchema = z.object({
  style: z.enum(['classic', 'modern']).default('classic'),
  fullName: z.string().trim().min(1, 'Add your name').max(120),
  headline: line(120),
  email: z.string().trim().email('Add a valid email').max(254),
  phone: line(40),
  location: line(120),
  linkedin: line(200),
  website: line(200),
  github: line(200),
  profiles: z.array(profileLinkSchema).max(8).default([]),
  summary: z.string().trim().max(1200).default(''),
  experience: z.array(experienceSchema).max(10).default([]),
  projects: z.array(projectSchema).max(10).default([]),
  education: z.array(educationSchema).max(6).default([]),
  skills: z.array(skillGroupSchema).max(8).default([]),
  publications: z.array(publicationSchema).max(10).default([]),
  certifications: z.array(certificationSchema).max(15).default([]),
  achievements: z.array(z.string().trim().max(300)).max(10).default([]),
  languages: line(200),
});

export type ResumeData = z.infer<typeof resumeDataSchema>;
export type Experience = z.infer<typeof experienceSchema>;
export type Education = z.infer<typeof educationSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Publication = z.infer<typeof publicationSchema>;

export const emptyResume = (seed: Partial<ResumeData> = {}): ResumeData => ({
  style: 'classic',
  fullName: '', headline: '', email: '', phone: '', location: '', linkedin: '', website: '', github: '', profiles: [], summary: '',
  experience: [], projects: [],
  education: [{ degree: '', school: '', location: '', start: '', end: '', score: '' }],
  skills: [
    { label: 'Languages', items: '' },
    { label: 'Frameworks and tools', items: '' },
  ],
  publications: [], certifications: [], achievements: [], languages: '',
  ...seed,
});

const filled = (o: Record<string, unknown>) =>
  Object.values(o).some((v) => (Array.isArray(v) ? v.some((x) => String(x).trim()) : String(v ?? '').trim()));

/** Drop empty rows the form keeps around for typing into. */
export function compact(d: ResumeData): ResumeData {
  const bullets = (b: string[]) => b.map((x) => x.trim()).filter(Boolean);
  return {
    ...d,
    experience: d.experience.map((e) => ({ ...e, bullets: bullets(e.bullets) })).filter(filled),
    projects: d.projects.map((p) => ({ ...p, bullets: bullets(p.bullets) })).filter(filled),
    education: d.education.filter(filled),
    skills: d.skills.filter((s) => s.items.trim()),
    profiles: (d.profiles ?? []).filter((x) => x.url.trim()),
    publications: (d.publications ?? []).filter(filled),
    certifications: d.certifications.filter(filled),
    achievements: d.achievements.map((a) => a.trim()).filter(Boolean),
  };
}

export const dateRange = (start: string, end: string) =>
  [start.trim(), end.trim()].filter(Boolean).join(' - ');

/**
 * Plain text with standard headings. This is what matching reads and what
 * the tailoring step rewords, so it follows the same ATS rules as the PDF.
 */
export function resumeToText(raw: ResumeData): string {
  const d = compact(raw);
  const out: string[] = [];
  out.push(d.fullName);
  if (d.headline) out.push(d.headline);
  out.push([d.email, d.phone, d.location, d.linkedin, d.github, d.website, ...d.profiles.map((x) => x.url)].filter(Boolean).join(' | '));

  const section = (title: string, body: string[]) => {
    if (!body.length) return;
    out.push('', title.toUpperCase(), ...body);
  };

  section('Summary', d.summary ? [d.summary] : []);
  section('Experience', d.experience.flatMap((e) => [
    [e.role, e.company].filter(Boolean).join(', ') + (dateRange(e.start, e.end) ? ` (${dateRange(e.start, e.end)})` : '') + (e.location ? `, ${e.location}` : ''),
    ...e.bullets.map((b) => `- ${b}`),
  ]));
  section('Projects', d.projects.flatMap((p) => [
    p.name + (p.tech ? ` | ${p.tech}` : '') + (p.link ? ` | ${p.link}` : ''),
    ...p.bullets.map((b) => `- ${b}`),
  ]));
  section('Publications', d.publications.map((x) => [x.title, x.venue, x.year, x.link].filter(Boolean).join(', ')));
  section('Education', d.education.map((e) =>
    [e.degree, e.school, e.location].filter(Boolean).join(', ')
    + (dateRange(e.start, e.end) ? ` (${dateRange(e.start, e.end)})` : '')
    + (e.score ? `, ${e.score}` : '')));
  section('Skills', d.skills.map((s) => (s.label ? `${s.label}: ${s.items}` : s.items)));
  section('Certifications', d.certifications.map((c) => [c.name, c.issuer, c.year, c.link].filter(Boolean).join(', ')));
  section('Achievements', d.achievements.map((a) => `- ${a}`));
  if (d.languages) section('Languages', [d.languages]);
  return out.join('\n').trim();
}
