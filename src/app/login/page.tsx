'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type Mode = 'signin' | 'signup' | 'magic';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') ?? '/dashboard';

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  /** Only same-site paths, so a crafted ?next= cannot bounce a fresh session offsite. */
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';

  async function withGoogle() {
    setGoogleBusy(true);
    setError('');
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
      });
      if (error) throw error;
      // On success the browser is redirected to Google; nothing below runs.
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      setError(
        /provider is not enabled/i.test(msg)
          ? 'Google sign-in is not switched on for this project yet. Use email and password below.'
          : msg
      );
      setGoogleBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const supabase = createClient();

    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
        });
        if (error) throw error;
        setSent(true);
        return;
      }

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
        if (!data.session) { setSent(true); return; }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
      }

      router.push(safeNext);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      setError(
        /rate limit/i.test(msg) ? 'Too many emails sent. Use a password instead — it has no limit.'
        : /invalid login/i.test(msg) ? 'That email and password do not match an account.'
        : /already registered/i.test(msg) ? 'That email already has an account. Sign in instead.'
        : msg
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="authbox">
        <h1>Check your email</h1>
        <p className="authsub">We sent a link to <strong>{email}</strong>. It expires in an hour.</p>
        <button className="btn-pill ghost" onClick={() => { setSent(false); setMode('signin'); }}>
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <div className="authbox">
      <h1>{mode === 'signup' ? 'Create your account' : 'Welcome to Shortlist'}</h1>
      <p className="authsub">Start with 25 free applications. No card required.</p>

      {error && <div className="msg err">{error}</div>}

      <button className="btn-pill google" onClick={withGoogle} disabled={googleBusy} type="button">
        <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z"/>
          <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.7 7l7.6 5.9c4.4-4.1 6.8-10.1 6.8-17.4z"/>
          <path fill="#FBBC05" d="M10.3 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.5 10.8l7.8-6.1z"/>
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.4 0-11.8-3.7-13.7-9.8l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/>
        </svg>
        {googleBusy ? 'Opening Google…' : 'Continue with Google'}
      </button>

      <div className="authdiv"><span>Or continue with email</span></div>

      <form onSubmit={submit}>
        <div className="field-line">
          <label htmlFor="email">Email address</label>
          <input
            id="email" type="email" required autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </div>

        {mode !== 'magic' && (
          <div className="field-line">
            <label htmlFor="password">Password</label>
            <input
              id="password" type="password" required minLength={8}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
            />
          </div>
        )}

        <button className="btn-pill solid" type="submit" disabled={busy}>
          {busy ? 'Working…'
            : mode === 'signup' ? 'Create account'
            : mode === 'magic' ? 'Email me a link'
            : 'Continue'}
          {!busy && <span aria-hidden="true"> ›</span>}
        </button>
      </form>

      <div className="authalt">
        {mode === 'signin' && (
          <>
            <p>No account? <button className="linkish" onClick={() => { setMode('signup'); setError(''); }}>Create one</button></p>
            <p>Prefer no password? <button className="linkish" onClick={() => { setMode('magic'); setError(''); }}>Email me a link</button></p>
          </>
        )}
        {mode === 'signup' && (
          <p>Already have an account? <button className="linkish" onClick={() => { setMode('signin'); setError(''); }}>Sign in</button></p>
        )}
        {mode === 'magic' && (
          <p><button className="linkish" onClick={() => { setMode('signin'); setError(''); }}>Use a password instead</button></p>
        )}
      </div>

      <p className="authfine">
        By continuing you agree that Shortlist may submit applications on your behalf,
        using only experience already present in the résumé you give it.
      </p>
    </div>
  );
}

export default function Login() {
  return (
    <div className="split">
      <aside className="split-left">
        <Link href="/" className="split-brand"><span className="mark">S</span> Shortlist</Link>
        <div className="split-copy">
          <p className="split-eyebrow">Built by someone who needed it</p>
          <h2>Be first to every job<br />that <em>actually</em> fits you.</h2>
          <p className="split-lede">
            Most tools match on job titles and fire off hundreds of identical applications.
            Shortlist reads the posting properly, then does three things well:
          </p>
          <ul className="split-list">
            <li>Scores every new role against your real experience, and shows its reasoning</li>
            <li>Rewrites your résumé for each job — without ever claiming a skill you don&apos;t have</li>
            <li>Holds anything it can&apos;t answer honestly, instead of guessing in your name</li>
          </ul>
        </div>
        <p className="split-foot">Reading public job-board APIs from employers&apos; own career pages.</p>
      </aside>

      <main className="split-right">
        <Suspense fallback={<div className="authbox"><h1>Loading…</h1></div>}>
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
