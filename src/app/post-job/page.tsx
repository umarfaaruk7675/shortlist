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
          <h1>Post a job for free</h1>
          <p>{BRAND} compares it with every candidate&apos;s resume and shows it only to people who fit. You verify it with your work email.</p>
        </div>
        <PostJobForm />
      </main>
    </div>
  );
}
