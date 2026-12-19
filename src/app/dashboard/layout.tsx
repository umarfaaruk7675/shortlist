import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { Brand } from '@/components/Brand';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Middleware already redirects, but a layout that renders user data must
  // never depend on middleware alone having run.
  if (!user) redirect('/login');

  const [{ count: queued }, { count: held }, { count: sent }] = await Promise.all([
    supabase.from('applications').select('*', { count: 'exact', head: true }).eq('status', 'queued'),
    supabase.from('matches').select('*', { count: 'exact', head: true }).eq('status', 'held'),
    supabase.from('applications').select('*', { count: 'exact', head: true }).eq('status', 'submitted'),
  ]);

  return (
    <div className="app">
      <aside className="side">
        <Link href="/" style={{ textDecoration: 'none' }}><Brand /></Link>
        <div className="dl">Pipeline</div>
        <Link className="di" href="/dashboard"><b>Dashboard</b><span>Your matches</span></Link>
        <Link className="di" href="/dashboard/jobs"><b>Browse jobs</b><span>All open roles</span></Link>
        <Link className="di" href="/dashboard/applications"><b>Applications</b><span>{sent ?? 0} sent · {queued ?? 0} queued</span></Link>
        <div className="dl">You</div>
        <Link className="di" href="/dashboard/settings"><b>Résumé &amp; filters</b><span>{held ?? 0} held</span></Link>
        <div style={{ marginTop: 22, padding: '0 6px' }}>
          <form action="/auth/signout" method="post">
            <button className="mini" type="submit" style={{ width: '100%' }}>Sign out</button>
          </form>
        </div>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
