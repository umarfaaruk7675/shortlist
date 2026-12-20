import { composeDescription, postProblem, postSchema, sameDomain } from '../src/lib/direct-post';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };

const base = postSchema.parse({
  companyName: 'Kelp', companyWebsite: 'https://www.kelpglobal.com', title: 'Data Analyst - Fresher', location: 'Mumbai, India',
  workMode: 'onsite', minYears: 0, description: 'Work hands-on with data, research and AI tools. Contribute directly to client projects and grow fast.',
  applyEmail: 'careers@kelpglobal.com', hrName: 'Rishabh S', hrEmail: 'rishabh.s@kelpglobal.com',
});
check('a work email at the company website is accepted', postProblem(base) === null);
check('a Gmail address is refused', /work email/.test(postProblem({ ...base, hrEmail: 'kelp.hr@gmail.com' }) ?? ''));
check('an email at another company is refused', /must be at kelpglobal.com/.test(postProblem({ ...base, hrEmail: 'x@other.com' }) ?? ''));
check('a subdomain email counts as the same company', sameDomain('in.kelpglobal.com', 'kelpglobal.com'));
check('a look-alike domain does not', !sameDomain('kelpglobal.com.evil.io', 'kelpglobal.com') || false);
check('an apply email elsewhere is refused', /apply email/.test(postProblem({ ...base, applyEmail: 'jobs@gmail.com' }) ?? ''));
check('a job charging a fee is refused', /fee/.test(postProblem({ ...base, description: `${base.description} A refundable registration fee of Rs 2000 applies.` }) ?? ''));
check('the description states experience and how to apply', /Freshers welcome/.test(composeDescription(base)) && /careers@kelpglobal.com/.test(composeDescription(base)));

if (failed) { console.error(`${failed} direct post check(s) failed`); process.exit(1); }
