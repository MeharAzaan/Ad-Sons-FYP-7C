'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/lib/icons';
import { money, num, dfmt } from '@/lib/format';

/**
 * Wapasi khate tak pohnchi ya nahi — jaanch aur durusti.
 *
 * Jab udhaar par gaya maal wapas aata hai to us ki raqam khate se ghatni
 * chahiye. Admin ki shikayat yehi thi ke kuch wapasiyan khate tak pohnchi hi
 * nahi, yani khata us se zyada dikha raha hai jitna waqai baqi hai.
 *
 * Do qadam, aur jaan boojh kar alag:
 *  1. Dekhna — kuch badalta nahi. Ye khud chalta hai.
 *  2. Theek karna — sirf CEO, aur sirf dabane par. Paisay ke record mein
 *     khud-kar durusti nahi honi chahiye; pehle nazar se guzarna zaroori hai.
 */
export function ReturnCheck() {
  const { notify } = useApp();
  const { isCEO } = useAuth();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setD(await api.get('/shop/return-check'));
      setErr('');
    } catch (e) {
      // 403 — ye khana is banday ke liye hai hi nahi
      if (e instanceof ApiError && e.status === 403) { setD(null); return; }
      setErr(e instanceof ApiError ? e.message : 'Could not run the check.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!d && !err) return null;

  const s = d?.summary;
  const clean = s && !s.missingCount && !s.cashOnCreditCount && !s.orphanCount;

  const fix = async () => {
    if (!window.confirm(
      `Put ${num(s.missingCount)} return${s.missingCount === 1 ? '' : 's'} back on the khata?\n\n`
      + `${money(s.missingAmount)} will come off what customers owe.\n\n`
      + 'Each entry is dated the day the return happened — not today — so old months stay correct.\n\n'
      + 'This can be run again safely; it only fills what is missing.',
    )) return;
    setBusy(true);
    try {
      const r = await api.post('/shop/return-check/fix');
      setD(r.after);
      notify(
        `${num(r.fixed)} return${r.fixed === 1 ? '' : 's'} put back`,
        'The khata has been corrected',
        'green',
      );
    } catch (e) {
      notify('Could not fix', e instanceof ApiError ? e.message : '', 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ borderRadius: 18, border: `1px solid ${clean ? 'var(--line)' : 'var(--danger)'}`, background: 'var(--surface)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '14px 16px', flexWrap: 'wrap' }}>
        <span
          style={{
            width: 34, height: 34, borderRadius: 11, display: 'grid', placeItems: 'center',
            color: clean ? 'var(--green-700)' : 'var(--danger)',
            background: clean ? 'var(--green-100)' : 'var(--danger-100)',
          }}
        >
          <Icon name={clean ? 'check' : 'shield'} size={17} />
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>Returns on the khata</div>
          <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 2 }}>
            {err
              ? err
              : clean
                ? `All ${num(d.scanned)} returns are on the khata. Nothing to fix.`
                : `${num(d.scanned)} returns checked · ${num(s.missingCount)} never reached the khata`}
          </div>
        </div>

        {!err && !clean && s.missingCount > 0 && (
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 9.5, color: 'var(--text3)', letterSpacing: '.1em' }}>KHATA IS OVER BY</div>
            <div className="agp-num" style={{ fontSize: 17, fontWeight: 700, color: 'var(--danger)' }}>
              {money(s.missingAmount)}
            </div>
          </div>
        )}

        {!err && !clean && (
          <button
            onClick={() => setOpen((v) => !v)}
            style={{
              padding: '8px 13px', borderRadius: 10, cursor: 'pointer',
              border: '1px solid var(--line)', background: 'var(--surface2)',
              color: 'var(--text2)', fontSize: 12, fontWeight: 600, fontFamily: 'inherit',
            }}
          >
            {open ? 'Hide' : 'Show'} detail
          </button>
        )}

        {!err && isCEO && s?.missingCount > 0 && (
          <button
            onClick={fix}
            disabled={busy}
            style={{
              padding: '8px 14px', borderRadius: 10, cursor: busy ? 'default' : 'pointer',
              border: 'none', background: 'var(--danger)', color: '#fff',
              fontSize: 12.5, fontWeight: 700, fontFamily: 'inherit',
            }}
          >
            {busy ? 'Fixing…' : 'Put them back'}
          </button>
        )}
      </div>

      {open && !err && (
        <div style={{ borderTop: '1px solid var(--line2)', padding: '4px 16px 14px' }}>
          {/* Jo khate tak pohnchi hi nahi — yehi theek ho sakti hain */}
          {d.missing.length > 0 && (
            <>
              <Head>Never reached the khata · {num(d.missing.length)}</Head>
              {d.missing.map((m: any) => (
                <Row
                  key={m.returnNo}
                  left={`${m.returnNo} · bill ${m.billNo}`}
                  sub={`${m.customer} · ${dfmt(m.date)} · missing: ${[
                    m.needsCharge && 'shop customer balance',
                    m.needsTxn && 'customer ledger',
                    m.needsKhata && 'credit khata',
                  ].filter(Boolean).join(', ')}`}
                  amount={m.amount}
                  tone="var(--danger)"
                />
              ))}
            </>
          )}

          {/*
            Ye khud theek NAHI hoti — aur us ki wajah saaf batani chahiye.
            In mein golak ya bank se paisa nikal chuka hai; khate ko bhi halka
            kar dena us paisay ko do dafa wapas kar dena hota.
          */}
          {d.cashOnCredit.length > 0 && (
            <>
              <Head>Credit bill, but refunded in cash/online · {num(d.cashOnCredit.length)}</Head>
              <div style={{ fontSize: 11.5, color: 'var(--text2)', lineHeight: 1.6, margin: '2px 0 8px' }}>
                On these the khata was left alone on purpose — money went back by hand
                instead. If that was a mistake, fix it as a payment or a khata entry;
                it is not corrected automatically, because the cash has already moved.
              </div>
              {d.cashOnCredit.map((m: any) => (
                <Row
                  key={m.returnNo}
                  left={`${m.returnNo} · bill ${m.billNo}`}
                  sub={`${m.customer} · ${dfmt(m.date)} · refunded ${m.refund.toLowerCase()}`}
                  amount={m.amount}
                  tone="var(--gold-600)"
                />
              ))}
            </>
          )}

          {d.orphan.length > 0 && (
            <>
              <Head>No account to adjust · {num(d.orphan.length)}</Head>
              {d.orphan.map((m: any) => (
                <Row key={m.returnNo} left={`${m.returnNo} · bill ${m.billNo}`} sub="Walk-in — nothing to put back" amount={m.amount} tone="var(--text3)" />
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Head({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text3)', margin: '12px 0 4px' }}>
      {children}
    </div>
  );
}

function Row({ left, sub, amount, tone }: { left: string; sub: string; amount: number; tone: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--line2)' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 12.5, fontWeight: 600 }}>{left}</div>
        <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 1 }}>{sub}</div>
      </div>
      <span className="agp-num" style={{ fontSize: 13, fontWeight: 700, color: tone, whiteSpace: 'nowrap' }}>
        {money(amount)}
      </span>
    </div>
  );
}
