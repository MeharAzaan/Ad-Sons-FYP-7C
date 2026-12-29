'use client';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { PasswordInput } from '@/components/site/site-ui';
import { VerificationAnimation } from '@/components/VerificationAnimation';

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: 12,
  border: '1px solid var(--line)',
  background: 'var(--surface2)',
  color: 'var(--text)',
  fontSize: 14,
  fontFamily: 'inherit',
  outline: 'none',
};
const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: '.08em',
  textTransform: 'uppercase',
  color: 'var(--text3)',
  marginBottom: 7,
  display: 'block',
};
const btnStyle: React.CSSProperties = {
  width: '100%',
  padding: 13,
  borderRadius: 12,
  border: 'none',
  background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
  color: '#fff',
  fontWeight: 700,
  fontSize: 14,
  fontFamily: 'inherit',
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
};

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'otp' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  // Animation ko asal haalat batane ke liye — jaanch, kamyabi ya nakami
  const [vstate, setVstate] = useState<'idle' | 'verifying' | 'success' | 'error'>('idle');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0); // seconds remaining for OTP

  useEffect(() => {
    if (step !== 'otp' && step !== 'reset') return;
    if (left <= 0) return;
    const t = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [step, left]);

  const mmss = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;

  const sendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setErr(''); setInfo('');
    try {
      const res = await api.post<{ sent: boolean }>('/auth/forgot-password', { email: email.trim() });
      setStep('otp');
      setLeft(300);
      setInfo(res.sent ? `OTP ${email.trim()} par bhej diya gaya hai.` : 'The code is shown in the server console because email is not configured.');
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'Something went wrong');
    } finally { setBusy(false); }
  };

  const verify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true); setErr(''); setVstate('verifying');
    try {
      await api.post('/auth/verify-otp', { email: email.trim(), otp: otp.trim() });
      setVstate('success');
      // Lakeer ko poora hone ka lamha do, phir agli screen
      await new Promise((r) => setTimeout(r, 750));
      setStep('reset');
      setInfo('Code verified — you can now set a new password.');
    } catch (e2) {
      setVstate('error');
      setErr(e2 instanceof ApiError ? e2.message : 'Code verification failed');
    } finally { setBusy(false); }
  };

  const reset = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (pw.length < 6) { setErr('Password must be at least 6 characters'); return; }
    if (pw !== pw2) { setErr('The confirmation password does not match.'); return; }
    setBusy(true); setErr('');
    try {
      await api.post('/auth/reset-password', { email: email.trim(), otp: otp.trim(), newPassword: pw });
      setStep('done');
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'Password reset failed');
    } finally { setBusy(false); }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
      <div
        style={{
          width: 'min(420px, 94vw)',
          background: 'var(--glass)',
          backdropFilter: 'blur(18px) saturate(1.4)',
          WebkitBackdropFilter: 'blur(18px) saturate(1.4)',
          border: '1px solid var(--glass-bd)',
          borderRadius: 22,
          boxShadow: 'var(--shadow)',
          padding: 30,
          animation: 'agpUp .4s cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
          <div style={{ width: 48, height: 48, borderRadius: 14, display: 'grid', placeItems: 'center', background: 'linear-gradient(150deg,var(--green-600),var(--green-900))', color: 'var(--gold-300)', boxShadow: '0 8px 18px -8px rgba(21,100,63,.6)' }}>
            <Icon name="shield" size={24} />
          </div>
          <div>
            <div className="agp-fz" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1 }}>Reset Password</div>
            <div style={{ fontSize: 10.5, letterSpacing: '.16em', textTransform: 'uppercase', color: 'var(--text3)', marginTop: 4 }}>A.D &amp; Sons Traders</div>
          </div>
        </div>

        {step === 'done' ? (
          <div style={{ textAlign: 'center', padding: '10px 0' }}>
            <div style={{ width: 56, height: 56, borderRadius: 16, display: 'grid', placeItems: 'center', margin: '0 auto 14px', color: 'var(--green-600)', background: 'var(--green-100)' }}><Icon name="check" size={28} /></div>
            <h1 className="agp-fz" style={{ fontSize: 19, fontWeight: 700, margin: '0 0 6px' }}>Password updated</h1>
            <p style={{ fontSize: 13, color: 'var(--text2)', margin: '0 0 18px' }}>You can now sign in with your new password.</p>
            <button style={btnStyle} onClick={() => router.push('/login')}>Go to sign in <Icon name="right" size={16} /></button>
          </div>
        ) : (
          <>
            <h1 className="agp-fz" style={{ margin: '0 0 4px', fontSize: 20, fontWeight: 600 }}>
              {step === 'email' ? 'Forgot password?' : step === 'otp' ? 'Verify Code' : 'New password'}
            </h1>
            <p style={{ margin: '0 0 20px', fontSize: 13, color: 'var(--text2)' }}>
              {step === 'email' ? 'Enter your email address and we will send you a code.'
                : step === 'otp' ? `Email par bheja gaya 6-digit code likhein. Code ${mmss} mein expire hoga.`
                : 'Choose your new password.'}
            </p>

            {info && (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--green-700)', background: 'var(--green-100)', borderRadius: 11, padding: '9px 12px', marginBottom: 14 }}>{info}</div>
            )}
            {err && (
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', border: '1px solid var(--danger)', borderRadius: 11, padding: '9px 12px', marginBottom: 14 }}>{err}</div>
            )}

            {step === 'email' && (
              <form onSubmit={sendOtp}>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Email</label>
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" style={inputStyle} />
                </div>
                <button type="submit" disabled={busy} style={{ ...btnStyle, opacity: busy ? 0.7 : 1 }}>{busy ? 'Sending…' : 'Send Code'}{!busy && <Icon name="right" size={16} />}</button>
              </form>
            )}

            {step === 'otp' && (
              <form onSubmit={verify}>
                <div style={{ marginBottom: 18 }}>
                  <VerificationAnimation
                    value={otp}
                    onChange={(v) => { setOtp(v); if (vstate === 'error') setVstate('idle'); }}
                    status={vstate}
                    autoFocus
                    subtitle={`Email par bheja gaya 6-digit code likhein · ${mmss}`}
                    onComplete={() => verify()}
                    disabled={busy || left <= 0}
                  />
                </div>
                <button type="submit" disabled={busy || left <= 0} style={{ ...btnStyle, opacity: busy || left <= 0 ? 0.6 : 1 }}>{busy ? 'Verify…' : 'Verify OTP'}</button>
                <div style={{ textAlign: 'center', marginTop: 14 }}>
                  <button type="button" onClick={() => sendOtp()} disabled={busy} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, color: left <= 0 ? 'var(--green-600)' : 'var(--text3)' }}>
                    {left <= 0 ? 'Code expired — send a new one' : 'Resend code'}
                  </button>
                </div>
              </form>
            )}

            {step === 'reset' && (
              <form onSubmit={reset}>
                <div style={{ marginBottom: 14 }}>
                  <label style={labelStyle}>New Password</label>
                  <PasswordInput value={pw} onChange={setPw} placeholder="min 6 characters" autoComplete="new-password" />
                </div>
                <div style={{ marginBottom: 18 }}>
                  <label style={labelStyle}>Confirm Password</label>
                  <PasswordInput value={pw2} onChange={setPw2} placeholder="••••••••" autoComplete="new-password" />
                </div>
                <button type="submit" disabled={busy} style={{ ...btnStyle, opacity: busy ? 0.7 : 1 }}>{busy ? 'Saving…' : 'Set New Password'}</button>
              </form>
            )}

            <div style={{ textAlign: 'center', marginTop: 16 }}>
              <button type="button" onClick={() => router.push('/login')} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 600, color: 'var(--text3)' }}>← Back to Login</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
