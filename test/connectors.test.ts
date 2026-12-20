import { smartrecruiters, workable } from '../src/lib/ats/connectors';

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

  if (failed) { console.error(`${failed} connector check(s) failed`); process.exit(1); }
})();
