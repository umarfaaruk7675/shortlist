/**
 * After each worker run, one summary email per user: what was sent, and what
 * was held back for them and why. One email per run, never one per job.
 *
 * Sent over SMTP. RESEND_API_KEY uses Resend (set EMAIL_FROM to an address on
 * a domain verified there); otherwise SMTP_USER + SMTP_PASS, Gmail by default.
 * With neither, nothing is sent and the run carries on.
 */

import nodemailer, { type Transporter } from 'nodemailer';

export interface DigestItem {
  status: 'submitted' | 'needs_human' | 'failed';
  title: string;
  company: string;
  location: string | null;
  url: string;
  score: number | null;
  reason?: string;
  resumeNote?: string;
}

export interface Digest {
  to: string;
  name: string;
  items: DigestItem[];
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function digestSubject(d: Digest): string {
  const sent = d.items.filter((i) => i.status === 'submitted').length;
  const held = d.items.filter((i) => i.status === 'needs_human').length;
  if (sent && held) return `Shortliz applied to ${sent} job${sent > 1 ? 's' : ''} for you, ${held} need${held > 1 ? '' : 's'} you`;
  if (sent) return `Shortliz applied to ${sent} job${sent > 1 ? 's' : ''} for you`;
  return `${held} application${held > 1 ? 's' : ''} need${held > 1 ? '' : 's'} you on Shortliz`;
}

function row(i: DigestItem) {
  const where = [i.company, i.location].filter(Boolean).map((s) => esc(s!)).join(' · ');
  const score = i.score != null
    ? `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:#f3eeff;color:#5a2ecf;font-size:12px;font-weight:600">${i.score}% match</span>`
    : '';
  const extra = i.status === 'submitted'
    ? (i.resumeNote ? `<div style="font-size:12px;color:#71717a;margin-top:4px">Resume: ${esc(i.resumeNote)}</div>` : '')
    : `<div style="font-size:13px;color:#c2410c;margin-top:6px">${esc(i.reason ?? 'Held for you')}</div>`;
  const link = i.status === 'submitted'
    ? `<a href="${esc(i.url)}" style="color:#5a2ecf;font-size:13px;text-decoration:none">View posting &rarr;</a>`
    : `<a href="${esc(i.url)}" style="color:#5a2ecf;font-size:13px;text-decoration:none;font-weight:600">Apply yourself &rarr;</a>`;
  return `
  <tr><td style="padding:16px 0;border-top:1px solid #f2f2f4">
    <div style="font-size:15px;font-weight:600;color:#0b0b10">${esc(i.title)}</div>
    <div style="font-size:13px;color:#52525b;margin:3px 0 8px">${where}</div>
    ${score} ${extra}
    <div style="margin-top:8px">${link}</div>
  </td></tr>`;
}

export function digestHtml(d: Digest, appUrl: string): string {
  const sent = d.items.filter((i) => i.status === 'submitted');
  const held = d.items.filter((i) => i.status === 'needs_human');
  const first = esc(d.name.split(/\s+/)[0] || 'there');
  const tracker = appUrl ? `${appUrl.replace(/\/$/, '')}/dashboard/applications` : '';
  const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

  return `<!doctype html><html><body style="margin:0;background:#f7f7f8;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f7f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e9e9ec;border-radius:16px;padding:28px">
  <tr><td>
    <div style="font-size:16px;font-weight:700;color:#0b0b10;letter-spacing:-.02em">Shortliz</div>
    <h1 style="font-size:22px;line-height:1.25;color:#0b0b10;margin:18px 0 6px;letter-spacing:-.03em">Hi ${first}, here is what happened.</h1>
    <p style="font-size:14px;color:#52525b;margin:0 0 6px">${sent.length} sent · ${held.length} waiting for you · ${esc(when)} IST</p>
  </td></tr>
  ${sent.length ? `<tr><td style="padding-top:18px"><div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#059669">Applied for you</div></td></tr>${sent.map((i) => row(i)).join('')}` : ''}
  ${held.length ? `<tr><td style="padding-top:22px"><div style="font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#c2410c">Needs you</div><div style="font-size:13px;color:#71717a;margin-top:4px">Shortliz stopped instead of guessing. Open each one and finish it yourself.</div></td></tr>${held.map((i) => row(i)).join('')}` : ''}
  <tr><td style="padding-top:22px;border-top:1px solid #f2f2f4">
    ${tracker ? `<a href="${esc(tracker)}" style="display:inline-block;background:#0b0b10;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 20px;border-radius:999px">Open your tracker</a>` : ''}
    <p style="font-size:12px;color:#a1a1aa;line-height:1.6;margin:18px 0 0">Only experience from your own resume was used. Demographic questions were left for you.
    You get this because Auto apply is on; switch it off in Profile to stop.</p>
  </td></tr>
</table></td></tr></table></body></html>`;
}

export function digestText(d: Digest, appUrl: string): string {
  const line = (i: DigestItem) => `- ${i.title} at ${i.company}${i.location ? ` (${i.location})` : ''}${i.score != null ? `, ${i.score}% match` : ''}\n  ${i.status === 'submitted' ? 'Posting' : `Why: ${i.reason ?? 'held'}\n  Apply yourself`}: ${i.url}`;
  const sent = d.items.filter((i) => i.status === 'submitted');
  const held = d.items.filter((i) => i.status === 'needs_human');
  return [
    `Hi ${d.name.split(/\s+/)[0] || 'there'},`,
    '',
    sent.length ? `Applied for you:\n${sent.map(line).join('\n')}` : '',
    held.length ? `\nNeeds you:\n${held.map(line).join('\n')}` : '',
    appUrl ? `\nTracker: ${appUrl.replace(/\/$/, '')}/dashboard/applications` : '',
    '\nSwitch off Auto apply in Profile to stop these emails.',
  ].filter(Boolean).join('\n');
}

/**
 * Which way to send. Resend can only reach other people once a domain is
 * verified there (EMAIL_FROM on that domain), so without EMAIL_FROM a Gmail
 * account is preferred when one is set up; Resend alone then reaches only
 * the Resend account's own inbox.
 */
function provider(): 'resend' | 'smtp' | null {
  const resend = !!process.env.RESEND_API_KEY;
  const smtp = !!(process.env.SMTP_USER && process.env.SMTP_PASS);
  if (resend && process.env.EMAIL_FROM) return 'resend';
  if (smtp) return 'smtp';
  if (resend) return 'resend';
  return null;
}

export function mailer(): Transporter | null {
  const p = provider();
  if (p === 'resend') {
    return nodemailer.createTransport({
      host: 'smtp.resend.com', port: 465, secure: true,
      auth: { user: 'resend', pass: process.env.RESEND_API_KEY! },
    });
  }
  if (p === 'smtp') {
    const port = Number(process.env.SMTP_PORT) || 465;
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: port === 465,
      // On other ports insist on STARTTLS: never send the password or the
      // digest over a plaintext connection.
      requireTLS: port !== 465,
      auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASS! },
    });
  }
  return null;
}

export function senderAddress(): string {
  return sender();
}

function sender(): string {
  const p = provider();
  if (p === 'resend') return process.env.EMAIL_FROM || 'Shortliz <onboarding@resend.dev>';
  // Gmail rewrites any other From address to the account itself.
  return `Shortliz <${process.env.SMTP_USER}>`;
}

export async function sendDigest(t: Transporter, d: Digest, appUrl: string): Promise<boolean> {
  const notable = d.items.filter((i) => i.status === 'submitted' || i.status === 'needs_human');
  if (!notable.length || !d.to) return false;
  const digest = { ...d, items: notable };
  const from = sender();
  await t.sendMail({ from, to: d.to, subject: digestSubject(digest), html: digestHtml(digest, appUrl), text: digestText(digest, appUrl) });
  return true;
}
