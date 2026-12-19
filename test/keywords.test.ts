import { analyzeJd, inventoryResume, computeCoverage, estimateYears, toPlainText } from '../src/lib/match/keywords';

const JD = `
Senior QA Automation Engineer

About us
We are a fast growing fintech. Our values are curiosity and ownership.

What you'll be doing
- Build and maintain automated test suites for our web platform
- Partner with developers to shed light on defects early
- Own the regression suite and keep CI green

Requirements
- 4+ years of experience in test automation
- Strong hands-on Selenium WebDriver and Java
- Experience designing a Page Object Model framework
- Solid API testing experience using REST Assured or Postman
- Comfortable with CI/CD pipelines, ideally Jenkins
- Experience with SQL for backend validation
- Must be legally authorized to work in the United States; we do not provide sponsorship

Nice to have
- Exposure to Playwright or Cypress
- Performance testing with JMeter
- Kubernetes and Docker familiarity

Benefits
- Competitive salary, equity, unlimited PTO, learning budget with Python courses
`;

const RESUME = `
Mahmmed Umar Faaruk
QA Automation Engineer

Experience
HextGen AI MedTech — QA Intern, Jan 2024 - Dec 2026
- Wrote and executed manual test cases and maintained the regression suite in Jira
- Built an automation framework in Java using Selenium WebDriver with a page object model
- Automated REST API tests with Postman and validated payloads against MySQL
- Ran the suite on every merge through Jenkins CI/CD pipelines

Skills
Java, Python, Selenium, TestNG, Postman, SQL, MySQL, Jenkins, Git, Jira, Agile
`;

function main() {
  const jd = analyzeJd(JD, 'Senior QA Automation Engineer');
  const inv = inventoryResume(RESUME);
  const years = estimateYears(RESUME);
  const cov = computeCoverage(jd, inv, {
    resumeTitleText: 'QA Automation Engineer',
    candidateYears: years,
  });

  console.log('--- MUST HAVE (from Requirements block) ---');
  console.log(jd.mustHave.map((k) => `${k.canonical}[w${k.weight}]`).join(', '));
  console.log('\n--- NICE TO HAVE ---');
  console.log(jd.niceToHave.map((k) => k.canonical).join(', '));
  console.log('\n--- YEARS REQUIRED ---', jd.yearsRequired);
  console.log('--- DISQUALIFIERS ---', jd.disqualifiers);
  console.log('\n--- COVERED ---');
  console.log(cov.covered.map((k) => k.canonical).join(', '));
  console.log('\n--- MISSING MUST (these become user-visible gaps) ---');
  console.log(cov.missingMust.map((k) => k.canonical).join(', ') || '(none)');
  console.log('--- MISSING NICE ---');
  console.log(cov.missingNice.map((k) => k.canonical).join(', ') || '(none)');
  console.log('\n--- SCORE ---', cov.score);
  console.log('breakdown', JSON.stringify(cov.breakdown, null, 2));

  // assertions
  const must = new Set(jd.mustHave.map((k) => k.canonical));
  const assert = (cond: boolean, msg: string) => { console.log(cond ? `PASS  ${msg}` : `FAIL  ${msg}`); if (!cond) process.exitCode = 1; };

  console.log('\n--- ASSERTIONS ---');
  assert(must.has('selenium'), 'Selenium picked up as must-have');
  assert(must.has('java'), 'Java picked up as must-have');
  assert(must.has('page object model'), 'Page Object Model picked up as must-have');
  assert(must.has('ci/cd'), 'CI/CD picked up as must-have');
  assert(!must.has('playwright'), 'Playwright stays nice-to-have, not must');
  assert(!must.has('python'), 'Python from the Benefits block is NOT a requirement');
  assert(jd.yearsRequired === 4, 'years required = 4');
  assert(jd.disqualifiers.some((d) => /sponsorship/i.test(d)), 'sponsorship disqualifier caught');
  assert(cov.missingMust.length === 0 || !cov.missingMust.some((k) => k.canonical === 'selenium'), 'Selenium counted as covered');
  assert(cov.missingNice.some((k) => k.canonical === 'playwright'), 'Playwright reported as a genuine gap');
  assert(toPlainText('<p>a</p><li>b</li>').includes('a'), 'html stripper works');
}

main();
