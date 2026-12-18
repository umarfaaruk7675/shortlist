'use client';

import { useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';

export default function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    setMessage('');
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) throw error;
      setState('sent');
    } catch (err) {
      setState('error');
      setMessage(err instanceof Error ? err.message : 'Could not send the link. Try again.');
    }
  }

  return (
    <div className="center">
      <div className="auth">
        <div style={{ marginBottom: 18 }}>
          <Link href="/" style={{ textDecoration: 'none' }}>
            <div className="brand"><span className="mark">S</span> Shortlist</div>
          </Link>
        </div>

        {state === 'sent' ? (
          <>
            <h1>Check your email</h1>
            <p className="k">
              We sent a sign-in link to <strong>{email}</strong>. It expires in an hour.
            </p>
            <button className="btn b-out wide" onClick={() => setState('idle')}>
              Use a different address
            </button>
          </>
        ) : (
          <>
            <h1>Sign in</h1>
            <p className="k">No password. We email you a link.</p>
            {state === 'error' && <div className="msg err">{message}</div>}
            <form onSubmit={submit}>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email" type="email" required autoComplete="email" autoFocus
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <button className="btn b-acc wide" type="submit" disabled={state === 'sending'}>
                {state === 'sending' ? 'Sending…' : 'Email me a link'}
              </button>
            </form>
            <p className="hint" style={{ marginTop: 14 }}>
              By signing in you agree that Shortlist may submit applications on your behalf,
              using only experience already present in the résumé you give it.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
