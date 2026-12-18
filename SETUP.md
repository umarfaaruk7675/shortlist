# Setup — where each value comes from

Nothing secret is stored in this repository. `.env` is gitignored; `.env.example`
contains names only. This file tells you which dashboard page to copy each value
from, so no key ever has to travel through a chat log or an email.

## Supabase

Project: **shortlist** · region `ap-south-1` (Mumbai)
Dashboard: https://supabase.com/dashboard/project/mxtcmaqixwrzjqfaeoyc

| Variable | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Already set: `https://mxtcmaqixwrzjqfaeoyc.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Settings → API Keys → `anon` / publishable. Already set in Vercel |
| `SUPABASE_SERVICE_ROLE_KEY` | Settings → API Keys → `service_role`. **You must copy this one yourself** |

The service-role key bypasses every row-level security policy in the database.
It belongs in Vercel's encrypted environment variables and nowhere else — not in
the repo, not in a message, not in a screenshot.

### Still to do in Supabase

1. **Authentication → Providers → Email** — enable magic link.
2. **Authentication → URL Configuration** — add the deployed URL plus
   `/auth/callback` to the redirect allowlist, or sign-in links will bounce.
3. **Make yourself an admin** (SQL editor):
   ```sql
   insert into admin_users (user_id)
   select id from auth.users where email = 'umarfaaruk7675@gmail.com';
   ```
   Do this after signing in once, so the user row exists.

## Vercel

Project: **shortlist** · team `umarfaaruk7675-5970s-projects`

Already set: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`CRON_SECRET` (generated, stored encrypted).

Still to add, under Settings → Environment Variables:

| Variable | Value |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | From the Supabase page above. Mark as **Sensitive** |
| `ANTHROPIC_API_KEY` | https://console.anthropic.com → API keys. Mark as **Sensitive** |

Until `SUPABASE_SERVICE_ROLE_KEY` is set, the two cron routes return 500 — they
need it to read across all tenants. Sign-in, the dashboard and settings all work
without it.

## Checking it works

```bash
# should be 401 — proves the cron route is not open to the internet
curl -i https://YOUR-URL/api/cron/ingest

# should ingest jobs
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-URL/api/cron/ingest
```
