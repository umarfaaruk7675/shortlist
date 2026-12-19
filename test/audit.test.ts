/**
 * Regression tests for the December 2026 audit fixes: the rules that decide
 * what the apply worker may answer, log, or send.
 */
import { decide, pickYesNo, type Applicant, type FieldInfo } from '../worker/answers';
import { redact } from '../worker/redact';
import { validateNoNewTerms } from '../src/lib/tailor';
import { safeNext } from '../src/lib/safe-next';
import { unsupportedLetters, winAnsi } from '../src/lib/resume/pdf';
import { countryFilter, jobFitsCountries } from '../src/lib/geo';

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

if (failed) { console.error(`${failed} audit check(s) failed`); process.exit(1); }
