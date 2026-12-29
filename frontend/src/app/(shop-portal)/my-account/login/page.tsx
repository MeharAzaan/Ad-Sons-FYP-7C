'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { useShopPortal } from '@/lib/shop-portal';

/**
 * Customer ka apna login.
 *
 * Jaan boojh kar bilkul saada: ek email, ek password, ek button. Jo banda ye
 * safha kholta hai wo hisaab kitaab ka aadi nahi — wo apna baqaya dekhne aaya
 * hai. Har zyada cheez us ke aur us ke jawab ke darmiyan aati hai.
 */
export default function ShopLoginPage() {
  const { me, loading, signIn } = useShopPortal();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Pehle se login hai to seedha khate par — dobara password poochna bekaar
  useEffect(() => {
    if (!loading && me) router.replace('/my-account');
  }, [loading, me, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      /*
       * Password ke aage peeche ki jagah kaat di jati hai.
       *
       * Phone ka keyboard aakhir mein aksar ek jagah laga deta hai, aur
       * copy-paste karne par bhi wo saath aa jati hai. Nazar aati nahi, aur
       * login rok deti hai — banda samajhta hai ke password hi ghalat hai.
       */
      await signIn(email.trim(), password.trim());
      router.replace('/my-account');
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        padding: 20,
        background: 'var(--bg, #f6f8f4)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 380 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div
            style={{
              width: 54, height: 54, margin: '0 auto 12px', borderRadius: 16,
              display: 'grid', placeItems: 'center',
              background: 'var(--green-700, #15643f)', color: '#fff',
              fontSize: 22, fontWeight: 800,
            }}
          >
            AD
          </div>
          <h1 style={{ fontSize: 21, fontWeight: 700, margin: 0 }}>Your account</h1>
          <p style={{ fontSize: 13.5, color: 'var(--text2)', margin: '6px 0 0', lineHeight: 1.55 }}>
            See what you have bought and what is still owed — any time.
          </p>
        </div>

        <form
          onSubmit={submit}
          style={{
            background: 'var(--surface, #fff)',
            border: '1px solid var(--line, #e4e7e2)',
            borderRadius: 18,
            padding: 20,
          }}
        >
          {err && (
            <div
              style={{
                background: 'var(--danger-100, #fdeceb)', color: 'var(--danger, #bf3b2b)',
                borderRadius: 11, padding: '10px 13px', fontSize: 13,
                fontWeight: 600, marginBottom: 15, lineHeight: 1.5,
              }}
            >
              {err}
            </div>
          )}

          <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text2)' }}>
            Email
          </label>
          <input
            type="email"
            required
            autoFocus
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@gmail.com"
            style={inputStyle}
          />

          <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text2)', marginTop: 14, display: 'block' }}>
            Password
          </label>
          <div style={{ position: 'relative' }}>
            <input
              type={show ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ ...inputStyle, paddingRight: 62 }}
            />
            {/*
              Password dekhne ka rasta.

              Phone par likhte waqt harf nazar na aayen to ghalti par ghalti
              hoti hai, aur banda teesri koshish ke baad chhorh deta hai.
            */}
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              style={{
                position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                border: 'none', background: 'transparent', cursor: 'pointer',
                fontSize: 12, fontWeight: 700, color: 'var(--text3)', padding: 6,
                fontFamily: 'inherit',
              }}
            >
              {show ? 'Hide' : 'Show'}
            </button>
          </div>

          <button
            type="submit"
            disabled={busy}
            style={{
              width: '100%', marginTop: 18, padding: '12px 16px', borderRadius: 12,
              border: 'none', cursor: busy ? 'wait' : 'pointer',
              background: 'var(--green-700, #15643f)', color: '#fff',
              fontSize: 14.5, fontWeight: 700, fontFamily: 'inherit',
            }}
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <p style={{ fontSize: 12, color: 'var(--text3)', marginTop: 15, marginBottom: 0, lineHeight: 1.6, textAlign: 'center' }}>
            Forgot your password? Ask the shop — they can set it again for you.
          </p>
        </form>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  marginTop: 6,
  padding: '11px 13px',
  borderRadius: 11,
  border: '1px solid var(--line, #e4e7e2)',
  background: 'var(--surface2, #fafbf9)',
  fontSize: 15,
  fontFamily: 'inherit',
  outline: 'none',
};
