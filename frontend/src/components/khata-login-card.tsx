'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { dtfmt } from '@/lib/format';
import { Button, Card, inputStyle } from '@/components/ui';

interface LoginInfo {
  exists: boolean;
  email?: string;
  active?: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
  /** Sirf banate ya reset karte waqt aata hai — kabin mehfooz nahi hota. */
  password?: string;
}

/**
 * Grower ka apna login — customer ke safhe par.
 *
 * Isi se grower ko website aur app par apna khata dekhne ki ijazat milti hai:
 * sirf apna, aur sirf dekhne ki — kuch likhne ka raasta us ke paas hai hi
 * nahi.
 *
 * Pehla password sab ke liye ek hi hai, is liye counter par batana asaan
 * rehta hai. Us ki qeemat bhi neeche saaf likhi hui hai, taake ye faisla
 * bhoola na jaye.
 */
export function KhataLoginCard({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName: string;
}) {
  const [info, setInfo] = useState<LoginInfo | null>(null);
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Naya bana password / reset hua password — sirf is safhe par, ek dafa.
  const [shown, setShown] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await api.get<LoginInfo>(`/customers/${customerId}/login`);
      setInfo(r);
      setEmail(r.email ?? '');
    } catch {
      // Ye khana na dikhe to bhi safha chalta rehna chahiye.
      setInfo({ exists: false });
    }
  }, [customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    run(async () => {
      const r = await api.post<LoginInfo>(`/customers/${customerId}/login`, {
        email: email.trim(),
      });
      setInfo(r);
      setShown(r.password ?? '');
      setEditing(false);
    });

  const saveEmail = () =>
    run(async () => {
      const r = await api.patch<LoginInfo>(`/customers/${customerId}/login`, {
        email: email.trim(),
      });
      setInfo(r);
      setEditing(false);
    });

  const toggleActive = () =>
    run(async () => {
      const r = await api.patch<LoginInfo>(`/customers/${customerId}/login`, {
        active: !info?.active,
      });
      setInfo(r);
    });

  const reset = () =>
    run(async () => {
      if (
        !window.confirm(
          `Reset the password for ${customerName}?\n\nIt goes back to the shop default and every device is signed out.`,
        )
      )
        return;
      const r = await api.post<LoginInfo>(
        `/customers/${customerId}/login/reset`,
      );
      setInfo(r);
      setShown(r.password ?? '');
    });

  const remove = () =>
    run(async () => {
      if (
        !window.confirm(
          `Remove the khata login for ${customerName}?\n\nThey will not be able to sign in until a new login is made. The khata itself is not touched.`,
        )
      )
        return;
      await api.del(`/customers/${customerId}/login`);
      setInfo({ exists: false });
      setEmail('');
      setShown('');
    });

  if (!info) return null;

  return (
    <Card style={{ padding: 18 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          style={{
            width: 36,
            height: 36,
            borderRadius: 11,
            display: 'grid',
            placeItems: 'center',
            color: 'var(--green-600)',
            background: 'var(--green-100)',
            flex: 'none',
          }}
        >
          <Icon name="shield" size={17} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
            Create Customer Login
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 1 }}>
            {info.exists
              ? info.active
                ? 'Can sign in on the website and app'
                : 'Turned off'
              : 'Not created yet'}
          </div>
        </div>
      </div>

      {err && (
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--danger)',
            background: 'var(--danger-100)',
            borderRadius: 10,
            padding: '8px 11px',
            marginTop: 12,
            lineHeight: 1.5,
          }}
        >
          {err}
        </div>
      )}

      {/* ---- naya password — sirf ek dafa ---- */}
      {shown && (
        <div
          style={{
            marginTop: 12,
            padding: '11px 13px',
            borderRadius: 12,
            background: 'var(--green-100)',
            border: '1px solid var(--green-600)',
          }}
        >
          <div
            style={{
              fontSize: 10.5,
              fontWeight: 700,
              letterSpacing: '.08em',
              textTransform: 'uppercase',
              color: 'var(--green-700)',
            }}
          >
            Password
          </div>
          <div
            className="agp-num"
            style={{
              fontSize: 19,
              fontWeight: 700,
              color: 'var(--green-700)',
              margin: '4px 0 6px',
              letterSpacing: '.02em',
            }}
          >
            {shown}
          </div>
          <div
            style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.55 }}
          >
            Tell {customerName} this password and ask them to change it after
            signing in.
          </div>
        </div>
      )}

      {/* ---- login hai ---- */}
      {info.exists && !editing && (
        <>
          <div
            style={{
              marginTop: 12,
              padding: '10px 12px',
              borderRadius: 11,
              background: 'var(--surface2)',
              border: '1px solid var(--line2)',
              fontSize: 12.5,
              wordBreak: 'break-all',
            }}
          >
            {info.email}
          </div>
          <div
            style={{ fontSize: 11, color: 'var(--text3)', marginTop: 7 }}
          >
            {info.lastLoginAt
              ? `Last signed in ${dtfmt(info.lastLoginAt)}`
              : 'Has not signed in yet'}
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 7,
              marginTop: 12,
            }}
          >
            <Button
              variant="secondary"
              icon="mail"
              onClick={() => setEditing(true)}
            >
              Email
            </Button>
            <Button variant="secondary" icon="refresh" onClick={reset}>
              Reset
            </Button>
            <Button
              variant="ghost"
              icon={info.active ? 'eyeoff' : 'check'}
              onClick={toggleActive}
            >
              {info.active ? 'Turn off' : 'Turn on'}
            </Button>
            <Button variant="ghost" icon="trash" onClick={remove}>
              Remove
            </Button>
          </div>
        </>
      )}

      {/* ---- banana / email badalna ---- */}
      {(!info.exists || editing) && (
        <div style={{ marginTop: 12 }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="grower@gmail.com"
            style={inputStyle}
          />
          <div
            style={{
              fontSize: 11,
              color: 'var(--text3)',
              margin: '7px 0 11px',
              lineHeight: 1.55,
            }}
          >
            The grower&apos;s own Gmail. They sign in with it, and a forgotten
            password is reset through it — so it must be an address they can
            actually open.
          </div>
          <div style={{ display: 'flex', gap: 7 }}>
            <Button
              onClick={info.exists ? saveEmail : create}
              disabled={busy || !email.trim()}
              icon="check"
            >
              {busy ? 'Saving…' : info.exists ? 'Save email' : 'Create login'}
            </Button>
            {info.exists && (
              <Button
                variant="ghost"
                onClick={() => {
                  setEditing(false);
                  setEmail(info.email ?? '');
                  setErr('');
                }}
              >
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
