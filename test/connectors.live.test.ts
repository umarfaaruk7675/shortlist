import { greenhouse, lever, ashby, listJobsSafe } from '../src/lib/ats/connectors';
import { analyzeJd, inventoryResume, computeCoverage } from '../src/lib/match/keywords';

const ok = (c: boolean, m: string) => { console.log(c ? `PASS  ${m}` : `FAIL  ${m}`); if (!c) process.exitCode = 1; };

async function main() {
  // --- Greenhouse ---
  const gh = await greenhouse.listJobs('stripe');
  console.log(`greenhouse/stripe -> ${gh.length} jobs`);
  const g0 = gh[0];
  console.log('  sample:', g0?.title, '|', g0?.location, '| remote:', g0?.isRemote, '| hash:', g0?.contentHash?.slice(0, 10));
  ok(gh.length > 0, 'greenhouse returns jobs');
  ok(!!g0?.applyUrl?.startsWith('http'), 'greenhouse apply URL present');
  ok(!!g0?.descriptionText && g0.descriptionText.length > 200, 'greenhouse description extracted to text');
  ok(!!g0?.contentHash && g0.contentHash.length === 32, 'greenhouse content hash stable length');
  ok(!g0?.descriptionText?.includes('&lt;'), 'greenhouse entities decoded');

  // --- Lever ---
  const lv = await lever.listJobs('palantir');
  console.log(`lever/palantir -> ${lv.length} jobs`);
  const l0 = lv[0];
  console.log('  sample:', l0?.title, '|', l0?.location, '| type:', l0?.employmentType);
  ok(lv.length > 0, 'lever returns jobs');
  ok(!!l0?.descriptionText && l0.descriptionText.length > 200, 'lever description includes lists');

  // --- Ashby ---
  const as = await ashby.listJobs('linear');
  console.log(`ashby/linear -> ${as.length} jobs`);
  const a0 = as[0];
  console.log('  sample:', a0?.title, '|', a0?.location, '| salary:', a0?.salaryMin, a0?.salaryCurrency);
  ok(as.length > 0, 'ashby returns jobs');

  // --- form schema from a real posting ---
  const detail = await greenhouse.getJob!('stripe', String(gh[0]!.atsJobId));
  console.log(`form fields on "${detail.title}": ${detail.fields.length} (known: ${detail.fieldsKnown})`);
  console.log('  ', detail.fields.slice(0, 6).map((f) => `${f.name}:${f.type}${f.required ? '*' : ''}`).join(', '));
  ok(detail.fieldsKnown, 'real application form schema retrieved');
  ok(detail.fields.some((f) => f.type === 'file'), 'resume upload field detected');

  // --- end to end: score a real posting against a real resume ---
  const RESUME = `QA Automation Engineer
- Built an automation framework in Java using Selenium WebDriver and a page object model
- Automated REST API tests with Postman; validated payloads against MySQL
- Ran suites on every merge through Jenkins CI/CD pipelines
Skills: Java, Python, Selenium, TestNG, Postman, SQL, MySQL, Jenkins, Git, Jira, Agile`;

  const eng = gh.find((j) => /engineer/i.test(j.title)) ?? gh[0]!;
  const jd = analyzeJd(eng.descriptionText ?? '', eng.title);
  const cov = computeCoverage(jd, inventoryResume(RESUME), { resumeTitleText: 'QA Automation Engineer', candidateYears: 3 });
  console.log(`\nscored "${eng.title}" -> ${cov.score}`);
  console.log('  must-have:', jd.mustHave.slice(0, 8).map((k) => k.canonical).join(', ') || '(none)');
  console.log('  covered:', cov.covered.map((k) => k.canonical).join(', ') || '(none)');
  console.log('  gaps:', cov.missingMust.map((k) => k.surface).join(', ') || '(none)');
  ok(cov.score >= 0 && cov.score <= 100, 'score is in range on a real posting');

  // --- failure handling ---
  const bad = await listJobsSafe('greenhouse', 'definitely-not-a-real-board-xyz-123');
  console.log('\nbad board ->', JSON.stringify(bad));
  ok(bad.jobs.length === 0 && bad.error !== null, 'missing board fails soft');
  ok(bad.retryable === false, 'a 404 is not marked retryable');
}

main().catch((e) => { console.error('SUITE ERROR', e); process.exit(1); });
