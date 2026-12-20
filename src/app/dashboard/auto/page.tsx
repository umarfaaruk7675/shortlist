import { redirect } from 'next/navigation';

/** Filters moved: job preferences live on Browse jobs, auto apply on Profile. */
export default function AutoApply() {
  redirect('/dashboard/settings#auto-apply');
}
