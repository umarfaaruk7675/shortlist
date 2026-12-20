import { renderResumePdf } from '../src/lib/resume/pdf';
import { compact, emptyResume, resumeDataSchema, resumeToText } from '../src/lib/resume/schema';
import { inventoryResume } from '../src/lib/match/keywords';
import { textToResumeData } from '../src/lib/resume/from-text';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const d = emptyResume({
  fullName: 'Ravi Kumar', email: 'ravi@example.com', phone: '+91 98765 43210', location: 'Hyderabad',
  summary: 'QA engineer — two years of Selenium work, ₹ budgets “quoted”.',
  experience: [{ role: 'QA Intern', company: 'Acme', location: '', start: 'Jan 2024', end: 'Present', bullets: ['Automated 120 tests with Selenium and Java', '', ' '] }],
  skills: [{ label: 'Languages', items: 'Java, Python, SQL' }, { label: 'Empty', items: '' }],
});

(async () => {
  const text = resumeToText(d);
  check('text has standard headings', ['SUMMARY', 'EXPERIENCE', 'EDUCATION', 'SKILLS'].filter((h) => text.includes(h)).length >= 3);
  check('empty bullets and groups are dropped', !text.includes('- \n') && !text.includes('Empty:'));
  check('blank education row is dropped', compact(d).education.length === 0);
  check('skills in the text are recognised for matching', ['selenium', 'java', 'python'].every((s) => [...inventoryResume(text).keys()].some((k) => k.includes(s))));
  const pdf = await renderResumePdf(d);
  check('classic PDF renders despite non-Latin characters', pdf.length > 1000 && Buffer.from(pdf.slice(0, 5)).toString() === '%PDF-');
  const modern = await renderResumePdf({ ...d, style: 'modern' });
  check('modern PDF renders', modern.length > 1000);
  const long = await renderResumePdf({ ...d, experience: Array.from({ length: 10 }, () => ({ ...d.experience[0]!, bullets: Array(10).fill('A long bullet point that wraps across more than one line so the page fills up and has to break onto a second page cleanly.') })) });
  check('long resumes break onto more pages', long.length > modern.length);
  check('schema rejects a missing name', !resumeDataSchema.safeParse({ ...d, fullName: '' }).success);
  const parsed = textToResumeData('Asha Rao\nasha@example.com | github.com/asha\n\nPUBLICATIONS\n- Deep Learning for Fire Detection, AI Healthcare Book, 2025 https://doi.org/10.1/x\n\nCERTIFICATIONS\n- AWS Cloud Practitioner, Amazon, 2024 https://aws.amazon.com/cert/1');
  check('publications are read from an upload', parsed.publications.length === 1 && parsed.publications[0]!.year === '2025' && parsed.publications[0]!.link.startsWith('https://doi.org'));
  check('certificate links are read from an upload', parsed.certifications[0]?.link.startsWith('https://aws.amazon.com') === true);
  check('old saved resumes without publications still parse', resumeDataSchema.safeParse({ fullName: 'A', email: 'a@b.co' }).success);
  const withPubs = resumeToText({ ...d, publications: [{ title: 'Paper', venue: 'Journal', year: '2025', link: '' }] });
  check('publications appear in the resume text', withPubs.includes('PUBLICATIONS') && withPubs.includes('Paper, Journal, 2025'));
  const prof = textToResumeData('Asha Rao\nasha@example.com | https://leetcode.com/u/asha | https://www.kaggle.com/asha | https://asha.dev/');
  check('coding profiles are read into their own list', prof.profiles.map((x) => x.kind).join(',') === 'LeetCode,Kaggle' && prof.website.includes('asha.dev'));
  if (failed) { console.error(`${failed} resume check(s) failed`); process.exit(1); }
})();
