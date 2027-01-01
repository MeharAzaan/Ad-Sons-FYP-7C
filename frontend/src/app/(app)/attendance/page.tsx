'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money } from '@/lib/format';
import { EmptyState, Field, inputStyle, Pill, Spinner } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/**
 * Haziri — har admin apni khud lagata hai.
 *
 * Do hisse hain. Ooper apna mahina: aaj ki haziri lagi ya nahi, aur ab tak
 * kitni ghairhaziri hui. Neeche poori sheet — wo sirf CEO aur senior admin ko
 * nazar aati hai.
 *
 * GHAIRHAZIRI LIKHI NAHI JATI, GINI JATI HAI. Ghair hazir banda us din app
 * kholta hi nahi, is liye us se "Absent" dabwane ka koi faida nahi. Jin dinon
 * dukaan KHULI thi un mein se jis din haziri ka nishan nahi, wohi ghairhaziri
 * hai.
 */
const STATUS: Record<string, [string, string]> = {
  PRESENT: ['Present', 'green'],
  LEAVE: ['On leave', 'gold'],
  ABSENT: ['Absent', 'danger'],
};

/** "2026-12-02" se "Mon 2" — sheet par jagah kam hoti hai */
const dayShort = (ymd: string) => {
  const d = new Date(ymd + 'T00:00:00Z');
  return (
    d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) +
    ' ' +
    Number(ymd.slice(8))
  );
};

const monthLabel = (m: string) =>
  new Date(m + '-01T00:00:00Z').toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** Pichle chhe mahine — is se peeche jane ki zarurat aam tor par nahi parti */
const months = () => {
  const out: string[] = [];
  const now = new Date();
  for (let i = 0; i < 6; i += 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
};

export default function AttendancePage() {
  const { isCEO, user } = useAuth();
  const senior = isCEO || user?.role === 'SENIOR_ADMIN';

  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [mine, setMine] = useState<any>(null);
  const [sheet, setSheet] = useState<any>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(
    (m: string) => {
      api
        .get(`/attendance/me?month=${m}`)
        .then((r: any) => (setMine(r), setErr('')))
        .catch(() => setErr('Could not load attendance.'));
      if (senior) {
        api
          .get(`/attendance?month=${m}`)
          .then((r: any) => setSheet(r))
          .catch(() => {});
      }
    },
    [senior],
  );

  useEffect(() => { load(month); }, [month, load]);

  if (!mine && !err) return <Spinner full label="Loading attendance…" />;

  const markMe = async (status: 'PRESENT' | 'LEAVE') => {
    if (status === 'LEAVE' && note.trim().length < 3) {
      setErr('Write why you are on leave.');
      return;
    }
    setBusy(true); setErr('');
    try {
      await api.post('/attendance', {
        status,
        ...(status === 'LEAVE' ? { note: note.trim() } : {}),
      });
      setNote('');
      load(month);
    } catch (e: any) {
      setErr(e?.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const over = mine && mine.deduction > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      {/* ---------------------------- header ---------------------------- */}
      <div
        className="agp-banner"
        style={{
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18,
          padding: '22px 24px', borderRadius: 20,
          background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
          color: '#dcefe2', boxShadow: 'var(--shadow)',
        }}
      >
        <span style={{ width: 54, height: 54, borderRadius: 16, display: 'grid', placeItems: 'center', color: 'var(--gold-300)', background: 'rgba(255,255,255,.1)' }}>
          <Icon name="users" size={24} />
        </span>
        <div style={{ flex: 1, minWidth: 200 }}>
          <div style={{ fontSize: 19, fontWeight: 700, color: '#fff' }}>Attendance</div>
          <div style={{ fontSize: 12.5, marginTop: 3, opacity: 0.85 }}>
            {monthLabel(month)} · {mine?.allowed ?? 4} absents allowed each month
          </div>
        </div>
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          style={{
            ...inputStyle, width: 'auto', minWidth: 150,
            background: 'rgba(255,255,255,.12)', color: '#fff',
            border: '1px solid rgba(255,255,255,.2)',
          }}
        >
          {months().map((m) => (
            <option key={m} value={m} style={{ color: '#000' }}>{monthLabel(m)}</option>
          ))}
        </select>
      </div>

      {err && (
        <div style={{ padding: '11px 14px', borderRadius: 12, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12.5 }}>
          {err}
        </div>
      )}

      {/* ------------------------- apna mahina ------------------------- */}
      {mine && (
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', padding: 18 }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', marginBottom: 14 }}>
            {([
              ['Shop was open', String(mine.openDays), 'var(--text2)'],
              ['Present', String(mine.present), 'var(--green-600)'],
              ['On leave', String(mine.leave), 'var(--gold-600)'],
              ['Absent', String(mine.absents), mine.absents > 0 ? 'var(--danger)' : 'var(--text2)'],
              ['Absents left', String(mine.left), mine.left === 0 ? 'var(--danger)' : 'var(--text2)'],
            ] as const).map(([l, v, c]) => (
              <div key={l} style={{ minWidth: 100 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text3)' }}>{l}</div>
                <div className="agp-num" style={{ fontSize: 20, fontWeight: 700, color: c, marginTop: 2 }}>{v}</div>
              </div>
            ))}
          </div>

          {over && (
            <div style={{ marginBottom: 14, padding: '11px 13px', borderRadius: 12, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12.5, lineHeight: 1.6 }}>
              <b>{mine.absents} absents this month.</b> More than {mine.allowed} are
              not allowed, so a <b>{money(mine.deduction)}</b> salary deduction
              applies. The CEO has been told.
            </div>
          )}

          {/* Aaj ki haziri — safhe ka pehla sawal yehi hai */}
          <div style={{ paddingTop: 14, borderTop: '1px solid var(--line2)' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--text3)', marginBottom: 8 }}>
              Today · {mine.today}
            </div>
            {mine.todayMarked ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                <Pill toneName={STATUS[mine.todayMarked]?.[1] === 'green' ? 'green' : 'gold'} icon="check">
                  {STATUS[mine.todayMarked]?.[0] ?? mine.todayMarked}
                </Pill>
                <span style={{ fontSize: 12, color: 'var(--text3)' }}>
                  already marked — press again only to change it
                </span>
              </div>
            ) : (
              <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 10 }}>
                Not marked yet.
              </div>
            )}

            <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', marginTop: 11 }}>
              <button
                onClick={() => void markMe('PRESENT')}
                disabled={busy}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '11px 18px', borderRadius: 12, border: 'none',
                  background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
                  color: '#fff', fontWeight: 700, fontSize: 13,
                  cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
                  fontFamily: 'inherit',
                }}
              >
                <Icon name="check" size={15} />I am present
              </button>
              <button
                onClick={() => void markMe('LEAVE')}
                disabled={busy}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '11px 18px', borderRadius: 12,
                  border: '1px solid var(--line)', background: 'var(--surface)',
                  color: 'var(--gold-700)', fontWeight: 600, fontSize: 13,
                  cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
                  fontFamily: 'inherit',
                }}
              >
                <Icon name="clock" size={15} />On leave
              </button>
            </div>

            <div style={{ marginTop: 11, maxWidth: 420 }}>
              <Field label="Reason (needed for leave)">
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Doctor's appointment"
                  style={inputStyle}
                  maxLength={200}
                />
              </Field>
            </div>
          </div>

          {/* Mahine ke din — ek nazar mein */}
          {mine.days.length > 0 && (
            <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--line2)', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {mine.days.map((d: any) => {
                const tone = d.status
                  ? STATUS[d.status][1]
                  : d.day === mine.today ? 'wait' : 'danger';
                const bg =
                  tone === 'green' ? 'var(--green-100)'
                    : tone === 'gold' ? 'var(--gold-100)'
                      : tone === 'wait' ? 'var(--surface2)' : 'var(--danger-100)';
                const fg =
                  tone === 'green' ? 'var(--green-700)'
                    : tone === 'gold' ? 'var(--gold-700)'
                      : tone === 'wait' ? 'var(--text3)' : 'var(--danger)';
                return (
                  <span
                    key={d.day}
                    title={`${d.day}${d.note ? ' · ' + d.note : ''}`}
                    style={{
                      padding: '5px 9px', borderRadius: 9, fontSize: 11,
                      fontWeight: 600, background: bg, color: fg,
                    }}
                  >
                    {dayShort(d.day)}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* --------------------- sab ki sheet (CEO) --------------------- */}
      {senior && sheet && (
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', overflow: 'hidden' }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, flex: 1 }}>Everyone</div>
            {sheet.overLimit > 0 && (
              <Pill toneName="danger" icon="aleft">
                {sheet.overLimit} over the limit
              </Pill>
            )}
          </div>

          {sheet.staff.length === 0 ? (
            <EmptyState icon="users" title="No admins yet" body="Attendance will show up here." />
          ) : (
            sheet.staff.map((s: any) => (
              <div key={s.id} style={{ padding: '13px 18px', borderBottom: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ width: 36, height: 36, flex: 'none', borderRadius: 11, display: 'grid', placeItems: 'center', color: '#fff', fontSize: 12, fontWeight: 700, background: s.avatarGradient }}>
                  {s.initials || s.name.slice(0, 2).toUpperCase()}
                </span>
                <div style={{ flex: 1, minWidth: 140 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{s.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                    {s.present} present · {s.leave} leave · {s.absents} absent
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
                    Absents left
                  </div>
                  <div className="agp-num" style={{ fontSize: 16, fontWeight: 700, color: s.left === 0 ? 'var(--danger)' : 'var(--text2)' }}>
                    {s.left}
                  </div>
                </div>
                {s.deduction > 0 && (
                  <Pill toneName="danger">− {money(s.deduction)}</Pill>
                )}
              </div>
            ))
          )}

          <div style={{ padding: '11px 18px', fontSize: 11, color: 'var(--text3)', lineHeight: 1.6 }}>
            Absents are counted only on days the shop was open. Today is left out
            until it ends. More than {sheet.allowed} absents in a month means a{' '}
            {money(sheet.deductionAmount)} salary deduction, and the CEO is told
            the moment it happens.
          </div>
        </div>
      )}
    </div>
  );
}
