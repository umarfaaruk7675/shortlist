import { inventoryResume } from '../src/lib/match/keywords';
import { validateNoFabrication, validateFactsPreserved, ATS_FORMAT_RULES } from '../src/lib/tailor';

const RESUME = `
QA Automation Engineer
HextGen AI MedTech — QA Intern, Jan 2024 - Dec 2026
- Built an automation framework in Java using Selenium WebDriver
- Automated REST API tests with Postman, validated against MySQL
Skills: Java, Selenium, TestNG, Postman, SQL, MySQL, Jenkins, Git, Jira, Agile
`;

const HONEST_REWRITE = `
QA Automation Engineer
Experience
QA Intern | HextGen AI MedTech | Jan 2024 - Dec 2026
- Designed a Selenium WebDriver automation framework in Java
- Built API testing coverage with Postman and validated payloads in SQL
Skills
Java, Selenium, TestNG, Postman, SQL, MySQL, Jenkins, Git, Jira, Agile
`;

const FABRICATED_REWRITE = `
QA Automation Engineer
Experience
QA Intern | HextGen AI MedTech | Jan 2024 - Dec 2026
- Built Selenium and Playwright suites, deployed via Kubernetes and Docker
Skills
Java, Selenium, Playwright, Kubernetes, Docker, Postman
`;

const DATE_MANGLED = `
QA Intern | HextGen AI MedTech | Jan 2025 - Present
- Built an automation framework in Java using Selenium WebDriver and Postman
`;

const inv = inventoryResume(RESUME);
const assert = (c: boolean, m: string) => { console.log(c ? `PASS  ${m}` : `FAIL  ${m}`); if (!c) process.exitCode = 1; };

// Note: an earlier draft of this fixture said "using a page object model".
// The source resume never mentions it, and the validator correctly rejected it
// — a reminder that plausible-sounding additions are still fabrications.
const honest = validateNoFabrication(inv, HONEST_REWRITE);
const fabricated = validateNoFabrication(inv, FABRICATED_REWRITE);
const dates = validateFactsPreserved(RESUME, DATE_MANGLED);

console.log('honest rewrite invented:', honest.invented);
console.log('fabricated rewrite invented:', fabricated.invented);
console.log('date check missing years:', dates.missing);
console.log('');

assert(honest.ok, 'honest reword passes the fabrication check');
assert(!fabricated.ok, 'fabricated rewrite is caught');
assert(fabricated.invented.includes('playwright'), 'Playwright flagged as invented');
assert(fabricated.invented.includes('kubernetes'), 'Kubernetes flagged as invented');
assert(!dates.ok, 'silently changed employment dates are caught');
assert(dates.missing.includes('2024'), 'the dropped start year is named');
assert(/No tables, text boxes/.test(ATS_FORMAT_RULES), 'ATS rules forbid tables');
assert(/Summary \/ Skills \/ Experience/.test(ATS_FORMAT_RULES), 'ATS rules pin the section headings');
