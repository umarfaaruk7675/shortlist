import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';
import { BRAND, CONTACT_EMAIL } from '@/components/Brand';

export const metadata: Metadata = { title: `Privacy policy | ${BRAND}`, description: `What ${BRAND} collects, why, who processes it, and how to delete it.` };

export default function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="2 January 2027">
      <p>{BRAND} helps you find jobs that fit your resume and fills in the applications for you. This page explains what we collect, why, who helps us process it, and how you can see or delete it. We wrote it in plain words on purpose.</p>

      <h2>What we collect</h2>
      <ul>
        <li><b>Account:</b> your email address and sign-in details.</li>
        <li><b>Resume:</b> the file you upload (PDF or .docx), the text we read from it, and anything you enter in the resume builder.</li>
        <li><b>Profile details for application forms:</b> name, phone, address, links such as LinkedIn, education and schooling, date of birth, current job and salary, notice period, expected salary, citizenship, and your answers about work eligibility and sponsorship.</li>
        <li><b>Your answers to application questions:</b> what you reply when a form asks something new. Answers you choose to reuse are kept under Saved answers in your profile until you delete them.</li>
        <li><b>Job preferences:</b> titles, countries, experience level, companies to skip, and auto apply settings.</li>
        <li><b>Activity:</b> the jobs matched to you, the ones you save or pass on, and every application we prepare or send, with its status and a picture of the filled-in form.</li>
      </ul>
      <p><b>If you post a job as an employer,</b> we keep the job details, your name and your work email. The email is used only to send the verification code and is not shown to candidates; the apply email or link you give is.</p>
      <p>We do not ask for, and auto apply never fills in, demographic questions such as gender, race, caste, religion, disability or veteran status. Those are left for you.</p>

      <h2>Why we use it</h2>
      <ul>
        <li>To score jobs against your resume and show you the ones that fit.</li>
        <li>To fill in application forms: in the background when auto apply is on, within your score threshold and daily limit, and in your own browser when you ask for it with our extension.</li>
        <li>To reword your resume for a posting when you choose that. The rewrite may only resurface skills already in your resume; we never add a skill you did not write.</li>
        <li>To email you a summary after auto apply runs and, if job alerts are on, when new matching jobs arrive.</li>
      </ul>
      <p>We do not sell your data, show you ads, or share your resume with anyone except the employers you apply to.</p>

      <h2>Who processes it for us</h2>
      <ul>
        <li><b>Supabase</b> stores your account, resume and activity in a database in Mumbai, India.</li>
        <li><b>Vercel</b> runs this website, from Mumbai, India.</li>
        <li><b>GitHub Actions</b> runs the background jobs that fetch new postings and send applications.</li>
        <li><b>An AI model provider</b> (currently Groq) receives your resume text and a job description when a resume is reworded for a posting. It is used only to produce that rewrite.</li>
        <li><b>An email provider</b> (Resend or Gmail) delivers the emails we send you.</li>
        <li><b>Adzuna</b> supplies some job listings. Opening one of those takes you to the listing through Adzuna.</li>
        <li><b>Employers and their hiring systems</b> (such as Greenhouse, Lever and Ashby) receive your application when you or auto apply sends one. Their own privacy notices then apply.</li>
      </ul>
      <p>Some of these services may process data outside India.</p>

      <h2>The browser extension</h2>
      <p>The {BRAND} extension is optional. When you choose an application, it gets that one application&apos;s details and your resume from your signed-in {BRAND} page, opens the employer&apos;s form and fills it in. It runs only on {BRAND} and on Greenhouse, Lever and Ashby pages, and does nothing on those unless you opened the form from {BRAND}. It does not press Submit, read other sites, or collect your browsing. Your details stay in the browser&apos;s memory and are cleared when you send the form or close its tab. It tells {BRAND} only that the employer confirmed the application, and the address of that page.</p>

      <h2>Cookies and browser storage</h2>
      <p>We use only the cookies needed to keep you signed in. There are no advertising or analytics cookies. Your browser also remembers your light or dark theme and any unsaved resume draft on your own device.</p>

      <h2>How long we keep it</h2>
      <p>We keep your data while your account is open. Job postings are removed after they close. When you delete your account, your resume file, form pictures, profile, preferences, matches and application history are deleted straight away. Applications already sent stay with the employers you sent them to.</p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>See and change your resume and details on the Profile page at any time.</li>
        <li>Switch auto apply or job alerts off at any time.</li>
        <li>Delete your account and all of your data from the Profile page.</li>
        <li>Ask us a question, or ask for a copy or correction of your data, at <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
      </ul>

      <h2>Security</h2>
      <p>Data is sent over HTTPS. Each account can only read its own rows and files, enforced in the database itself. Resume files are kept in private storage and shown to you through short-lived links. A small number of {BRAND} operators can look into an account to fix a problem; opening someone&apos;s resume requires a stated reason and is logged.</p>

      <h2>Changes</h2>
      <p>If we change this policy in a way that matters, we will tell you by email or in the app before the change takes effect.</p>
    </LegalPage>
  );
}
