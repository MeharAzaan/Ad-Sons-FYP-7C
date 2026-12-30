'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/lib/icons';
import { useTheme } from '@/lib/theme';
import { initialsFor } from '@/lib/format';

/**
 * Grower ke hisse ka apna navbar.
 *
 * Dukaan wala `SiteNav` yahan nahi chal sakta: us mein "Sign In" ka button
 * aur marketing ke link hain, aur wo `useAuth` (staff ka session) dekhta hai —
 * grower ka login us ke liye hai hi nahi. Shakal wohi rakhi hai — sticky,
 * dhundhla shisha, wohi logo — taake safha bilkul usi website ka lage.
 */
export function PortalNav({
  name,
  code,
  email,
  onChangePassword,
  onSignOut,
}: {
  name: string;
  code: string;
  email: string;
  onChangePassword: () => void;
  onSignOut: () => void;
}) {
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Bahar click ho to menu band — mobile par ye sab se aam harkat hai.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  return (
    <header
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 50,
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '11px 16px',
        background: 'var(--glass)',
        backdropFilter: 'blur(18px) saturate(1.5)',
        WebkitBackdropFilter: 'blur(18px) saturate(1.5)',
        borderBottom: '1px solid var(--glass-bd)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flex: 1,
          minWidth: 0,
        }}
      >
        <div
          style={{
            background: '#fff',
            borderRadius: 11,
            padding: '5px 9px',
            border: '1px solid var(--line)',
            flex: 'none',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="A.D & Sons Traders"
            style={{ height: 28, width: 'auto', display: 'block' }}
          />
        </div>
        <div style={{ minWidth: 0 }}>
          <div
            className="agp-fz"
            style={{
              fontSize: 15,
              fontWeight: 700,
              lineHeight: 1,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            A.D &amp; Sons Traders
          </div>
          <div
            style={{
              fontSize: 9.5,
              letterSpacing: '.16em',
              textTransform: 'uppercase',
              color: 'var(--text3)',
              marginTop: 3,
            }}
          >
            My Khata
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={toggle}
        title={dark ? 'Light mode' : 'Dark mode'}
        style={{
          width: 36,
          height: 36,
          borderRadius: 11,
          border: '1px solid var(--line)',
          background: 'var(--surface)',
          color: 'var(--text2)',
          cursor: 'pointer',
          display: 'grid',
          placeItems: 'center',
          flex: 'none',
        }}
      >
        <Icon name={dark ? 'sun' : 'moon'} size={16} />
      </button>

      {/* Grower ka apna chip — naam, code aur nikalne ka raasta */}
      <div ref={box} style={{ position: 'relative', flex: 'none' }}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '5px 9px 5px 5px',
            borderRadius: 12,
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            fontFamily: 'inherit',
            cursor: 'pointer',
            color: 'var(--text)',
          }}
        >
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 9,
              display: 'grid',
              placeItems: 'center',
              fontSize: 11,
              fontWeight: 700,
              color: '#fff',
              background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
              flex: 'none',
            }}
          >
            {initialsFor(name)}
          </span>
          <span
            className="site-hide-sm"
            style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}
          >
            {name}
          </span>
          <Icon name="cdown" size={13} />
        </button>

        {open && (
          <div
            style={{
              position: 'absolute',
              right: 0,
              top: 'calc(100% + 8px)',
              minWidth: 210,
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 14,
              boxShadow: 'var(--shadow)',
              padding: 7,
              zIndex: 60,
            }}
          >
            <div
              style={{
                padding: '10px 11px 12px',
                borderBottom: '1px solid var(--line2)',
                marginBottom: 6,
              }}
            >
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>{name}</div>
              <div
                className="agp-num"
                style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}
              >
                {code}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: 'var(--text3)',
                  marginTop: 3,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {email}
              </div>
            </div>

            {/*
              Password badalna yahan hai, safhe ke aakhir mein nahi.
              Apne account ki har cheez ek hi jagah honi chahiye — banda apna
              naam dabata hai to wohi jagah hai jahan wo "mera password" aur
              "bahar nikal jao" dhoondta hai.
            */}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onChangePassword();
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '10px 11px',
                borderRadius: 10,
                border: 'none',
                background: 'transparent',
                color: 'var(--text2)',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                marginBottom: 4,
              }}
            >
              <Icon name="shield" size={15} /> Change password
            </button>
            <button
              type="button"
              onClick={onSignOut}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '10px 11px',
                borderRadius: 10,
                border: 'none',
                background: 'var(--danger-100)',
                color: 'var(--danger)',
                fontFamily: 'inherit',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Icon name="logout" size={15} /> Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
