# Architecture

What exists, why it is shaped this way, and what comes next.

Last updated 19 December 2026.

---

## 1. The shape of the system

```
                    ┌─────────────────────────────────────────┐
                    │  Employers' own ATS job-board APIs      │
                    │  Greenhouse · Lever · Ashby             │
                    │  public, keyless, documented            │
                    └────────────────────┬────────────────────┘
                                         │  read only
                    ┌────────────────────▼────────────────────┐
  Vercel Cron ─────►│  /api/cron/ingest                       │
  01:20 UTC daily   │  rotation: stalest boards first         │
                    │  240s budget, ~100 boards per run       │
                    └────────────────────┬────────────────────┘
                                         │  upsert, deduped by content hash
                    ┌────────────────────▼────────────────────┐
                    │  jobs · companies     (global, shared)  │
                    └────────────────────┬────────────────────┘
                                         │
  Vercel Cron ─────►┌────────────────────▼────────────────────┐
  01:50 UTC daily   │  /api/cron/match                        │
                    │  deterministic scoring, no LLM          │
                    │  paginated over the whole catalogue     │
                    └────────────────────┬────────────────────┘
                                         │
                    ┌────────────────────▼────────────────────┐
                    │  matches      score + covered + gaps    │
                    │  applications status = queued           │  ◄── tenant
                    └────────────────────┬────────────────────┘      scoped
                                         │                            by RLS
                    ┌────────────────────▼────────────────────┐
                    │  apply worker (worker/, GitHub Actions) │
                    │  Playwright fills Greenhouse, Lever and │
                    │  Ashby forms; dry run unless the repo   │
                    │  variable APPLY_LIVE=1                  │
                    └─────────────────────────────────────────┘
```

Everything above the dashed line runs on Vercel. The apply worker cannot:
it needs a long-lived process with a real browser, which serverless is not.

---

## 2. The three rules

Every design decision below follows from one of these.

**Requirements are not keywords.** A tool named in the benefits section is not
a requirement. The JD parser bands the document into required, preferred and
ignored sections, and weights accordingly.

**Never claim what isn't there.** Tailoring re-words real experience. After
generation the résumé is re-inventoried and compared with the original; any new
skill means the rewrite is discarded. Enforced in code, not in a prompt.

**Stop rather than guess.** An unmet hard requirement, a question with no
honest answer, or a human-verification step holds the application.

---

## 3. Decisions worth knowing

### Why ATS APIs and not scraping, or job boards

Greenhouse, Lever and Ashby publish keyless JSON endpoints so employers' own
careers pages can render. Reading those gives three things an aggregator never
can: the employer's **real application URL**, a reliable **closure signal** (the
job leaves the feed), and clean structured fields.

This was learned the hard way. The October version of this project pulled from
aggregators — arbeitnow, Himalayas, Jobicy, RemoteOK. Spot-checking 14 of its
"open" jobs found **7 already removed at source**, and every apply link pointed
at the aggregator rather than the employer. Breadth, but nothing you could
actually apply through.

### Reading jobs is free. Submitting them is not.

Greenhouse's application endpoint requires the employer's secret board key, and
their documentation states the form must be proxied through the employer's own
servers. No third party can submit through it. Every major ATS is the same.

That single fact shapes the roadmap: auto-apply means driving the public web
form in a real browser, which is where the cost, the fragility and the
terms-of-service questions all live.

### Scoring uses no LLM

Running every job past a model for every user would be slow, expensive, and
irreproducible. A user asking "why 73?" deserves the same answer twice.

| Component | Weight |
|---|---|
| Hard-requirement coverage | 55% |
| Nice-to-have coverage | 15% |
| Title alignment | 20% |
| Seniority fit | 10% |

Three gates must all pass before anything is sent: score at or above threshold,
**zero** unmet hard requirements, and no disqualifier. A high score never
excuses a missing must-have.

### The LLM is optional and swappable

One client, five providers (Groq, Gemini, OpenRouter, Cloudflare, Anthropic),
chosen by env var. With several keys present the free one wins. With **no** key,
a rate limit, or an outage, tailoring returns null and the application goes out
with the résumé as written. The product never depends on a vendor being up or
paid.

### Board rotation

Discovery found 1,385 public boards. Polling all of them takes over an hour and
a Vercel function is capped at 300s, so ingest takes the stalest boards first
and stops at a 240s budget. Every board is stamped as polled whether it
succeeded or not — otherwise a permanently failing board sits at the head of the
ordering and blocks the rotation forever.

---

## 4. Database

Six tables carry the product; `supabase/migrations/` is the source of truth.

**Row-level security on every tenant table**, with `auth.uid()` wrapped in a
scalar subquery so it is evaluated once per statement rather than once per row.
The application never filters by a `user_id` it was handed — the database
decides what is visible.

**`unique (user_id, job_id)` on `applications`.** One application per person per
job, guaranteed by the database. A retry storm or a duplicated worker physically
cannot produce a second submission.

**`FOR UPDATE SKIP LOCKED`** in `claim_applications()`, so many workers drain one
queue without blocking, with a reaper for workers that die mid-flight.

**The daily cap is enforced at claim time, inside the database** — the only
place it cannot be raced.

**Admin access is a second, narrower door**, not a relaxation of RLS. The
operator view sees counts and statuses. Reading someone's résumé or cover letter
goes through `admin_read_documents()`, which refuses without a written reason
and logs who looked at whom.

---

## 5. Security

- Supabase auth, email and password, with magic link as a secondary path.
- `src/proxy.ts` gates `/dashboard` and `/onboarding` using `getUser()`, which revalidates
  against the auth server. `getSession()` only reads a cookie the client could
  have tampered with and is never used to gate access.
- Every request body parsed with Zod before it reaches the database or a prompt.
- Rate limiting in Postgres, not memory — a serverless counter resets on every
  cold start and protects nothing.
- Cron routes: bearer token compared in constant time, failing closed if unset.
- Auth callback accepts same-site paths only. Sign-out is POST-only.
- CSP, `X-Frame-Options: DENY`, nosniff, referrer and permissions policies.
- `0005_harden_grants.sql` revokes EXECUTE on trigger functions that PostgREST
  would otherwise expose as **anonymous** RPC endpoints. Found by running
  Supabase's linter against the live schema, not by reading the code.

---

## 6. State, honestly

**Working in production:**

- 1,392 boards, 64,266 jobs, ingest rotating daily with zero failures.
- Keyword engine, 11 tests. Anti-fabrication guard, 8 tests. Connectors, 13
  tests against live APIs.
- Auth, jobs browser with search and pagination, résumé upload (PDF/DOCX/text),
  match feed, application history, settings.
- Landing page with figures read from the live database.

**Not built:**

- **Live submissions are off by default.** The apply worker is built and
  self-tested (worker/selftest.ts) and runs every 2 hours in dry-run mode;
  it submits only when the repository variable APPLY_LIVE is 1.
- **LLM tailoring is guarded but young.** A rewrite is discarded when the
  checks find an added skill, capitalised name, tool or number, or a dated line
  (employer, title, dates) that did not survive intact. The checks are
  heuristics, not proof; lowercase invented terms can still slip through.
- **Admin UI.** The database side is applied and working; the pages are not.
- **Billing.** Prices are on the page; no payment processing exists.

**Known problems:**

- Some discovered "boards" are aggregators that happen to host on an ATS —
  Jobgether is the obvious one. Their apply links go to the aggregator, which is
  the exact trap the ATS-first design was meant to avoid. They should be
  filtered out of the seed list.
- Filling all 1,392 boards takes about two weeks at one cron run per day, which
  is the Vercel Hobby limit.
- `pg_trgm` sits in the public schema; `0006_move_pg_trgm.sql` fixes it and is
  safe to run.
- No end-to-end test covers the cron routes.

---

## 7. What to build next, in order

1. **Filter aggregator boards** out of the seed list. Cheap, and it stops the
   catalogue filling with links you cannot apply through.
2. **Prove the tailoring path** with one real model call, end to end, checking
   the anti-fabrication guard fires on live output rather than fixtures.
3. **Turn on live applying** after reviewing dry-run logs (APPLY_LIVE=1), and
   add adapters beyond Greenhouse, Lever and Ashby.
4. **Admin UI** over the view and audit function that already exist.
5. **Billing**, only once applications are actually being sent.
