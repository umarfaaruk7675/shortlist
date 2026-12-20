/**
 * Regression tests for the December 2026 audit fixes: the rules that decide
 * what the apply worker may answer, log, or send.
 */
import { decide, pickYesNo, type Applicant, type FieldInfo } from '../worker/answers';
import { publicDetail, redact } from '../worker/redact';
import { validateNoNewTerms } from '../src/lib/tailor';
import { safeNext } from '../src/lib/safe-next';
import { unsupportedLetters, winAnsi } from '../src/lib/resume/pdf';
import { countryFilter, jobFitsCountries } from '../src/lib/geo';
import { SEED_BOARDS } from '../src/lib/boards';
import { analyzeJd, computeCoverage, estimateYears, extractYearsRequired, inventoryResume, toPlainText } from '../src/lib/match/keywords';
import { passesFilters, scoreJob } from '../src/lib/match/pipeline';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const base: Applicant = {
  firstName: 'Ravi', lastName: 'Kumar', fullName: 'Ravi Kumar', email: 'ravi@example.com', phone: '+91 98765 43210',
  city: 'Hyderabad', state: 'Telangana', country: 'India', postalCode: '500001', addressLine: '',
  linkedinUrl: '', websiteUrl: '', expectedSalary: '1200000',
  workCountries: [{ country: 'India', authorized: true, needsSponsorship: false }],
  answers: {}, jobCountry: null,
};
const field = (label: string, kind: FieldInfo['kind'], options: string[] = [], required = true): FieldInfo => ({ label, kind, required, options });

// Yes / No must be unambiguous
check('No never picks "Not sure"', pickYesNo(['Yes', 'Not sure'], false) === null);
check('No picks "No, I do not"', pickYesNo(['Yes, I do', 'No, I do not'], false) === 'No, I do not');
check('Yes never picks "I do not agree"', pickYesNo(['I agree', 'I do not agree'], true) === 'I agree');
check('two yes-like options are ambiguous', pickYesNo(['Yes', 'Yes, with sponsorship'], true) === null);

// Consent: privacy notices only
const bg = decide(field('I consent to a background check', 'checkbox'), base);
check('background-check consent is handed back', bg.action === 'stop');
const priv = decide(field('I have read and acknowledge the Privacy Notice', 'checkbox'), base);
check('privacy notice is acknowledged', priv.action === 'check');
const mkt = decide(field('I agree to receive marketing emails', 'checkbox', [], false), base);
check('optional marketing consent is left alone', mkt.action === 'skip');

// Work authorisation follows the country in the question
const us = decide(field('Are you legally authorized to work in the United States?', 'radio', ['Yes', 'No']), base);
check('India-only applicant is not answered Yes for the US', us.action === 'stop');
const ind = decide(field('Are you authorized to work in India?', 'radio', ['Yes', 'No']), base);
check('India question uses the India answer', ind.action === 'fill' && ind.value === 'Yes');
const vague = decide(field('Are you authorized to work in the country of this role?', 'radio', ['Yes', 'No']), base);
check('unknown job country does not borrow another answer', vague.action === 'stop');
const forUs = decide(field('Are you legally authorized to work for us?', 'radio', ['Yes', 'No']), { ...base, jobCountry: 'India' });
check('"work for us" is not the United States', forUs.action === 'fill' && forUs.value === 'Yes');

// No applicant values in reasons that reach public logs
const sal = decide(field('What are your salary expectations?', 'select', ['Below 5L', '5L to 8L']), base);
check('salary stop reason does not contain the salary', sal.action === 'stop' && !sal.why.includes('1200000'));
const r = redact('Invalid phone +91 98765 43210 for ravi@example.com, expected ₹12,00,000');
check('redact masks phone, email and amount', !/98765|ravi@|12,00/.test(r));

// Tailoring may not add terms or alter dated lines
const orig = 'Ravi Kumar\nQA Engineer at Acme Corp, Jan 2022 - Present\n- Wrote Selenium tests in Python\n- Built API checks with Postman';
check('reordered rewrite passes', validateNoNewTerms(orig, 'Ravi Kumar\nQA Engineer at Acme Corp, Jan 2022 - Present\n- Built API checks with Postman\n- Wrote Selenium tests in Python').ok);
check('rewrite adding Ansible fails', !validateNoNewTerms(orig, orig + '\n- Automated setup with Ansible').ok);
check('rewrite changing employer fails', !validateNoNewTerms(orig, orig.replace('Acme Corp', 'Globex Corp')).ok);
check('rewrite changing the month fails', !validateNoNewTerms(orig, orig.replace('Jan 2022', 'Mar 2022')).ok);

// Redirects stay on this site
check('backslash path is rejected', safeNext('/\\example.net') === '/dashboard');
check('protocol-relative path is rejected', safeNext('//example.net') === '/dashboard');
check('array next falls back', safeNext(['/a', '/b'], '/onboarding') === '/onboarding');
check('normal path with query is kept', safeNext('/dashboard/jobs?q=QA') === '/dashboard/jobs?q=QA');

// PDF text
check('tabs become spaces before measuring', winAnsi('QA\tEngineer') === 'QA Engineer');
check('non-Latin letters are detected', unsupportedLetters('王小明 Łukasz').length === 4 && unsupportedLetters('José Müller').length === 0);

// Geo
check('"US only (global team)" is not open to India', !jobFitsCountries('Remote - US only (global team)', true, ['India']));
check('"Remote - Worldwide" is open to India', jobFitsCountries('Remote - Worldwide', true, ['India']));
check('free-text country cannot inject regex', countryFilter(['Congo (DRC)'])!.startsWith('location.imatch."(^|[^a-z])(congo)([^a-z]|$)"'));

// Second review round
check('"I don\'t know" is not a No', pickYesNo(['Yes', "I don't know"], false) === null);
const lowerUs = decide(field('Are you authorized to work in the us?', 'radio', ['Yes', 'No']), { ...base, jobCountry: 'India' });
check('"in the us" is still the United States', lowerUs.action === 'stop');
const bundled = decide(field('I agree to the Privacy Policy and Terms and Conditions', 'checkbox'), base);
check('privacy bundled with terms is handed back', bundled.action === 'stop');
check('bullet starting with a new tool fails', !validateNoNewTerms(orig, orig + '\n- Ansible playbooks for setup').ok);
check('rewording verb at bullet start passes', validateNoNewTerms(orig, orig.replace('- Wrote Selenium', '- Developed Selenium')).ok);
const metric = 'QA Engineer at Acme Corp, Jan 2022 - Present\n- Reduced latency by 100 ms';
check('100 ms changed to 10 ms fails', !validateNoNewTerms(metric, metric.replace('100 ms', '10 ms')).ok);
const two = 'Engineer at Acme, Jan 2022 - Dec 2023\nEngineer at Globex, Mar 2024 - Present';
check('dates swapped between employers fails', !validateNoNewTerms(two, 'Engineer at Acme, Mar 2024 - Present\nEngineer at Globex, Jan 2022 - Dec 2023').ok);
check('reordering whole dated lines passes', validateNoNewTerms(two, 'Engineer at Globex, Mar 2024 - Present\nEngineer at Acme, Jan 2022 - Dec 2023').ok);
check('"/a/..//evil" is rejected', safeNext('/a/..//example.net') === '/dashboard');
check('decomposed accent is composed, not dropped', winAnsi('Jose\u0301') === 'José');
check('"Europe only (London office)" is open to Germany', jobFitsCountries('Remote - Europe only (London office)', true, ['Germany']));
check('public log hides employer error text', publicDetail('The form rejected an answer: Ravi Kumar, 12 Main St') === 'details saved in the app');
check('public log keeps own messages', publicDetail('Requires a cover letter') === 'Requires a cover letter');

// Prompt and validator agree
const mlCv = 'Ravi Kumar\nData Analyst at Acme Corp, Jan 2022 - Present\n- Built ML models in Python';
check('JD spelling of a verified skill is allowed', validateNoNewTerms(mlCv, mlCv.replace('ML models', 'Machine Learning models'), ['Machine Learning']).ok);
check('the same spelling without permission fails', !validateNoNewTerms(mlCv, mlCv.replace('ML models', 'Machine Learning models')).ok);
check('standard section headings are allowed', validateNoNewTerms(mlCv, 'PROFESSIONAL EXPERIENCE\n' + mlCv).ok);

// Aggregators and descriptions
check('aggregators are not seeded', !SEED_BOARDS.some((b) => ['jobgether', 'remotewoman', 'tsmg'].includes(b.slug)));
check('real employers are still seeded', SEED_BOARDS.some((b) => b.slug === 'andurilindustries'));
check('description keeps list bullets and entities', toPlainText('<p>We&rsquo;re hiring</p><ul><li>Python</li><li>SQL</li></ul>') === 'We’re hiring\n• Python\n• SQL');

// Experience-aware scoring
const fresher = 'Ravi Kumar\nAI/ML Engineer\nExperience\nAI Intern | Viswam AI | May 2025 - Jul 2025\n- Built LLM pipelines in Python\nSkills\nPython, TypeScript, LLM, CI/CD\nEducation\nB.Tech CSE, 2021 - 2025';
check('degree years are not work experience', (estimateYears(fresher, new Date('2026-12-20')) ?? 9) < 0.5);
check('a full-time role counts in full', estimateYears('Experience\nEngineer | Acme | Jun 2019 - Jun 2023', new Date('2026-12-20')) === 4.1);
const leadJd = 'Requirements\n- At least 3 years shipping production software\n- Strong TypeScript, CI/CD, LLM experience';
const crit = { titles: [], regions: [], remoteOnly: false, minMatchScore: 80, maxJobAgeDays: 0, excludedCompanies: [] };
const lead = scoreJob({ id: 'x', title: 'Lead AI Engineer', descriptionText: leadJd, location: 'Remote', isRemote: true, companyName: 'X', postedAt: null }, fresher, 'AI/ML Engineer', crit);
check('fresher is not a strong match for a 3+ year Lead role', !!lead && lead.score < 60);
const seniorJob = { id: 'y', title: 'Senior Engineer', descriptionText: leadJd, location: 'Remote', isRemote: true, companyName: 'X', postedAt: null };
check('senior titles are hidden when the user wants entry level', !passesFilters(seniorJob, { ...crit, levels: ['entry'] }));

// Skill detection only names skills the resume actually states.
const inv = inventoryResume('Built NLP data pipelines covering ingestion. Model evaluation with mAP and F1. Paper went through peer review. Spring 2024 semester. Containerization basics. Tools: OpenCV, YOLOv11, PyTorch.');
const names = [...inv.keys()];
check('"data pipelines" is not read as ETL', names.includes('data pipelines') && !names.includes('etl'));
check('"model evaluation" is not read as LLM evaluation', names.includes('model evaluation') && !names.includes('llm evaluation'));
check('"peer review" is not read as code review', !names.includes('code review'));
check('"Spring 2024" is not read as Spring Boot', !names.includes('spring boot'));
check('"containerization" is not read as Docker', !names.includes('docker'));
check('OpenCV and YOLO are listed as themselves, not as computer vision', names.includes('opencv') && names.includes('yolo') && !names.includes('computer vision'));
const cvJd = analyzeJd('Requirements:\n- Strong experience in computer vision and deep learning\n- Python', 'Computer Vision Engineer');
const cvCov = computeCoverage(cvJd, inventoryResume('Python developer. Built detection with OpenCV, YOLOv11 and PyTorch.'), { candidateYears: 2 });
check('OpenCV, YOLO and PyTorch meet a computer vision and deep learning requirement', !cvCov.missingMust.some((k) => k.canonical === 'computer vision' || k.canonical === 'deep learning'));

check('years asked for are read from "3 - 5 years of full-cycle recruiting"', extractYearsRequired('3 - 5 years of full-cycle recruiting experience, with at least 3+ years focused') === 3);
check('"founded 12 years ago" is not an experience bar', extractYearsRequired('We were founded 12 years ago. 0-1 years of experience welcome.') === null);

if (failed) { console.error(`${failed} audit check(s) failed`); process.exit(1); }
