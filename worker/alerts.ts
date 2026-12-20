/**
 * New job alerts. Runs after each refresh-and-score: for every user with
 * alerts on, one email listing the best new matches since their last alert.
 * One email per run at most, never one per job, and nothing when there is
 * nothing new. Logs carry counts only, never names or addresses.
 *
 * Env: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY,
 * APP_URL, and the same email settings as the worker (RESEND_API_KEY or
 * SMTP_USER + SMTP_PASS, optional EMAIL_FROM).
 */

import { createClient } from '@supabase/supabase-js';
import { mailer, senderAddress } from './notify';

const MAX_PER_EMAIL = 10;
const FLOOR = 60;

export interface AlertJob { id: string; title: string; company: string; location: string | null; remote: boolean; score: number }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function alertSubject(n: number, top: AlertJob): string {
  return n === 1
    ? `New match: ${top.title} at ${top.company} (${top.score}%)`
    : `${n} new jobs match you on Shortliz, best is ${top.score}%`;
}

export function alertHtml(name: string, jobs: AlertJob[], appUrl: string): string {
  const base = appUrl.replace(/\/$/, '');
  const first = esc(name.split(/\s+/)[0] || 'there');
  const rows = jobs.map((j) => `
  <tr><td style="padding:14px 0;border-top:1px solid #f2f2f4">
    <a href="${esc(`${base}/dashboard/jobs/${j.id}`)}" style="font-size:15px;font-weight:600;color:#0b0b10;text-decoration:none">${esc(j.title)}</a>
    <div style="font-size:13px;color:#52525b;margin:3px 0 6px">${esc(j.company)}${j.remote ? ' · Remote' : j.location ? ` · ${esc(j.location.length > 70 ? `${j.location.slice(0, 67)}...` : j.location)}` : ''}</div>
    <span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#f3eeff;color:#5a2ecf;font-size:12px;font-weight:600">${j.score}% match</span>
  </td></tr>`).join('');
  return `<!doctype html><html><body style="margin:0;background:#f7f7f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e9e9ec;border-radius:16px;padding:28px">
  <tr><td>
    <div style="font-size:16px;font-weight:700;color:#0b0b10">Shortliz</div>
    <h1 style="font-size:22px;line-height:1.25;color:#0b0b10;margin:18px 0 6px;letter-spacing:-.03em">Hi ${first}, new jobs match your resume.</h1>
    <p style="font-size:14px;color:#52525b;margin:0">Straight from company career pages, scored against your resume.</p>
  </td></tr>
  ${rows}
  <tr><td style="padding-top:20px;border-top:1px solid #f2f2f4">
    <a href="${esc(`${base}/dashboard`)}" style="display:inline-block;background:#0b0b10;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:999px">See all matches</a>
    <p style="font-size:12px;color:#a1a1aa;line-height:1.6;margin:18px 0 0">You get this because job alerts are on. Turn them off in Browse jobs, Job preferences.</p>
  </td></tr>
</table></td></tr></table></body></html>`;
}

export function alertText(name: string, jobs: AlertJob[], appUrl: string): string {
  const base = appUrl.replace(/\/$/, '');
  return [
    `Hi ${name.split(/\s+/)[0] || 'there'}, new jobs match your resume:`,
    '',
    ...jobs.map((j) => `- ${j.title} at ${j.company} (${j.score}% match)\n  ${base}/dashboard/jobs/${j.id}`),
    '',
    `All matches: ${base}/dashboard`,
    'Turn alerts off in Browse jobs, Job preferences.',
  ].join('\n');
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const appUrl = process.env.APP_URL || '';
  if (!url || !key) { console.log('alerts: Supabase not configured, skipping'); return; }
  const t = mailer();
  if (!t) { console.log('alerts: no email settings, skipping'); return; }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const started = new Date().toISOString();

  const { data: users, error } = await db
    .from('user_preferences')
    .select('user_id, min_match_score, last_alert_at')
    .eq('job_alerts', true);
  if (error) { console.log(`alerts: preferences read failed (${error.message}); has migration 0013 run?`); return; }

  let sent = 0;
  for (const u of users ?? []) {
    // First run for a user: only the last 6 hours, never a backlog.
    const since = u.last_alert_at ?? new Date(Date.now() - 6 * 3600_000).toISOString();
    const min = Math.max(FLOOR, Math.min(u.min_match_score ?? 80, 75));
    const { data: rows, error: mErr } = await db
      .from('matches')
      .select('score, jobs!inner(id, title, location, is_remote, closed_at, companies(name))')
      .eq('user_id', u.user_id)
      .eq('status', 'new')
      .gte('score', min)
      .gt('created_at', since)
      .is('jobs.closed_at', null)
      .order('score', { ascending: false })
      .limit(MAX_PER_EMAIL);
    if (mErr) { console.log('alerts: match read failed for one user'); continue; }
    const jobs: AlertJob[] = (rows ?? []).map((r) => {
      const j = r.jobs as unknown as { id: string; title: string; location: string | null; is_remote: boolean; companies: { name: string } | null };
      return { id: j.id, title: j.title, company: j.companies?.name ?? 'A company', location: j.location, remote: j.is_remote, score: r.score };
    });

    if (jobs.length) {
      const { data: prof } = await db.from('profiles').select('email, full_name').eq('id', u.user_id).maybeSingle();
      let to = prof?.email as string | undefined;
      if (!to) to = (await db.auth.admin.getUserById(u.user_id)).data.user?.email;
      if (!to) continue;
      const name = (prof?.full_name as string) || '';
      try {
        await t.sendMail({ from: senderAddress(), to, subject: alertSubject(jobs.length, jobs[0]), html: alertHtml(name, jobs, appUrl), text: alertText(name, jobs, appUrl) });
        sent++;
      } catch {
        console.log('alerts: one email failed to send');
        continue;
      }
    }
    await db.from('user_preferences').update({ last_alert_at: started }).eq('user_id', u.user_id);
  }
  console.log(`alerts: ${sent} email(s) sent to ${users?.length ?? 0} user(s) with alerts on`);
}

if (process.argv[1]?.endsWith('alerts.ts')) {
  main().catch((e) => { console.error('alerts failed', e instanceof Error ? e.message : 'unknown'); process.exit(1); });
}
