'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ApiError } from '@/lib/api';
import { portalApi, usePortal } from '@/lib/portal';
import { Icon } from '@/lib/icons';
import { PasswordInput } from '@/components/site/site-ui';

const input: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: 11,
  border: '1px solid var(--line)',
  background: 'var(--surface2)',
  color: 'var(--text)',
  fontSize: 14,
  fontFamily: 'inherit',
  outline: 'none',
};
const label: React.CSSProperties = {
  fontSize: 10.5,
  fontWeight: 700,
  letterSpacing: '.08em',
  textTransform: 'uppercase',
  color: 'var(--text3)',
  marginBottom: 6,
  display: 'block',
};

export default function KhataLoginPage() {
  const router = useRouter();
  const { grower, loading, signIn } = usePortal();

  // Ek hi safha do kaam karta hai: login, aur bhoola hua password. Alag safha
  // banane se grower ko wapas aana parta, aur wapas aa kar wo phir wohi
  // password bhoola hua hota hai.
  const [mode, setMode] = useState<'login' | 'forgot' | 'reset'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && grower) router.replace('/khata');
  }, [grower, loading, router]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await fn();
    } catch (e) {
      setErr(
        e instanceof ApiError ? e.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'login') {
      return run(async () => {
        await signIn(email.trim(), password);
        router.replace('/khata');
      });
    }
    if (mode === 'forgot') {
      return run(async () => {
        await portalApi.post('/password/forgot', { email: email.trim() });
        setMode('reset');
        // Jaan boojh kar ye nahi likha ke "code bheja gaya" — server bhi ye
        // nahi batata ke ye email darj hai ya nahi. Warna koi bhi is safhe se
        // pata kar leta ke kaun sa email dukaan ke record mein hai.
        setMsg(
          'If that email is registered, a 6-digit code has been sent to it. It expires in 5 minutes.',
        );
      });
    }
    return run(async () => {
      await portalApi.post('/password/reset', {
        email: email.trim(),
        otp: otp.trim(),
        password,
      });
      setMode('login');
      setPassword('');
      setOtp('');
      setMsg('Your password has been changed. Please sign in.');
    });
  };

  return (
    <div
      className="site-hero-bg"
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: '28px 18px',
      }}
    >
      <div style={{ width: '100%', maxWidth: 400 }}>
        <div style={{ textAlign: 'center', marginBottom: 20, color: '#eaf6ee' }}>
          <div
            style={{
              fontSize: 'clamp(21px,5vw,26px)',
              fontWeight: 700,
              color: '#fff',
            }}
          >
            Your Khata
          </div>
          <p style={{ fontSize: 13, color: '#c9e4d3', margin: '7px 0 0' }}>
            A.D &amp; Sons Traders — sign in to see your own account
          </p>
        </div>

        <form
          onSubmit={submit}
          style={{
            background: 'var(--surface)',
            borderRadius: 22,
            border: '1px solid var(--line)',
            boxShadow: '0 30px 70px -30px rgba(6,30,20,.7)',
            padding: 24,
            color: 'var(--text)',
          }}
        >
          <div style={{ marginBottom: 13 }}>
            <label style={label}>Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              autoComplete="username"
              style={input}
            />
          </div>

          {mode === 'reset' && (
            <div style={{ marginBottom: 13 }}>
              <label style={label}>6-digit code</label>
              <input
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                style={{ ...input, letterSpacing: '.3em', textAlign: 'center' }}
              />
            </div>
          )}

          {mode !== 'forgot' && (
            <div style={{ marginBottom: 16 }}>
              <label style={label}>
                {mode === 'reset' ? 'New password' : 'Password'}
              </label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="••••••••"
                autoComplete={
                  mode === 'reset' ? 'new-password' : 'current-password'
                }
              />
            </div>
          )}

          {err && (
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--danger)',
                background: 'var(--danger-100)',
                border: '1px solid var(--danger)',
                borderRadius: 11,
                padding: '9px 12px',
                marginBottom: 14,
              }}
            >
              {err}
            </div>
          )}
          {msg && (
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--green-700)',
                background: 'var(--green-100)',
                borderRadius: 11,
                padding: '9px 12px',
                marginBottom: 14,
                lineHeight: 1.55,
              }}
            >
              {msg}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            style={{
              width: '100%',
              padding: 12,
              borderRadius: 12,
              border: 'none',
              background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
              color: '#fff',
              fontWeight: 700,
              fontSize: 14,
              fontFamily: 'inherit',
              cursor: busy ? 'default' : 'pointer',
              opacity: busy ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
            }}
          >
            {busy
              ? 'Please wait…'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'forgot'
                  ? 'Send code'
                  : 'Change password'}
            {!busy && <Icon name="right" size={16} />}
          </button>

          <div style={{ textAlign: 'center', marginTop: 13 }}>
            <button
              type="button"
              onClick={() => {
                setErr('');
                setMsg('');
                setMode(mode === 'login' ? 'forgot' : 'login');
              }}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                fontFamily: 'inherit',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--green-600)',
              }}
            >
              {mode === 'login' ? 'Forgot password?' : 'Back to sign in'}
            </button>
          </div>
        </form>

        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <Link
            href="/"
            style={{
              fontSize: 12.5,
              fontWeight: 600,
              color: '#c9e4d3',
              textDecoration: 'none',
            }}
          >
            ← Back to the website
          </Link>
        </div>
      </div>
    </div>
  );
}
