import Link from 'next/link';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { LogOut } from 'lucide-react';
import { createClient, getUser } from '@/lib/supabase/server';
import { refreshIfDue } from '@/lib/worker-start';
import { Brand } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { NotificationBell } from '@/components/NotificationBell';
import { latestNotes } from '@/lib/notifications';
import { DashNav } from '@/components/DashNav';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const user = await getUser();
  // The proxy already redirects, but a layout that renders user data must
  // never depend on that alone.
  if (!user) redirect('/login');

  const [{ data: prefs }, notes, { data: resume }] = await Promise.all([
    supabase.from('user_preferences').select('onboarded_at').eq('user_id', user.id).maybeSingle(),
    latestNotes(supabase, user.id),
    supabase.from('resumes').select('storage_path').eq('user_id', user.id).eq('is_default', true).maybeSingle(),
  ]);

  // A half-set-up account has nothing to show, so send it to setup first.
  if (!prefs?.onboarded_at) redirect('/onboarding');

  after(refreshIfDue);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <Link href="/dashboard" aria-label="Dashboard home"><Brand /></Link>
          <DashNav />
          <div className="topbar-right">
            <NotificationBell initial={notes} ownPdf={!!resume?.storage_path?.endsWith('.pdf')} />
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button className="btn btn-quiet btn-sm" type="submit" title="Sign out" aria-label="Sign out"><LogOut /><span>Sign out</span></button>
            </form>
          </div>
        </div>
      </header>
      <main className="main v2">{children}</main>
      <DashNav variant="bottom" />
    </div>
  );
}
