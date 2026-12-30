'use client';
import React from 'react';
import { Icon } from '@/lib/icons';

export function tone(t: string): [string, string] {
  const m: Record<string, [string, string]> = {
    green: ['var(--green-600)', 'var(--green-100)'],
    gold: ['var(--gold-600)', 'var(--gold-100)'],
    danger: ['var(--danger)', 'var(--danger-100)'],
    info: ['var(--info)', 'var(--info-100)'],
    slate: ['var(--text2)', 'var(--bg2)'],
  };
  return m[t] || m.green;
}

/**
 * Har safhe ki bunyadi sat-ha.
 *
 * Gol-pan aur parchhayi yahan se aati hain, har safhe se alag alag nahi.
 * Isi liye poori website ek lay par rehti hai: yahan ek qadar badalne se
 * har safha saath badal jata hai, aur kisi safhe ka kaam chhua nahi jata.
 */
export function Card({
  children,
  style,
  pad = 18,
  className,
  onClick,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
  pad?: number;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <div
      className={className}
      onClick={onClick}
      style={{
        padding: pad,
        borderRadius: 'var(--r-card)',
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        boxShadow: 'var(--shadow-sm)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function Pill({
  children,
  toneName = 'green',
  icon,
}: {
  children: React.ReactNode;
  toneName?: string;
  icon?: string;
}) {
  const [fg, bg] = tone(toneName);
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        fontSize: 11,
        fontWeight: 700,
        color: fg,
        background: bg,
        padding: '4px 10px',
        borderRadius: 20,
      }}
    >
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

type BtnVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'gold'
  | 'info'
  | 'danger';

/**
 * Har safhe ka button — aur un ka darja.
 *
 * DARJA ULTA PARA HUA THA. Sab se aam kaam (`secondary`) sunehra aur
 * bhari tha, aur asal primary sirf do jagah. Nateeja ye ke har safhe par
 * sunehre buttons ki qatar lag jati thi aur nazar ko ye pata hi nahi
 * chalta tha ke asal kaam kaun sa hai — jab sab cheez pukar rahi ho to
 * koi cheez nahi pukarti.
 *
 * Ab tarteeb ye hai:
 *
 *   primary    ek safhe par ek — wo kaam jis ke liye banda aaya hai
 *   secondary  rozana ka kaam — khamosh, lakeer wala
 *   ghost      teesre darje ka — sirf likhayi
 *   gold       jab kisi cheez ko waqai chamakna ho (khud maangna parta)
 *   info/danger  halka rang, poori lakeer nahi
 *
 * Rang CSS mein hain, yahan nahi. Wajah ye ke inline style par `:hover`
 * aur `:active` lag hi nahi sakte — aur un ke baghair button daba kar bhi
 * daba hua mehsoos nahi hota.
 */
export function Button({
  children,
  onClick,
  variant = 'primary',
  icon,
  type = 'button',
  disabled,
  style,
  full,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: BtnVariant;
  icon?: string;
  type?: 'button' | 'submit';
  disabled?: boolean;
  style?: React.CSSProperties;
  full?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`agp-btn agp-btn-${variant}`}
      style={{
        width: full ? '100%' : undefined,
        ...style,
      }}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

// Branded loader — website ka logo animation ke sath (radar pulse + breathing).
// default: content-area overlay (navbar/sidebar/bottom-nav account karke center).
// full: poori screen (login/boot). inline: compact (drawers ke andar).
export function Spinner({
  label,
  full,
  inline,
}: {
  label?: string;
  full?: boolean;
  inline?: boolean;
}) {
  const mark = (
    <>
      <div style={{ position: 'relative', display: 'grid', placeItems: 'center' }}>
        <span
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 16,
            border: '2px solid var(--green-400)',
            animation: 'agpLogoRing 1.5s ease-out infinite',
          }}
        />
        <span
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: 16,
            border: '2px solid var(--green-400)',
            animation: 'agpLogoRing 1.5s ease-out .75s infinite',
          }}
        />
        <div
          style={{
            position: 'relative',
            background: '#fff',
            borderRadius: 16,
            padding: '10px 16px',
            boxShadow: 'var(--shadow-sm)',
            animation: 'agpLogoBreath 1.4s ease-in-out infinite',
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="A.D & Sons Traders"
            style={{ width: 112, height: 'auto', display: 'block' }}
          />
        </div>
      </div>
      {label && (
        <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>{label}</div>
      )}
    </>
  );
  if (inline) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          padding: 30,
        }}
      >
        {mark}
      </div>
    );
  }
  return (
    <div className={`agp-loader${full ? ' agp-loader-full' : ''}`}>{mark}</div>
  );
}

export function EmptyState({
  icon = 'leaf',
  title,
  body,
  action,
}: {
  icon?: string;
  title: string;
  body?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: '50px 24px',
        textAlign: 'center',
        border: '1px dashed var(--line)',
        borderRadius: 16,
        color: 'var(--text2)',
      }}
    >
      <div
        style={{
          width: 52,
          height: 52,
          borderRadius: 14,
          display: 'grid',
          placeItems: 'center',
          background: 'var(--surface2)',
          color: 'var(--text3)',
        }}
      >
        <Icon name={icon} size={24} />
      </div>
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
        {title}
      </div>
      {body && <div style={{ fontSize: 13, maxWidth: 360 }}>{body}</div>}
      {action && <div style={{ marginTop: 6 }}>{action}</div>}
    </div>
  );
}

export function SectionTitle({
  title,
  sub,
  right,
}: {
  title: string;
  sub?: string;
  right?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        marginBottom: 14,
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          className="agp-fz"
          style={{ fontSize: 19, fontWeight: 600, lineHeight: 1.2 }}
        >
          {title}
        </div>
        {sub && (
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--text3)',
              marginTop: 3,
              lineHeight: 1.45,
            }}
          >
            {sub}
          </div>
        )}
      </div>
      {right}
    </div>
  );
}

export function Avatar({
  initials,
  gradient,
  size = 38,
  radius = 11,
}: {
  initials: string;
  gradient?: string;
  size?: number;
  radius?: number;
}) {
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        display: 'grid',
        placeItems: 'center',
        background:
          gradient || 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
        color: '#fff',
        fontWeight: 700,
        fontSize: size * 0.34,
        flex: 'none',
      }}
    >
      {initials}
    </span>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  /**
   * Unwan ke neeche chhoti si baat — jo sirf isi khane par lagti hai.
   *
   * Ye khana POS par pehle se aisa hi hai. Yahan na hone ki wajah se wahan ka
   * safha yahan hoobahoo nahi ban pata tha, aur dukaan dono jagah ek jaisi
   * honi chahiye.
   */
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label style={{ display: 'block', marginBottom: 13 }}>
      <span
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '.06em',
          textTransform: 'uppercase',
          color: 'var(--text3)',
          marginBottom: hint ? 2 : 6,
          display: 'block',
        }}
      >
        {label}
      </span>
      {hint && (
        <span
          style={{
            fontSize: 11,
            fontWeight: 500,
            color: 'var(--gold-700)',
            marginBottom: 6,
            display: 'block',
          }}
        >
          {hint}
        </span>
      )}
      {children}
    </label>
  );
}

export const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: 'var(--r-ctl)',
  border: '1px solid var(--line)',
  background: 'var(--surface2)',
  color: 'var(--text)',
  fontSize: 14,
  fontFamily: 'inherit',
  /*
   * `outline: none` yahan se hata diya gaya hai.
   *
   * Wo browser ka apna nishan mitata tha, aur us ki jagah kuch nahi aata
   * tha — keyboard par chalne wale ko pata hi nahi chalta tha ke wo kis
   * khane mein khara hai. Ab nishan `globals.css` mein ek hi jagah bana
   * hai, safhe ke apne rang mein.
   */
};

// Amount input with live thousand separators (1,000 / 10,000 / 100,000).
// `value`/`onChange` work with a digits-only string (e.g. "100000").
export function MoneyInput({
  value,
  onChange,
  placeholder,
  style,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  style?: React.CSSProperties;
}) {
  // locale-independent formatting — browser locale se koi currency symbol inject na ho (₹, $, etc.)
  const display = value ? Number(value).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
  return (
    <input
      type="text"
      inputMode="numeric"
      value={display}
      onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))}
      placeholder={placeholder}
      style={style || inputStyle}
    />
  );
}

export function Drawer({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  width = 440,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  if (!open) return null;
  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(8,20,14,.42)',
        zIndex: 70,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="agp-scroll"
        style={{
          width: `min(${width}px, 94vw)`,
          height: '100%',
          background: 'var(--surface)',
          borderLeft: '1px solid var(--line)',
          boxShadow: '-20px 0 50px -20px rgba(0,0,0,.45)',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          animation: 'agpSlide .3s cubic-bezier(.2,.8,.2,1)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 12,
            padding: '18px 20px',
            borderBottom: '1px solid var(--line)',
            position: 'sticky',
            top: 0,
            background: 'var(--surface)',
            zIndex: 2,
          }}
        >
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="agp-fz" style={{ fontSize: 18, fontWeight: 600 }}>
              {title}
            </div>
            {sub && (
              <div
                style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}
              >
                {sub}
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              border: '1px solid var(--line)',
              background: 'var(--surface2)',
              color: 'var(--text2)',
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <Icon name="x" size={16} />
          </button>
        </div>
        <div style={{ padding: 20, flex: 1 }}>{children}</div>
        {footer && (
          <div
            style={{
              padding: 20,
              borderTop: '1px solid var(--line)',
              position: 'sticky',
              bottom: 0,
              background: 'var(--surface)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
