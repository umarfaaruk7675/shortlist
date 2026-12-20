/**
 * Email transport shared by the website (employer verification codes) and the
 * worker (run summaries, job alerts).
 *
 * RESEND_API_KEY uses Resend (set EMAIL_FROM to an address on a domain
 * verified there); otherwise SMTP_USER + SMTP_PASS, Gmail by default. With
 * neither, mailer() returns null and callers carry on without email.
 */

import nodemailer, { type Transporter } from 'nodemailer';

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

export function sender(): string {
  const p = provider();
  if (p === 'resend') return process.env.EMAIL_FROM || 'Shortliz <onboarding@resend.dev>';
  // Gmail rewrites any other From address to the account itself.
  return `Shortliz <${process.env.SMTP_USER}>`;
}

