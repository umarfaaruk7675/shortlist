'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, CircleCheck, Eye, EyeOff, MailCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { safeNext as toSafePath } from '@/lib/safe-next';
import { Logo, Wordmark } from '@/components/Brand';
import { EASE, Rise } from '@/components/motion';

type Mode = 'signin' | 'signup' | 'magic';

/** Messages for the ?error= codes that /auth/callback redirects back with. */
const LINK_ERRORS: Record<string, string> = {
  missing_code: 'That sign-in link was incomplete. Request a new one below.',
  invalid_link: 'That sign-in link has expired or was already used. Request a new one below.',
  signout_failed: 'We could not sign you out just now. Try again, or clear this site\'s cookies.',
};

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-3.1-.4-4.6H24v9.1h12.4c-.5 2.9-2.2 5.3-4.7 7l7.6 5.9c4.4-4.1 6.8-10.1 6.8-17.4z" />
      <path fill="#FBBC05" d="M10.3 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.5 10.8l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.8 2.3-8.3 2.3-6.4 0-11.8-3.7-13.7-9.8l-7.8 6.1C6.4 42.6 14.6 48 24 48z" />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next') ?? '/dashboard';
  const initialMode: Mode = params.get('mode') === 'signup' ? 'signup' : 'signin';

  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState(() => {
    const code = params.get('error') ?? '';
    return Object.hasOwn(LINK_ERRORS, code) ? LINK_ERRORS[code as keyof typeof LINK_ERRORS] : '';
  });
  const [sent, setSent] = useState(false);
  const [showPw, setShowPw] = useState(false);

  /** Only same-site paths, so a crafted ?next= cannot bounce a fresh session offsite. */
  const safeNext = toSafePath(next);

  function switchTo(m: Mode) {
    setMode(m);
    setError('');
  }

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
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed';
      setError(/provider is not enabled/i.test(msg)
        ? 'Google sign-in is not switched on yet. Use email and password below.'
        : msg);
      setGoogleBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const supabase = createClient();
    const addr = email.trim().toLowerCase();

    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: addr,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
        });
        if (error) throw error;
        setSent(true);
        return;
      }

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: addr,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}` },
        });
        if (error) throw error;
        if (!data.session) { setSent(true); return; }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: addr, password });
        if (error) throw error;
      }

      router.push(safeNext);
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Something went wrong';
      setError(
        /rate limit/i.test(msg) ? 'Too many emails sent. Use a password instead, it has no limit.'
        : /invalid login/i.test(msg) ? 'That email and password do not match an account.'
        : /already registered/i.test(msg) ? 'That email already has an account. Sign in instead.'
        : /email not confirmed/i.test(msg) ? 'Confirm your email first. Check your inbox for the link.'
        : msg
      );
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <motion.div className="auth-box" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4, ease: EASE }}>
        <div className="empty-icon" style={{ marginBottom: 18 }}><MailCheck /></div>
        <h1>Check your email</h1>
        <p className="sub">We sent a link to <strong>{email}</strong>. It expires in an hour.</p>
        <button className="btn btn-ghost" onClick={() => { setSent(false); switchTo('signin'); }}>Back to sign in</button>
      </motion.div>
    );
  }

  return (
    <div className="auth-box">
      <AnimatePresence mode="wait">
        <motion.div
          key={mode}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: EASE }}
        >
          <h1>{mode === 'signup' ? 'Create your account' : mode === 'magic' ? 'Sign in with a link' : 'Welcome back'}</h1>
          <p className="sub">
            {mode === 'signup' ? 'Start with 25 free applications. No card required.'
              : mode === 'magic' ? 'We will email you a one-time sign-in link.'
              : 'Sign in to see your latest matches.'}
          </p>
        </motion.div>
      </AnimatePresence>

      <AnimatePresence>
        {error && (
          <motion.div
            className="msg msg-err"
            role="alert"
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: 'auto', marginBottom: 16 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
          >
            {error}
          </motion.div>
        )}
      </AnimatePresence>

      <button className="btn btn-ghost btn-block btn-lg google" onClick={withGoogle} disabled={googleBusy} type="button">
        <GoogleMark />
        {googleBusy ? 'Opening Google…' : 'Continue with Google'}
      </button>

      <div className="auth-or">or with email</div>

      <form onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="email">Email</label>
          <input
            id="email" className="input" type="email" required autoComplete="email"
            value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com"
          />
        </div>

        <AnimatePresence initial={false}>
          {mode !== 'magic' && (
            <motion.div
              key="pw"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.25, ease: EASE }}
              style={{ overflow: 'hidden' }}
            >
              <div className="field">
                <label className="label" htmlFor="password">Password</label>
                <div className="pw">
                  <input
                    id="password" className="input" type={showPw ? 'text' : 'password'} required minLength={8}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 8 characters' : '••••••••'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showPw}
                    aria-controls="password"
                  >
                    {showPw ? <EyeOff /> : <Eye />}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <span className="spin" /> : mode === 'signup' ? 'Create account' : mode === 'magic' ? 'Email me a link' : 'Continue'}
          {!busy && <ArrowRight className="arrow" />}
        </button>
      </form>

      <div className="auth-alt">
        {mode === 'signin' && (
          <>
            <p>No account? <button className="link" onClick={() => switchTo('signup')}>Create one</button></p>
            <p>Prefer no password? <button className="link" onClick={() => switchTo('magic')}>Email me a link</button></p>
          </>
        )}
        {mode === 'signup' && (
          <p>Already have an account? <button className="link" onClick={() => switchTo('signin')}>Sign in</button></p>
        )}
        {mode === 'magic' && (
          <p><button className="link" onClick={() => switchTo('signin')}>Use a password instead</button></p>
        )}
      </div>

      <p className="auth-fine">
        By continuing you agree that, when you turn on Auto apply, Shortliz may submit applications
        on your behalf, including accepting employers&apos; standard privacy notices, using only
        experience already present in the resume you give it. See the{' '}
        <a href="/terms">terms of use</a> and <a href="/privacy">privacy policy</a>.
      </p>
    </div>
  );
}

export default function Login() {
  return (
    <div className="auth">
      <aside className="auth-art">
        <Link href="/" className="brandlink"><Logo size={22} /><Wordmark /></Link>
        <div className="auth-copy">
          <Rise><div className="kicker">Built by someone who needed it</div></Rise>
          <Rise delay={0.08}><h2>Be first to every job that <em>actually</em> fits you.</h2></Rise>
          <Rise delay={0.16}>
            <ul className="auth-list">
              <li><CircleCheck />Scores every new role against your real experience, and shows why</li>
              <li><CircleCheck />Rewords your resume for each job without claiming a skill you don&apos;t have</li>
              <li><CircleCheck />Holds anything it can&apos;t answer honestly instead of guessing</li>
            </ul>
          </Rise>
        </div>
        <p className="auth-foot">Jobs come straight from employers&apos; own career pages.</p>
      </aside>

      <main className="auth-main">
        <Rise y={12} style={{ width: '100%', display: 'grid', placeItems: 'center' }}>
          <Suspense fallback={<div className="auth-box"><span className="spin" /></div>}>
            <LoginForm />
          </Suspense>
        </Rise>
      </main>
    </div>
  );
}
