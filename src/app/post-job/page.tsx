import type { Metadata } from 'next';
import { SiteNav } from '@/components/SiteNav';
import { PostJobForm } from '@/components/PostJobForm';
import { BRAND } from '@/components/Brand';

export const metadata: Metadata = {
  title: `Post a job for free | ${BRAND}`,
  description: 'Hiring freshers or experienced people in India? Post the role free. Shortliz shows it to candidates whose resumes fit.',
};

export default function PostJob() {
  return (
    <div className="legal-wrap">
      <SiteNav />
      <main className="pj">
        <div className="pj-head">
          <span className="eyebrow">For employers</span>
          <h1>Post a job for free</h1>
          <p>Instead of sharing it in WhatsApp groups, post it once here. {BRAND} scores it against every candidate&apos;s resume and shows it only to people who fit. Verified with your work email, so candidates know it is genuine.</p>
        </div>
        <PostJobForm />
      </main>
    </div>
  );
}
