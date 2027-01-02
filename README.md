# Shortliz

Reads each job description, scores it against your real experience, re-words your
résumé so an applicant tracking system can read it, and applies on your behalf.

Built on Next.js 16 (App Router), Supabase (Postgres + Auth), and Vercel. The UI is
plain CSS with [Motion](https://motion.dev) for animation, Geist for type and Lucide
for icons.

> **Status: working foundation, not a finished product.** The discovery, scoring
> and tailoring pipeline is built and tested against live data. The final
> submission step is scaffolded but not implemented. See
> [What is and isn't built](#what-is-and-isnt-built) — that section is accurate
> and worth reading before trusting anything here.

---

## Why this exists

Most auto-apply tools match on job titles and fire off hundreds of identical
applications. That wastes the applicant's time and the employer's. Shortliz is
built on the opposite assumption: that **reading the posting properly** is the
part that matters, and that an application should only go out when it has a
genuine chance.

Three ideas run through the whole codebase:

1. **Requirements are not keywords.** A "Requirements" block and a "Benefits"
   block are not the same thing. A tool mentioned in the perks section is not a
   requirement, and scoring it as one produces nonsense.
2. **Never claim what isn't there.** Tailoring re-words and re-orders real
   experience. Any generated résumé is re-checked against the original and
   discarded if a new skill appeared. This is enforced in code, not in a prompt.
3. **Stop rather than guess.** Unmet hard requirement, a question with no honest
   answer, a human-verification step — the application is held for the user.

---

## Architecture

```
Vercel Cron ──► /api/cron/ingest ──► ATS public job-board APIs
                                      (Greenhouse, Lever, Ashby)
                        │
                        ▼
                   jobs table  (global catalogue, deduped by content hash)
                        │
Vercel Cron ──► /api/cron/match
                        │
                        ├─ deterministic scoring (no LLM)
                        ├─ matches table   (score + covered/missing keywords + gaps)
                        └─ applications table, status 'queued'
                        │
                        ▼
              apply worker (worker/apply.ts, Playwright, runs on GitHub Actions)
                 claim_applications()  FOR UPDATE SKIP LOCKED
```

### Why the ATS APIs and not scraping

Greenhouse, Lever and Ashby each publish a documented, keyless JSON endpoint so
employers' own careers pages can render. Shortliz reads those and nothing else:
no logins, no cookies, no HTML scraping, no private postings.

Note the asymmetry that shapes this project: **reading jobs is free, submitting
them is not.** Greenhouse's application endpoint requires the employer's secret
board API key and their docs state the form must be proxied through the
employer's own servers, so no third party can submit through it. Every major ATS
is the same. Auto-apply therefore means driving the public web form in a real
browser — which is where the cost, the fragility and the terms-of-service
questions all live.

### Scoring is deliberately LLM-free

Scoring every job for every user through a model would be slow, expensive and
irreproducible. A user asking "why 73?" deserves the same answer twice. The
model is used later, for one job at a time, only to re-word a résumé.

The score is a weighted blend:

| Component | Weight | What it measures |
|---|---|---|
| Hard-requirement coverage | 55% | Requirements you can evidence |
| Nice-to-have coverage | 15% | Preferred items you can evidence |
| Title alignment | 20% | Whether this is even your kind of role |
| Seniority fit | 10% | Your years against the stated bar |

Three independent gates must all pass before anything is sent: score at or above
your threshold, **zero** unmet hard requirements, and no disqualifier (no
sponsorship, clearance required, onsite-only). A high score does not excuse a
missing must-have.

### Database

Six migrations in `supabase/migrations/`. Points worth knowing:

- **Row-level security on every tenant table**, with `auth.uid()` wrapped in a
  scalar subquery so it is evaluated once per statement rather than once per row.
- **`unique (user_id, job_id)` on `applications`** — one application per person
  per job, guaranteed by the database. A retry storm or duplicated worker
  physically cannot produce a second submission.
- **`FOR UPDATE SKIP LOCKED`** in `claim_applications()` so many workers drain
  the queue in parallel without blocking, with a stale-claim reaper for workers
  that die mid-flight.
- **Daily cap enforced at claim time**, inside the database, which is the only
  place it cannot be raced.
- **Admin access is a second, narrower door**, not a loosening of RLS. The
  operator console sees counts and statuses. Reading someone's résumé or cover
  letter goes through `admin_read_documents()`, which refuses without a written
  reason and logs who looked at whom.

---

## Setup

### 1. Supabase

Create a project, then apply the migrations in order:

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Or paste `supabase/migrations/*.sql` into the SQL editor in filename order.

Enable **Email** auth (magic link) under Authentication → Providers, and add
your deployed URL to the redirect allowlist.

### 2. Environment variables

Copy `.env.example` to `.env.local` and fill it in.

| Variable | Where it's used | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Safe to expose |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser + server | Safe to expose — RLS protects the data, not this key |
| `SUPABASE_SERVICE_ROLE_KEY` | crons + worker | **Bypasses all RLS.** Server only. Never prefix `NEXT_PUBLIC_` |
| `CRON_SECRET` | cron routes | Random string. Compared in constant time |
| `LLM_PROVIDER` | tailoring | `groq` (default), `gemini`, `openrouter`, `cloudflare` or `anthropic` |
| `GROQ_API_KEY` | tailoring | Free tier, no card. Swap for another provider's key to change vendor |
| `LLM_MODEL` | tailoring | Optional override of the provider's default model |

Tailoring is the only part that touches a model, and it is optional. With no
key set, `completeOrNull()` returns null and applications go out with the
résumé as written. A rate limit or provider outage behaves identically. If
several keys are present the free one is chosen over the paid one unless
`LLM_PROVIDER` says otherwise, so you are never locked to a vendor.

### 3. Run

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # keyword engine + anti-fabrication guard
npm run typecheck
```

Trigger a pipeline run by hand:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/ingest
curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/match
```

### 4. Deploy

Import the repo on Vercel, set the environment variables, deploy.

`vercel.json` registers both crons once daily — ingest at 01:20 UTC, matching at
01:50 UTC, so scoring always runs against jobs pulled half an hour earlier.
**Vercel's Hobby plan allows only one run per cron per day**; on Pro, tighten
these to every few hours, since the product's value is being early to a posting.
You can always trigger a run by hand with the curl commands above.

---

## Security

- **Auth** — Supabase email and password, Google, or magic link. `src/proxy.ts`
  (Next 16's renamed middleware) gates `/dashboard` and `/onboarding` using
  `getUser()`, which revalidates against the auth server; `getSession()` only
  reads a cookie the client could have tampered with, so it is never used to
  gate access. Protected layouts re-check rather than trusting that the proxy ran.
- **Tenant isolation** — RLS on every user table. The app never trusts a
  `user_id` sent by the browser; pages also filter by the signed-in user's id
  from the session as a second layer, but the database decides what is visible.
- **Input validation** — every request body is parsed with Zod before it reaches
  the database or a prompt.
- **Rate limiting** — Postgres-backed fixed windows. An in-memory counter is
  useless on serverless, where each invocation may be a fresh instance.
- **Cron routes** — bearer token compared in constant time, and the route fails
  closed if `CRON_SECRET` is unset.
- **Open redirects** — the auth callback only accepts same-site paths.
- **Sign-out is POST-only**, so a stray `<img>` tag cannot trigger it.
- **Headers** — CSP, `X-Frame-Options: DENY`, `nosniff`, a referrer policy and a
  permissions policy, all set in `next.config.ts`.
- **Function grants** — `0005_harden_grants.sql` revokes `EXECUTE` on trigger
  functions that PostgREST would otherwise expose as anonymous RPC endpoints.
  This was found by running Supabase's database linter against the live schema,
  not by reading the code.

---

## What is and isn't built

**Built and tested:**

- ATS connectors for Greenhouse, Lever and Ashby — verified against live APIs
  (744 jobs from Stripe, 314 from Palantir, 32 from Linear), including pulling a
  real 17-field application form schema off a live posting.
- Keyword and requirements engine — 11 tests. Separates requirements from
  nice-to-haves, handles `X or Y` alternatives as one satisfiable choice, and
  matches across word forms (`API testing` ↔ `REST API tests`).
- Anti-fabrication guard — 8 tests. Re-inventories a generated résumé and
  rejects any skill absent from the original.
- Full schema with RLS, queue mechanics and audit logging, applied to a live
  database and checked with Supabase's security advisor.
- Auth, onboarding, dashboard, match feed, application history, settings, cron routes.
- Résumé upload from PDF, Word .docx or plain text, plus paste-as-text.

- Apply worker (`worker/`): claims queued applications, renders the resume as
  a plain PDF (tailored only when the no-invention check passes), fills the
  employer's Greenhouse, Lever or Ashby form by its labels and submits.
  Demographic questions are left blank or declined, a login wall or visible
  human check hands the application back, and so does any required question
  without an honest answer. `npm run test:worker` runs it against fixture
  forms in a real browser. Not yet run against live employer forms at scale.
- Instant scoring after onboarding and after any resume or filter change.
- Country-aware feed (`src/lib/geo.ts`): jobs in the user's countries plus
  remote roles open to them.

**Scaffolded but NOT implemented:**

- **LLM tailoring is wired but unproven.** The prompt, the closed-vocabulary
  constraint and both validators are written and unit-tested; no live model call
  has been made.
- **Admin UI.** The database side (role check, aggregates view, audit function)
  is applied and working. There are no admin pages yet.
- **Billing.** No payment processing of any kind.

**Known limitations:**

- Boards are a curated seed list in `src/lib/boards.ts`. No ATS vendor publishes
  a directory of its customers, so coverage grows only as boards are added.
- `pg_trgm` sits in the `public` schema. `0006_move_pg_trgm.sql` fixes this and
  is safe to run; it is separate because it drops and recreates an index.
- No test covers the cron routes end to end.

---

## Licence

No licence chosen yet. Without one, default copyright applies and nobody else
may reuse this.

## Browser extension

`extension/` fills a form in the user's own Chrome, for employers that check a person is applying. It answers with the same code as the worker and never presses Submit. After a change, raise the version in `extension/manifest.json` and `src/lib/extension.ts`, run `npm run build:ext`, and commit `public/shortliz-extension.zip`.
