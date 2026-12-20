import { adzuna, amazon, parseWorkdaySlug, smartrecruiters, workable, workday } from '../src/lib/ats/connectors';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

(async () => {
  // SmartRecruiters: list, then one detail call per posting, India first.
  const calls: string[] = [];
  globalThis.fetch = (async (url: string) => {
    calls.push(url);
    if (url.includes('/postings?')) {
      return json({ totalFound: 3, content: [
        { id: 'us1', name: 'Engineer, US', releasedDate: '2026-12-01T00:00:00Z', company: { name: 'PhonePe' }, location: { city: 'Austin', country: 'us' } },
        { id: 'in1', name: 'Software Engineer', releasedDate: '2026-12-10T00:00:00Z', company: { name: 'PhonePe' }, location: { city: 'Bengaluru', region: 'Karnataka', country: 'in' }, department: { label: 'Engineering' } },
        { id: 'rm1', name: 'Remote Analyst', company: { name: 'PhonePe' }, location: { country: 'de', remote: true } },
      ] });
    }
    const id = url.split('/').pop();
    return json({ id, name: 'x', postingUrl: `https://jobs.smartrecruiters.com/PHONEPELIMITED/${id}`, jobAd: { sections: { jobDescription: { title: 'Job Description', text: '<p>Build payments with Java. 0-1 years.</p>' }, qualifications: { title: 'Qualifications', text: '<ul><li>Java</li></ul>' } } } });
  }) as typeof fetch;
  const sr = await smartrecruiters.listJobs('PHONEPELIMITED');
  check('SmartRecruiters reads every posting', sr.length === 3);
  check('SmartRecruiters puts India roles first', sr[0]?.atsJobId === 'in1' && sr[1]?.atsJobId === 'rm1');
  check('SmartRecruiters India role has an India location', sr[0]?.location === 'Bengaluru, Karnataka, India' && sr[0]?.country === 'India');
  check('SmartRecruiters description comes from the posting detail', (sr[0]?.descriptionText ?? '').includes('Build payments with Java'));
  check('SmartRecruiters links to the public posting', sr[0]?.applyUrl === 'https://jobs.smartrecruiters.com/PHONEPELIMITED/in1');
  check('SmartRecruiters remote role is marked remote', sr[1]?.isRemote === true);

  globalThis.fetch = (async () => json({ message: 'nope' })) as unknown as typeof fetch;
  let threw = false;
  try { await smartrecruiters.listJobs('X'); } catch { threw = true; }
  check('a malformed SmartRecruiters reply fails instead of closing every job', threw);

  // Workable: one call with descriptions.
  globalThis.fetch = (async () => json({ name: 'Proximity Works', jobs: [
    { title: 'Senior Backend Engineer', shortcode: 'AB12', telecommuting: false, department: 'Engineering', url: 'https://apply.workable.com/j/AB12', published_on: '2026-12-15',
      locations: [{ city: 'Bengaluru', region: 'Karnataka', country: 'India' }], description: '<p>Go and Postgres. 4+ years.</p>', employment_type: 'Full-time' },
    { title: 'People Ops', shortcode: 'CD34', telecommuting: true, country: 'India', description: '<p>Remote role</p>' },
  ] })) as unknown as typeof fetch;
  const wk = await workable.listJobs('prox-works');
  check('Workable reads every role', wk.length === 2);
  check('Workable uses the company name', wk[0]?.companyName === 'Proximity Works');
  check('Workable location and country', wk[0]?.location === 'Bengaluru, Karnataka, India' && wk[0]?.country === 'India');
  check('Workable description and link', (wk[0]?.descriptionText ?? '').includes('Go and Postgres') && wk[0]?.applyUrl === 'https://apply.workable.com/j/AB12');
  check('Workable remote role is remote', wk[1]?.isRemote === true);

  // Workday: find India through the site's own country facet, then read details.
  const bodies: Array<Record<string, unknown>> = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const b = JSON.parse(String(init.body)); bodies.push(b);
      if (!Object.keys(b.appliedFacets).length) {
        return json({ total: 900, jobPostings: [{ title: 'x', externalPath: '/job/x' }], facets: [
          { facetParameter: 'jobFamilyGroup', values: [{ descriptor: 'Operations', id: 'ops' }] },
          { facetParameter: 'locationCountry', values: [{ descriptor: 'United States of America', id: 'us' }, { descriptor: 'India', id: 'c4f7' }] },
        ] });
      }
      return json({ total: 2, jobPostings: [
        { title: 'Customer Service New Associate', externalPath: '/job/Hyderabad/Customer-Service-New-Associate_AIOC-1', locationsText: 'Hyderabad', postedOn: 'Posted 2 Days Ago', bulletFields: ['AIOC-1'] },
        { title: 'Learning Operations New Associate', externalPath: '/job/Bengaluru/Learning-Ops_AIOC-2', locationsText: 'Bengaluru', postedOn: 'Posted Today', bulletFields: ['AIOC-2'] },
      ] });
    }
    if (url.includes('AIOC-1')) return json({ jobPostingInfo: { title: 'Customer Service New Associate', jobDescription: '<p>Any Graduation. Years of Experience: 0 to 1 years</p>', location: 'Hyderabad', startDate: '2026-12-18', timeType: 'Full time', jobReqId: 'AIOC-S1', externalUrl: 'https://accenture.wd103.myworkdayjobs.com/AccentureCareers/job/Hyderabad/Customer-Service-New-Associate_AIOC-1', country: { descriptor: 'India' } } });
    return new Response('down', { status: 503 });
  }) as typeof fetch;
  check('Workday slug is read', parseWorkdaySlug('accenture|wd103|AccentureCareers')?.host === 'https://accenture.wd103.myworkdayjobs.com');
  const wd = await workday.listJobs('accenture|wd103|AccentureCareers');
  check('Workday asks for India through the country facet', JSON.stringify(bodies[1]?.appliedFacets) === '{"locationCountry":["c4f7"]}');
  check('Workday reads every India posting', wd.length === 2);
  check('Workday detail gives description, India location, date and link', (wd[0]?.descriptionText ?? '').includes('0 to 1 years') && wd[0]?.location === 'Hyderabad, India' && wd[0]?.postedAt?.startsWith('2026-12-18') === true && wd[0]?.applyUrl.includes('/job/Hyderabad/') === true);
  check('Workday keeps a posting whose detail failed', wd[1]?.title === 'Learning Operations New Associate' && wd[1]?.atsJobId === 'AIOC-2');

  // Amazon: newest roles in India with descriptions.
  let amzUrl = '';
  globalThis.fetch = (async (url: string) => { amzUrl = url; return json({ hits: 1, jobs: [
    { id_icims: '2876543', title: 'Virtual Customer Service Associate', company_name: 'Amazon Development Centre India', job_path: '/en/jobs/2876543/virtual-cs', normalized_location: 'Hyderabad, Telangana, IND', posted_date: 'December 18, 2026', description: 'Help customers.', basic_qualifications: '- Graduate<br/>- 0 years' },
  ] }); }) as unknown as typeof fetch;
  const amz = await amazon.listJobs('IND');
  check('Amazon asks for India, newest first', amzUrl.includes('country[]=IND') && amzUrl.includes('sort=recent'));
  check('Amazon role has India location, link and qualifications', amz[0]?.location === 'Hyderabad, Telangana, India' && amz[0]?.applyUrl === 'https://www.amazon.jobs/en/jobs/2876543/virtual-cs' && (amz[0]?.descriptionText ?? '').includes('Basic qualifications'));

  // Adzuna: refuses to run without keys (retryable, so nothing closes), then reads India results.
  delete process.env.ADZUNA_APP_ID; delete process.env.ADZUNA_APP_KEY;
  let adzErr = '';
  try { await adzuna.listJobs('it-jobs'); } catch (e) { adzErr = (e as Error).message; }
  check('Adzuna without keys fails instead of closing jobs', /keys are not set/.test(adzErr));
  process.env.ADZUNA_APP_ID = 'id'; process.env.ADZUNA_APP_KEY = 'key';
  let adzUrl = '';
  globalThis.fetch = (async (url: string) => { adzUrl = url; return json({ count: 2, results: [
    { id: 4412, title: '<strong>Junior</strong> Python Developer', description: 'Python and SQL. 0-1 years.', created: '2026-12-19T08:00:00Z', redirect_url: 'https://www.adzuna.in/land/ad/4412', company: { display_name: 'Acme Analytics Pvt Ltd' }, location: { display_name: 'Hyderabad, Telangana' }, salary_min: 300000, salary_max: 500000, salary_is_predicted: '0', contract_time: 'full_time' },
    { id: 4413, title: 'Support Associate', description: 'Customer support.', redirect_url: 'https://www.adzuna.in/land/ad/4413', company: { display_name: 'Beta Corp' }, location: { display_name: 'India' }, salary_min: 250000, salary_is_predicted: '1' },
  ] }); }) as unknown as typeof fetch;
  const adz = await adzuna.listJobs('it-jobs');
  check('Adzuna asks for India, the category, newest first', adzUrl.includes('/jobs/in/search/1') && adzUrl.includes('category=it-jobs') && adzUrl.includes('sort_by=date'));
  check('Adzuna keeps the real employer and an India location', adz[0]?.companyName === 'Acme Analytics Pvt Ltd' && adz[0]?.location === 'Hyderabad, Telangana, India' && adz[0]?.title === 'Junior Python Developer');
  check('Adzuna shows real salaries and hides predicted ones', adz[0]?.salaryMin === 300000 && adz[0]?.salaryCurrency === 'INR' && adz[1]?.salaryMin === null);

  if (failed) { console.error(`${failed} connector check(s) failed`); process.exit(1); }
})();
