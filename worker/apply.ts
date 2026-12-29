/**
 * Shortliz apply worker.
 *
 * Drains the applications queue: for each queued application it builds the
 * applicant's answers, renders their resume (tailored when allowed and when
 * the no-invention check passes), fills the employer's form in a real browser
 * and records the outcome.
 *
 * Runs outside Vercel because it needs a browser. The included GitHub Actions
 * workflow (.github/workflows/apply-worker.yml) runs it every two hours; it
 * also runs on any machine with `npm run worker`.
 *
 * Safety switch: nothing is submitted unless APPLY_LIVE=1. Without it the
 * worker runs a dry run: it reads queued applications without claiming them,
 * fills each form and saves a screenshot and a report. It never changes an
 * application's status; it only stores the preview picture and a note.
 *
 * Screenshots and report.json hold personal data. The picture also goes to the
 * private 'previews' bucket, readable only by its owner; the GitHub workflow
 * uploads nothing as an artifact.
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, optional
 * APPLY_LIVE=1, SEND_ONE (an application id: submit that one only), SMTP_USER + SMTP_PASS (summary emails), APP_URL, WORKER_ID, WORKER_BATCH_SIZE, an LLM key for tailoring, and
 * CHROME_PATH to use an installed Chrome instead of Playwright's.
 */

import type { PendingQuestion } from '../src/lib/form-answers';
import { textToResumeData } from '../src/lib/resume/from-text';
import { educationFor, readDetails } from '../src/lib/form-details';
import { educationFacts } from '../src/lib/education';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import { applyAddress, applyOnPage, type Outcome } from './form';
import { splitName, type Applicant } from './answers';
import { resumePdf } from './resume-pdf';
import { mailer, sendDigest, type Digest } from './notify';
import { analyzeJd, computeCoverage, estimateYears, inventoryResume } from '../src/lib/match/keywords';
import { buildTailorPrompt, surfaceableKeywords, validateFactsPreserved, validateNoFabrication, validateNoNewTerms } from '../src/lib/tailor';
import { completeOrNull } from '../src/lib/llm';
import { countriesIn } from '../src/lib/geo';
import { resolveWork } from '../src/lib/work-auth';
import { renderResumePdf, unsupportedLetters } from '../src/lib/resume/pdf';
import { resumeDataSchema } from '../src/lib/resume/schema';

import { publicDetail, redact } from './redact';
import { FILLING_NOTE } from '../src/lib/flow';

const JOB_CLOSED = 'The job has closed.';
/** One application to really submit, whatever APPLY_LIVE says. Every other one is left alone. */
const SEND_ONE = (process.env.SEND_ONE ?? '').trim();
if (SEND_ONE && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(SEND_ONE)) throw new Error('SEND_ONE must be one application id');
const LIVE = process.env.APPLY_LIVE === '1' || !!SEND_ONE;
const WORKER_ID = process.env.WORKER_ID || `worker-${process.pid}`;
const BATCH = Math.max(1, Math.min(20, Number(process.env.WORKER_BATCH_SIZE) || 5));
const OUT = path.resolve(process.env.WORKER_OUT || 'worker-output');

interface AppRow {
  id: string;
  user_id: string;
  job_id: string;
  match_id: string | null;
  attempts: number;
}

function db(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Claim exactly one named application, with the same checks the queue uses. */
async function claimOne(supabase: SupabaseClient, id: string): Promise<AppRow[]> {
  const { data: app, error } = await supabase.from('applications').select('id, user_id, job_id, match_id, attempts, status').eq('id', id).maybeSingle();
  if (error || !app) throw new Error('that application was not found');
  if (app.status !== 'queued') { console.log(`not sent: the application is ${app.status}, not queued`); return []; }
  const [{ data: allowed, error: aErr }, { data: today, error: tErr }, { data: prefs }] = await Promise.all([
    supabase.rpc('application_allowed', { p_app_id: id }),
    supabase.rpc('applications_today', { p_user_id: app.user_id }),
    supabase.from('user_preferences').select('daily_cap').eq('user_id', app.user_id).maybeSingle(),
  ]);
  if (aErr || tErr || allowed !== true) { console.log('not sent: auto apply is off, the job closed, or the user passed on it'); return []; }
  if (Number(today ?? 0) >= (prefs?.daily_cap ?? 0)) { console.log('not sent: the daily cap is used up'); return []; }
  // Only a row that is still queued, so two runs cannot both take it.
  const { data, error: cErr } = await supabase.from('applications')
    .update({ status: 'running', claimed_at: new Date().toISOString(), claimed_by: WORKER_ID, attempts: app.attempts + 1 })
    .eq('id', id).eq('status', 'queued')
    .select('id, user_id, job_id, match_id, attempts');
  if (cErr) throw new Error(`claim failed: ${cErr.message}`);
  return (data ?? []) as AppRow[];
}

async function nextBatch(supabase: SupabaseClient): Promise<AppRow[]> {
  if (SEND_ONE) return claimOne(supabase, SEND_ONE);
  if (LIVE) {
    await supabase.rpc('requeue_stale_claims');
    const { data, error } = await supabase.rpc('claim_applications', { p_worker_id: WORKER_ID, p_batch_size: BATCH });
    if (error) throw new Error(`claim failed: ${error.message}`);
    return (data ?? []) as AppRow[];
  }
  // Dry run: look, do not touch.
  const { data, error } = await supabase
    .from('applications')
    .select('id, user_id, job_id, match_id, attempts')
    .eq('status', 'queued')
    .order('queued_at')
    .limit(BATCH);
  if (error) throw new Error(`queue read failed: ${error.message}`);
  return (data ?? []) as AppRow[];
}

interface WorkAuth {
  countries?: { country: string; authorized: boolean | null; needsSponsorship: boolean | null; basis?: string }[];
  answers?: Record<string, string>;
  citizenship?: string[];
  details?: unknown;
}

async function load(supabase: SupabaseClient, app: AppRow) {
  const [{ data: job, error: jobErr }, { data: profile, error: profErr }, { data: resume, error: resErr }, { data: prefs }, { data: auth }] = await Promise.all([
    supabase.from('jobs').select('title, apply_url, location, country, description_text, closed_at, provider, ats_job_id, companies(name, board_slug)').eq('id', app.job_id).maybeSingle(),
    supabase.from('profiles').select('*').eq('id', app.user_id).maybeSingle(),
    supabase.from('resumes').select('id, parsed_text, label, parsed').eq('user_id', app.user_id).eq('is_default', true).maybeSingle(),
    supabase.from('user_preferences').select('tailor, auto_apply, excluded_companies').eq('user_id', app.user_id).maybeSingle(),
    supabase.auth.admin.getUserById(app.user_id),
  ]);
  const { data: match } = app.match_id
    ? await supabase.from('matches').select('score').eq('id', app.match_id).maybeSingle()
    : { data: null };
  // The user's replies to form questions. Read on their own so that a database
  // without migration 0020 still runs, only without them.
  const [{ data: extra }, { data: savedRows }] = await Promise.all([
    supabase.from('applications').select('user_answers').eq('id', app.id).maybeSingle(),
    supabase.from('saved_answers').select('question_key, answer').eq('user_id', app.user_id).limit(1000),
  ]);
  const given = (extra?.user_answers ?? {}) as Record<string, string>;
  const saved = Object.fromEntries((savedRows ?? []).map((r) => [r.question_key as string, r.answer as string]));
  // A failed read is an outage, not a closed job or a missing resume.
  const readError = jobErr ?? profErr ?? resErr ?? null;
  return { readError, given, saved, job, profile, resume, prefs, score: (match?.score as number | undefined) ?? null, email: auth?.user?.email ?? profile?.email ?? '' };
}

/** Whether the employer's public Ashby listing still has this job. */
async function ashbyLists(slug: string | undefined, id: string | null | undefined): Promise<boolean> {
  if (!slug || !id || !/^[\w .-]+$/.test(slug)) return false;
  try {
    const res = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return false;
    const { jobs } = await res.json() as { jobs?: { id: string; isListed?: boolean }[] };
    return !!jobs?.some((j) => j.id === id && j.isListed !== false);
  } catch { return false; }
}

/** Reword the resume for this job, or return the original if anything is off. */
async function tailored(original: string, jobTitle: string, company: string, description: string | null, mode: string) {
  if (mode !== 'reword' || !description) return { text: original, note: 'sent as written' };
  const jd = analyzeJd(description, jobTitle);
  const inventory = inventoryResume(original);
  const coverage = computeCoverage(jd, inventory, { resumeTitleText: '', candidateYears: estimateYears(original), jobTitle });
  const res = await completeOrNull(buildTailorPrompt({ resumeText: original, inventory, jd, coverage, jobTitle, companyName: company, mode: 'reword' }), { maxTokens: 3000 });
  if (!res?.text || res.text.length < 200) return { text: original, note: 'sent as written (no model available)' };
  const fab = validateNoFabrication(inventory, res.text);
  const facts = validateFactsPreserved(original, res.text);
  const spellings = surfaceableKeywords(jd, inventory).map((k) => k.surfacedAs);
  const terms = validateNoNewTerms(original, res.text, spellings);
  if (!fab.ok || !facts.ok || !terms.ok) {
    // Categories and counts only: the details are resume content and logs are public.
    const kinds = (prefix: string) => terms.problems.filter((p) => p.startsWith(prefix)).length;
    return {
      text: original,
      note: `rewrite discarded (new skills ${fab.invented.length}, lost facts ${facts.missing.length}, new terms ${kinds('added')}, changed dates ${kinds('changed')}, altered dated lines ${kinds('altered')}); original sent`,
    };
  }
  return { text: res.text, note: `reworded by ${res.provider}` };
}

/**
 * A dry run never changes status, but the user should still see what would
 * happen. The preview goes in last_error with a "Dry run:" prefix on rows
 * that are still queued; a live run overwrites it.
 */
/** What the user can answer to move this application on. Only set before anything was sent. */
function questionsOf(outcome: Outcome): PendingQuestion[] {
  return (outcome.status === 'needs_human' || outcome.status === 'dry_run') ? outcome.questions ?? [] : [];
}

async function recordPreview(supabase: SupabaseClient, app: AppRow, outcome: Outcome) {
  const note =
    outcome.status === 'dry_run'
      ? (outcome.stops.length ? `Would stop: ${outcome.stops[0]}` : 'Ready: the form can be filled and submitted.')
      : outcome.status === 'needs_human' ? outcome.reason
      : outcome.status === 'failed' ? outcome.error
      : outcome.status === 'cancelled' ? outcome.reason
      : '';
  if (!note) return;
  // Waiting on the user is the same in a test run: it belongs under Needs you,
  // not in the queue, where nothing would ever move it.
  const waiting = outcome.status === 'needs_human' ? outcome.reason
    : outcome.status === 'dry_run' && outcome.stops.length ? [...new Set(outcome.stops)].slice(0, 12).join('\n').slice(0, 1500)
    : null;
  if (waiting) {
    const answers = Object.fromEntries(outcome.answers.filter((a) => a.action !== 'skip').map((a) => [a.label, a.value ?? a.action]));
    const save = (more: Record<string, unknown>) => supabase.from('applications')
      .update({ status: 'needs_human', needs_human_reason: waiting, answers, last_error: null, ...more }).eq('id', app.id).eq('status', 'queued');
    let { error } = await save({ pending_questions: questionsOf(outcome) });
    if (error && /pending_questions/.test(error.message)) ({ error } = await save({}));
    if (error) console.error(`could not save result ${app.id.slice(0, 8)}:`, redact(error.message));
    return;
  }
  // A posting that is gone will not come back: say so in a test run too.
  if (outcome.status === 'failed' && !outcome.retry) {
    const { error } = await supabase.from('applications')
      .update({ status: 'failed', last_error: outcome.error.slice(0, 500) }).eq('id', app.id).eq('status', 'queued');
    if (error) console.error(`could not save result ${app.id.slice(0, 8)}:`, redact(error.message));
    return;
  }
  const { error } = await supabase.from('applications')
    .update({
      last_error: `Dry run: ${note}`.slice(0, 500),
      ...(outcome.answers.length ? { answers: Object.fromEntries(outcome.answers.filter((a) => a.action !== 'skip').map((a) => [a.label, a.value ?? a.action])) } : {}),
    })
    .eq('id', app.id).eq('status', 'queued');
  if (error) console.error(`could not save preview ${app.id.slice(0, 8)}:`, redact(error.message));
}

/**
 * The filled-in form, as a picture the user can open from the Tracker: proof
 * of exactly what was (or in a dry run, would be) sent. Private storage, one
 * folder per user. Best effort: before migration 0018 it is simply skipped.
 */
async function savePreview(supabase: SupabaseClient, app: AppRow, file: string) {
  let bytes: Buffer;
  try { bytes = await readFile(file); } catch { return; }
  const key = `${app.user_id}/${app.id}.jpg`;
  const { error: upErr } = await supabase.storage.from('previews').upload(key, bytes, { contentType: 'image/jpeg', upsert: true });
  if (upErr) { console.error(`preview upload skipped ${app.id.slice(0, 8)}:`, redact(upErr.message)); return; }
  const { error } = await supabase.from('applications').update({ preview_path: key }).eq('id', app.id);
  if (error) console.error(`preview link skipped ${app.id.slice(0, 8)}:`, redact(error.message));
}

async function record(supabase: SupabaseClient, app: AppRow, outcome: Outcome) {
  if (!LIVE) return recordPreview(supabase, app, outcome);
  const answers = Object.fromEntries(outcome.answers.filter((a) => a.action !== 'skip').map((a) => [a.label, a.value ?? a.action]));
  const now = new Date().toISOString();
  const patch =
    outcome.status === 'submitted'
      ? { status: 'submitted', submitted_at: now, confirmation_ref: outcome.ref.slice(0, 500), answers, last_error: null, needs_human_reason: null }
      : outcome.status === 'needs_human'
        ? { status: 'needs_human', needs_human_reason: outcome.reason, answers, last_error: null }
        : outcome.status === 'cancelled'
          ? { status: 'abandoned', last_error: outcome.reason.slice(0, 500), answers }
          : outcome.status === 'failed'
            ? { status: outcome.retry && app.attempts < 3 ? 'queued' : 'failed', last_error: outcome.error.slice(0, 500), answers }
            : null;
  if (!patch) return;
  // Fenced to this worker's claim, and retried: losing the write after a real
  // submission is what could make a later run apply twice.
  let error: { message: string } | null = null;
  for (let i = 0; i < 3; i++) {
    const write = (more: Record<string, unknown>) => supabase.from('applications')
      .update({ ...patch, ...more, claimed_at: null, claimed_by: null })
      .eq('id', app.id).eq('claimed_by', WORKER_ID)
      .select('id');
    let res = await write({ pending_questions: questionsOf(outcome) });
    if (res.error && /pending_questions/.test(res.error.message)) res = await write({});
    error = res.error ?? (res.data?.length === 1 ? null : { message: 'claim no longer held' });
    if (!error) break;
    await new Promise((r) => setTimeout(r, 1_000 * (i + 1)));
  }
  if (error) console.error(`could not record ${app.id.slice(0, 8)}:`, redact(error.message));
  if (outcome.status === 'submitted' && app.match_id) {
    await supabase.from('matches').update({ status: 'applied' }).eq('id', app.match_id).eq('user_id', app.user_id);
  }
}

/**
 * Re-read what the user wants right before submitting, and record the intent.
 * confirmation_ref 'pending-submit' (and submit_attempted_at) tell the reaper
 * and the daily cap that this row may already be with the employer.
 * A failed read is 'retry', never a cancellation the user did not ask for.
 */
async function stillWanted(supabase: SupabaseClient, app: AppRow, company: string): Promise<'go' | 'cancel' | 'retry'> {
  const [{ data: prefs, error: pErr }, { data: match, error: mErr }] = await Promise.all([
    supabase.from('user_preferences').select('auto_apply, excluded_companies').eq('user_id', app.user_id).maybeSingle(),
    app.match_id
      ? supabase.from('matches').select('status').eq('id', app.match_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (pErr || mErr) return 'retry';
  if (!prefs?.auto_apply) return 'cancel';
  if (match && ['dismissed', 'skipped'].includes(match.status as string)) return 'cancel';
  const excluded = ((prefs.excluded_companies as string[] | null) ?? []).map((x) => x.trim().toLowerCase());
  if (excluded.includes(company.trim().toLowerCase())) return 'cancel';
  // Exactly one row must still be ours: zero means the claim was lost (the
  // reaper took it back) and submitting now could apply twice.
  const { data: marked, error } = await supabase.from('applications')
    .update({ confirmation_ref: 'pending-submit', submit_attempted_at: new Date().toISOString() })
    .eq('id', app.id).eq('claimed_by', WORKER_ID).eq('status', 'running')
    .select('id');
  if (error || marked?.length !== 1) return 'retry';
  return 'go';
}

async function main() {
  const supabase = db();
  await mkdir(OUT, { recursive: true });
  const batch = await nextBatch(supabase);
  console.log(`${SEND_ONE ? 'LIVE, one application only' : LIVE ? 'LIVE' : 'DRY RUN'} · ${batch.length} application(s) · ${WORKER_ID}`);
  if (!batch.length) return;

  const report: unknown[] = [];
  const digests = new Map<string, Digest>();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;

  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
    for (const app of batch) {
      const started = Date.now();
      let outcome: Outcome;
      const { readError, given, saved, job, profile, resume, prefs, email, score } = await load(supabase, app);
      let resumeNote: string | undefined;
      const company = (job?.companies as { name?: string } | null)?.name ?? 'Unknown';

      if (readError) {
        outcome = { status: 'failed', error: 'Could not read the application data; will retry.', retry: true, answers: [] };
      } else if (!job || job.closed_at) {
        outcome = { status: 'failed', error: JOB_CLOSED, retry: false, answers: [] };
      } else if (!resume?.parsed_text) {
        outcome = { status: 'needs_human', reason: 'No resume on file.', answers: [] };
      } else if (!email) {
        outcome = { status: 'needs_human', reason: 'No email address on the account.', answers: [] };
      } else if (unsupportedLetters(`${resume.parsed_text} ${profile?.full_name ?? ''}`).length) {
        // The PDF fonts would silently drop these letters; never upload a resume
        // with parts of the name or text missing.
        outcome = { status: 'needs_human', reason: 'Your resume has letters the PDF font cannot show (for example non-Latin script), so it was not sent. Apply with your own PDF.', answers: [] };
      } else {
        const wa = (profile?.work_auth ?? {}) as WorkAuth;
        const name = splitName(profile?.full_name ?? '');
        const jobCountry = job.country && countriesIn(job.country).size ? [...countriesIn(job.country)][0]! : [...countriesIn(job.location)][0] ?? null;
        const builtResume = resumeDataSchema.safeParse((resume.parsed as { builder?: unknown } | null)?.builder);
        const details = readDetails(wa.details);
        const applicant: Applicant = {
          firstName: name.first, lastName: name.last, fullName: profile?.full_name ?? '',
          email, phone: profile?.phone ?? '',
          city: profile?.city ?? '', state: profile?.state ?? '', country: profile?.country ?? '',
          postalCode: profile?.postal_code ?? '', addressLine: profile?.address_line ?? '',
          linkedinUrl: profile?.linkedin_url ?? '', websiteUrl: details.portfolio || (profile?.website_url ?? ''),
          expectedSalary: profile?.expected_salary ?? '',
          workCountries: (wa.countries ?? []).map((c) => resolveWork(c, wa.citizenship ?? [])), answers: wa.answers ?? {}, jobCountry,
          citizenship: wa.citizenship ?? [], given, saved,
          details,
          education: educationFor(details, educationFacts(
            (builtResume.success ? builtResume.data : textToResumeData(resume.parsed_text, { email, fullName: profile?.full_name ?? '' })).education
          )),
        };

        const cv = await tailored(resume.parsed_text, job.title, company, job.description_text, prefs?.tailor ?? 'reword');
        const fileName = `${(applicant.fullName || 'Resume').replace(/[^\p{L}\p{N} ]/gu, '').trim().replace(/\s+/g, '_')}_Resume.pdf`;
        const dir = path.join(OUT, app.id);
        await mkdir(dir, { recursive: true });
        const resumePath = path.join(dir, fileName);
        // A resume made in the builder uploads exactly as the user saw it,
        // unless tailoring changed the wording, in which case the plain
        // rendering of the reworded text is sent.
        const pdf = builtResume.success && cv.text === resume.parsed_text
          ? await renderResumePdf(builtResume.data)
          : await resumePdf(cv.text, applicant.fullName);
        await writeFile(resumePath, pdf);

        const board = (job.companies as { board_slug?: string } | null)?.board_slug;
        const context = await browser!.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' });
        const page = await context.newPage();
        // A live run already shows as running; a test run says so in the note.
        if (!LIVE) await supabase.from('applications').update({ last_error: FILLING_NOTE }).eq('id', app.id).eq('status', 'queued');
        // Set once the submit intent is recorded: from then on an error means
        // "may have been sent", which goes to the user instead of a retry.
        let intentRecorded = false;
        try {
          outcome = await applyOnPage(page, await applyAddress({ ...job, board_slug: board }), applicant, resumePath, {
            submit: LIVE, screenshot: path.join(dir, 'form.jpg'),
            beforeSubmit: async () => {
              const gate = await stillWanted(supabase, app, company);
              if (gate === 'go') intentRecorded = true;
              return gate;
            },
          });
        } catch (err) {
          outcome = intentRecorded
            ? { status: 'needs_human', reason: 'Something went wrong right after submitting. Check your email or the employer site to see whether it went through.', answers: [] }
            : { status: 'failed', error: err instanceof Error ? err.message.split('\n')[0]! : String(err), retry: true, answers: [] };
        } finally {
          await context.close();
        }
        // Some employers list jobs on Ashby but take applications only on their own
        // site: the hosted page is missing while the listing is still open.
        if (outcome.status === 'failed' && outcome.error === JOB_CLOSED && job.provider === 'ashby' && await ashbyLists(board, job.ats_job_id)) {
          outcome = { status: 'needs_human', reason: 'This employer takes applications only on its own site. Open the job and apply there.', answers: [] };
        }
        console.log(`  resume: ${cv.note}`);
        resumeNote = cv.note;
      }

      await record(supabase, app, outcome);
      // Take a dead posting out of everyone's feed; the next refresh reopens it
      // if the employer still lists it.
      if (outcome.status === 'failed' && outcome.error === JOB_CLOSED) {
        await supabase.from('jobs').update({ closed_at: new Date().toISOString() }).eq('id', app.job_id).is('closed_at', null);
      }
      await savePreview(supabase, app, path.join(OUT, app.id, 'form.jpg'));

      if (LIVE && (outcome.status === 'submitted' || outcome.status === 'needs_human') && job && email) {
        const d: Digest = digests.get(app.user_id) ?? { to: email, name: profile?.full_name ?? '', items: [] };
        d.items.push({
          status: outcome.status, title: job.title, company, location: job.location, url: job.apply_url, score,
          reason: outcome.status === 'needs_human' ? outcome.reason : undefined, resumeNote,
        });
        digests.set(app.user_id, d);
      }
      const line = { application: app.id, job: job?.title, company, url: job?.apply_url, outcome: outcome.status, ms: Date.now() - started,
        detail: 'reason' in outcome ? outcome.reason : 'error' in outcome ? outcome.error : 'stops' in outcome ? outcome.stops : undefined,
        answers: outcome.answers };
      report.push(line);
      // Logs can be public (GitHub Actions on a public repo): print the job and
      // the outcome, never the applicant's answers or personal details.
      console.log(`- ${app.id.slice(0, 8)} · ${company} · ${job?.title ?? 'unknown job'}: ${outcome.status}${line.detail ? ` (${publicDetail(line.detail as string | string[])})` : ''}`);
      if (!LIVE) {
        for (const a of outcome.answers) console.log(`    ${a.action.padEnd(6)} ${a.label.slice(0, 70)}  [${a.why}]`);
      }
    }
  } finally {
    await browser?.close();
    await writeFile(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  }

  // One summary email per user for this run.
  const t = mailer();
  if (!digests.size) return;
  if (!t) { console.log('No SMTP settings; skipping summary emails.'); return; }
  const appUrl = process.env.APP_URL ?? '';
  for (const [userId, d] of digests) {
    try {
      if (await sendDigest(t, d, appUrl)) console.log(`emailed summary to user ${userId.slice(0, 8)} (${d.items.length} item(s))`);
    } catch (err) {
      console.error(`summary email failed for user ${userId.slice(0, 8)}:`, redact(err instanceof Error ? err.message : String(err)));
    }
  }
}

main().catch((err) => {
  console.error(redact(err instanceof Error ? err.message : String(err)));
  process.exit(1);
});
