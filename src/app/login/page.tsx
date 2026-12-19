'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type Mode = 'signin' | 'signup' | 'magic';

/**
 * Email and password by default.
 *
 * Magic links were the original flow and were a poor fit: Supabase's built-in
 * SMTP is rate limited to a handful of messages an hour, so a few sign-in
 * attempts lock you out, and every session costs a round trip through an inbox.
 * Password is kept as the primary path and the magic link stays available for
 * anyone who would rather not have another password.
 */
export default function Login() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const supabase = createClient();

    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim().toLowerCase(),
          options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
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
        // With email confirmation on, there is no session yet and the user
        // must click a link. With it off, Supabase returns a session and we
        // can go straight in.
        if (!data.session) {
          setSent(true);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
      }

      router.push('/dashboard');
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      setError(
        /rate limit/i.test(msg)
          ? 'Too many emails sent. Use a password instead — it has no limit.'
          : /invalid login/i.test(msg)
            ? 'That email and password do not match an account.'
            : msg
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="center">
        <div className="auth">
          <div className="brand" style={{ marginBottom: 18 }}><span className="mark">S</span> Shortlist</div>
          <h1>Check your email</h1>
          <p className="k">
            We sent a link to <strong>{email}</strong>. It expires in an hour.
          </p>
          <button className="btn b-out wide" onClick={() => { setSent(false); setMode('signin'); }}>
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="center">
      <div className="auth">
        <Link href="/" style={{ textDecoration: 'none' }}>
          <div className="brand" style={{ marginBottom: 18 }}><span className="mark">S</span> Shortlist</div>
        </Link>

        <h1>{mode === 'signup' ? 'Create your account' : 'Sign in'}</h1>
        <p className="k">
          {mode === 'signup'
            ? 'Free. 25 applications to start.'
            : mode === 'magic'
              ? 'We email you a link. Limited to a few per hour.'
              : 'Welcome back.'}
        </p>

        {error && <div className="msg err">{error}</div>}

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email" type="email" required autoComplete="email" autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          {mode !== 'magic' && (
            <div className="field">
              <label htmlFor="password">Password</label>
              <input
                id="password" type="password" required minLength={8}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'At least 8 characters' : ''}
              />
              {mode === 'signup' && <p className="hint">At least 8 characters.</p>}
            </div>
          )}

          <button className="btn b-acc wide" type="submit" disabled={busy}>
            {busy
              ? 'Working…'
              : mode === 'signup' ? 'Create account'
              : mode === 'magic' ? 'Email me a link'
              : 'Sign in'}
          </button>
        </form>

        <div style={{ marginTop: 16, fontSize: 13, color: 'var(--mute)', lineHeight: 1.9 }}>
          {mode === 'signin' && (
            <>
              <div>
                No account?{' '}
                <button className="linkish" onClick={() => { setMode('signup'); setError(''); }}>Create one</button>
              </div>
              <div>
                Prefer no password?{' '}
                <button className="linkish" onClick={() => { setMode('magic'); setError(''); }}>Email me a link</button>
              </div>
            </>
          )}
          {mode === 'signup' && (
            <div>
              Already have an account?{' '}
              <button className="linkish" onClick={() => { setMode('signin'); setError(''); }}>Sign in</button>
            </div>
          )}
          {mode === 'magic' && (
            <div>
              <button className="linkish" onClick={() => { setMode('signin'); setError(''); }}>Use a password instead</button>
            </div>
          )}
        </div>

        <p className="hint" style={{ marginTop: 16 }}>
          By signing in you agree that Shortlist may submit applications on your behalf,
          using only experience already present in the résumé you give it.
        </p>
      </div>
    </div>
  );
}
