import { rolePlan } from '../src/lib/match/roles';

let failed = 0;
const check = (name: string, ok: boolean) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) failed++; };
const hits = (re: string, t: string) => new RegExp(re, 'i').test(t);

const ai = rolePlan(['Ai engineer'])!;
check('AI titles match an AI engineer profile', ['Machine Learning Engineer', 'AI/ML Intern', 'Senior Data Scientist', 'Generative AI Developer', 'NLP Engineer'].every((t) => hits(ai.exact, t)));
check('words that only contain "ai" or "ml" do not', ['Retail Store Manager', 'Email Marketing Executive', 'Maintenance Technician', 'HTML Developer'].every((t) => !hits(ai.exact, t)));
check('similar roles come in only when widened', !hits(ai.exact, 'Python Developer') && hits(ai.wide, 'Python Developer') && hits(ai.wide, 'Data Analyst - Fresher'));
check('unrelated roles stay out even when widened', !hits(ai.wide, 'Talent Acquisition Partner') && !hits(ai.wide, 'Customer Service New Associate'));
const fs = rolePlan(['Full Stack Developer', 'React Developer'])!;
check('full stack profile sees frontend roles', hits(fs.exact, 'Frontend Engineer (React)') && hits(fs.exact, 'MERN Stack Developer'));
const odd = rolePlan(['Blockchain developer'])!;
check('a title no family knows still matches itself', hits(odd.exact, 'Senior Blockchain Engineer'));
check('no titles means no role filter', rolePlan([]) === null);

const gig = new RegExp(ai.exclude!, 'i');
check('AI-training gig titles are left out of an AI engineer profile', gig.test('Transcription - French Language - AI Training') && gig.test('Search Quality Rater') && !gig.test('Machine Learning Engineer'));
check('someone looking for annotation work still sees it', rolePlan(['Data Annotator'])!.exclude === null);

if (failed) { console.error(`${failed} role check(s) failed`); process.exit(1); }
