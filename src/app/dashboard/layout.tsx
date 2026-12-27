import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LogOut } from 'lucide-react';
import { createClient, getUser } from '@/lib/supabase/server';
import { Brand } from '@/components/Brand';
import { ThemeToggle } from '@/components/ThemeToggle';
import { DashNav } from '@/components/DashNav';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const user = await getUser();
  // The proxy already redirects, but a layout that renders user data must
  // never depend on that alone.
  if (!user) redirect('/login');

  // Both reads at once: each is a round trip to the database.
  // Same rule as queueEligible: the day starts at midnight UTC, and waiting or
  // running applications already hold a slot.
  const since = new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString();
  const [{ data: prefs }, { count: todayCount }, { count: waiting }] = await Promise.all([
    supabase.from('user_preferences').select('onboarded_at, daily_cap').eq('user_id', user.id).maybeSingle(),
    supabase.from('applications').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).eq('status', 'submitted').gte('submitted_at', since),
    supabase.from('applications').select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).in('status', ['queued', 'running']),
  ]);

  // A half-set-up account has nothing to show, so send it to setup first.
  if (!prefs?.onboarded_at) redirect('/onboarding');

  const cap = prefs.daily_cap ?? 20;
  const left = Math.max(0, cap - (todayCount ?? 0) - (waiting ?? 0));

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-in">
          <Link href="/dashboard" aria-label="Dashboard home"><Brand /></Link>
          <DashNav />
          <div className="topbar-right">
            <span className="quota" title="Applications left in today's cap"><i />{left} left today</span>
            <ThemeToggle />
            <form action="/auth/signout" method="post">
              <button className="btn btn-quiet btn-sm" type="submit" title="Sign out"><LogOut /> Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="main">{children}</main>
      <DashNav variant="bottom" />
    </div>
  );
}
