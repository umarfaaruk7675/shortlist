import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Brand } from '@/components/Brand';
import { DashNav } from '@/components/DashNav';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Middleware already redirects, but a layout that renders user data must
  // never depend on middleware alone having run.
  if (!user) redirect('/login');

  const { data: prefs } = await supabase
    .from('user_preferences')
    .select('onboarded_at, daily_cap')
    .eq('user_id', user.id)
    .maybeSingle();

  // A half-set-up account has nothing to show, so send it to setup first.
  if (!prefs?.onboarded_at) redirect('/onboarding');

  const since = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();
  const { count: todayCount } = await supabase
    .from('applications')
    .select('*', { count: 'exact', head: true })
    .eq('status', 'submitted')
    .gte('submitted_at', since);

  const cap = prefs.daily_cap ?? 20;
  const left = Math.max(0, cap - (todayCount ?? 0));

  return (
    <div className="shell">
      <header className="topnav">
        <div className="topnav-in">
          <Link href="/" className="topnav-brand"><Brand /></Link>
          <DashNav />
          <div className="topnav-right">
            <span className="quota" title="Applications left in today's cap">{left} left today</span>
            <form action="/auth/signout" method="post">
              <button className="mini" type="submit">Sign out</button>
            </form>
          </div>
        </div>
      </header>
      <main className="shell-main">{children}</main>
    </div>
  );
}
