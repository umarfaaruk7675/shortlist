import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';
import { BRAND, CONTACT_EMAIL } from '@/components/Brand';

export const metadata: Metadata = { title: `Terms of use | ${BRAND}`, description: `The rules for using ${BRAND}.` };

export default function Terms() {
  return (
    <LegalPage title="Terms of use" updated="20 December 2026">
      <p>By creating an account you agree to these terms. If you do not agree, please do not use {BRAND}.</p>

      <h2>What {BRAND} does</h2>
      <p>{BRAND} lists jobs from employers&apos; own career pages, scores them against your resume, and, if you switch it on, fills in and sends applications for you. It does not guarantee interviews, offers, or that any employer will read your application.</p>

      <h2>Your responsibilities</h2>
      <ul>
        <li>Everything in your resume and profile must be true. You are responsible for what is sent in your name.</li>
        <li>Check your settings before turning on auto apply. It applies to jobs that meet your score threshold, within your daily limit.</li>
        <li>Use {BRAND} only for your own job search, and keep your sign-in to yourself.</li>
        <li>Do not use {BRAND} to spam employers, scrape it, or get around its limits.</li>
      </ul>

      <h2>Applying on your behalf</h2>
      <p>When auto apply is on, you authorise {BRAND} to fill in application forms with your details and send them, including accepting an employer&apos;s standard privacy notice where a form requires it. {BRAND} stops and leaves the application to you when a form asks something it cannot answer from your profile, asks for terms beyond a privacy notice, or shows a human check.</p>

      <h2>Job listings</h2>
      <p>Listings come from employers&apos; public career pages and may be out of date or removed by the employer. Always read the original posting before you accept anything. {BRAND} is not affiliated with the employers or the hiring systems it reads from.</p>

      <h2>Service changes</h2>
      <p>We may change or pause features, and may suspend accounts that break these terms. You can stop using {BRAND} and delete your account at any time from the Profile page.</p>

      <h2>Liability</h2>
      <p>{BRAND} is provided as it is. To the extent the law allows, we are not liable for lost opportunities, employer decisions, or indirect losses arising from your use of the service.</p>

      <h2>Contact</h2>
      <p>Questions about these terms: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </LegalPage>
  );
}
