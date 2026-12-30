'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { shopApi, useShopPortal } from '@/lib/shop-portal';
import { ADDRESS, CONTACTS, EMAIL } from '@/components/site/site-data';

/**
 * Customer ka apna khata.
 *
 * Ye safha counter wale software jaisa nahi hai, aur jaan boojh kar nahi.
 * Yahan aane wale ka ek hi sawal hota hai — "mera kitna baqi hai" — aur us ka
 * jawab sab se upar, sab se bara, bina kuch dhoondhe milta hai.
 *
 * Do khane hain: khata aur profile. Zyada khane banane se ye safha software
 * jaisa lagne lagta hai, aur wahi cheez customer ko door kar deti hai.
 */

const money = (n: number) => 'Rs ' + Math.round(n || 0).toLocaleString('en-PK');

/**
 * Tareekh dukaan ke waqt se — dekhne wale ke phone ke timezone se nahi.
 *
 * Phone kisi aur timezone par ho to raat ki entry agle din mein chali jati
 * hai, aur customer usay apne khate mein ghalat jagah dekhta hai. Dukaan ek
 * hai, aur us ka din bhi ek.
 */
const dayText = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi',
  });

interface Row {
  id: string;
  row: 'sale' | 'payment' | 'charge';
  billNo: string | null;
  amount: number;
  date: string;
  detail?: string;
}

export default function MyAccountPage() {
  const { me, loading, signOut, refresh } = useShopPortal();
  const router = useRouter();

  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [page, setPage] = useState<'khata' | 'profile'>('khata');
  const [filter, setFilter] = useState<'all' | 'bought' | 'paid'>('all');

  /*
   * Ghanti — customer ki apni khabrein.
   *
   * Ginti alag rakhi jati hai taake wo panel khole baghair nazar aaye. Yehi
   * ghanti ka poora faida hai: banda usay dekhe baghair jaan le ke kuch naya
   * hua hai.
   */
  const [bell, setBell] = useState(false);
  const [notifs, setNotifs] = useState<any[] | null>(null);
  const [unread, setUnread] = useState(0);

  const loadNotifs = () =>
    shopApi
      .get('/notifications')
      .then((r: any) => { setNotifs(r.items); setUnread(r.unread); })
      .catch(() => setNotifs([]));

  useEffect(() => {
    if (!loading && !me) router.replace('/my-account/login');
  }, [loading, me, router]);

  useEffect(() => {
    if (!me) return;
    shopApi
      .get('/khata')
      .then(setD)
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load your account.'));
    void loadNotifs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  const rows: Row[] = useMemo(() => {
    const all: Row[] = d?.ledger ?? [];
    if (filter === 'bought') return all.filter((r) => r.row !== 'payment');
    if (filter === 'paid') return all.filter((r) => r.row === 'payment');
    return all;
  }, [d, filter]);

  if (loading || !me) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', color: '#7b857f', fontSize: 13 }}>
        Loading…
      </div>
    );
  }

  const s = d?.summary;
  const owes = (s?.balance ?? 0) >= 0;

  return (
    <div style={{ minHeight: '100dvh', background: '#f4f7f3', display: 'flex', flexDirection: 'column' }}>
      {/* ============================ nav ============================ */}
      <header
        style={{
          background: '#fff',
          borderBottom: '1px solid #e6eae4',
          position: 'sticky',
          top: 0,
          zIndex: 20,
        }}
      >
        <div style={{ maxWidth: 760, margin: '0 auto', padding: '11px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 38, height: 38, borderRadius: 11, flex: 'none',
              display: 'grid', placeItems: 'center',
              background: BRAND, color: '#fff', fontSize: 13, fontWeight: 800, letterSpacing: '-.02em',
            }}
          >
            AD
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 800, letterSpacing: '-.01em' }}>
              A.D &amp; Sons Traders
            </div>
            <div style={{ fontSize: 9.5, color: '#7b857f', letterSpacing: '.14em', textTransform: 'uppercase', marginTop: 1 }}>
              Your account
            </div>
          </div>

          {/*
            Ghanti — nav mein, har waqt nazar mein.

            Jo baat batani thi wo us waqt batani hoti hai jab banda kuch aur
            dekh raha ho. Us ke liye alag safhe par jana parhe to wo baat
            waqt par kabhi nazar nahi aati.
          */}
          <button
            onClick={() => {
              setBell((v) => !v);
              if (!bell) void loadNotifs();
            }}
            aria-label="Notifications"
            style={{
              position: 'relative', width: 38, height: 38, flex: 'none',
              borderRadius: 11, display: 'grid', placeItems: 'center', cursor: 'pointer',
              border: '1px solid #e2e7de',
              background: unread ? '#fff8e6' : '#fff',
              fontSize: 16, fontFamily: 'inherit',
            }}
          >
            🔔
            {unread > 0 && (
              <span
                style={{
                  position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18,
                  padding: '0 5px', borderRadius: 9, display: 'grid', placeItems: 'center',
                  fontSize: 10, fontWeight: 800, lineHeight: 1,
                  background: '#bf3b2b', color: '#fff',
                }}
              >
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </button>

          {/*
            Do khane — khata aur profile.

            Nav mein rakhe hain, safhe ke andar nahi: customer ko har waqt nazar
            aana chahiye ke jane ki jagahein kitni hain, warna wo apni tafseel
            dhoondhta hi nahi.
          */}
          <nav style={{ display: 'flex', gap: 4, background: '#f0f3ef', padding: 3, borderRadius: 11 }}>
            {([['khata', 'Account'], ['profile', 'Profile']] as const).map(([v, l]) => {
              const on = page === v;
              return (
                <button
                  key={v}
                  onClick={() => setPage(v)}
                  style={{
                    padding: '7px 14px', borderRadius: 9, border: 'none', cursor: 'pointer',
                    fontSize: 12.5, fontWeight: on ? 700 : 600, fontFamily: 'inherit',
                    background: on ? '#fff' : 'transparent',
                    color: on ? BRAND : '#6b756f',
                    boxShadow: on ? '0 1px 2px rgba(16,46,31,.08)' : 'none',
                  }}
                >
                  {l}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Khabrein — ghanti dabane par yahin khul jati hain */}
      {bell && (
        <div style={{ background: '#fff', borderBottom: '1px solid #e6eae4' }}>
          <div style={{ maxWidth: 760, margin: '0 auto', padding: '4px 16px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 2px' }}>
              <h2 style={{ fontSize: 14, fontWeight: 800, margin: 0, flex: 1 }}>Your updates</h2>
              {unread > 0 && (
                <button
                  onClick={() => { void shopApi.post('/notifications/read').then((r: any) => { setNotifs(r.items); setUnread(r.unread); }).catch(() => {}); }}
                  style={{ border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, color: BRAND }}
                >
                  Mark all read
                </button>
              )}
            </div>

            {notifs === null ? (
              <Empty text="Loading…" />
            ) : notifs.length === 0 ? (
              <Empty text="Nothing yet. New bills and payments will show up here." />
            ) : (
              <div style={{ ...card, maxHeight: 320, overflowY: 'auto' }}>
                {notifs.map((n, i) => (
                  <div
                    key={n.id}
                    style={{
                      display: 'flex', gap: 11, padding: '12px 14px',
                      borderTop: i === 0 ? 'none' : '1px solid #f0f2ef',
                      background: n.unread ? '#fbfdf9' : '#fff',
                    }}
                  >
                    <span
                      style={{
                        width: 8, height: 8, flex: 'none', marginTop: 6, borderRadius: '50%',
                        background: n.unread ? '#e0a80f' : 'transparent',
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: n.unread ? 800 : 600 }}>{n.title}</div>
                      {n.body && (
                        <div style={{ fontSize: 12, color: '#7b857f', marginTop: 2, lineHeight: 1.5 }}>{n.body}</div>
                      )}
                      <div style={{ fontSize: 10.5, color: '#9aa39d', marginTop: 3 }}>{dayText(n.createdAt)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <main style={{ flex: 1, maxWidth: 760, width: '100%', margin: '0 auto', padding: '18px 16px 34px' }}>
        {err && (
          <div style={{ background: '#fdeceb', color: '#bf3b2b', borderRadius: 12, padding: '11px 14px', fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
            {err}
          </div>
        )}

        {page === 'khata' ? (
          <>
            {/*
              Asal sawal — sab se bara hindsa.

              "Aap ko dena hai" aur "aap ka jama hai" alag alag likha jata hai.
              Manfi hindsa dikhana yahan ghalat hota: customer usay parh kar
              samajh nahi pata, aur aksar ulta samajh leta hai.
            */}
            <section
              style={{
                background: `linear-gradient(135deg, ${BRAND} 0%, #0e4a2f 100%)`,
                color: '#fff',
                borderRadius: 20,
                padding: '22px 22px 24px',
                marginBottom: 16,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 16, fontWeight: 700 }}>{me.name}</div>
                  <div style={{ fontSize: 11.5, opacity: 0.75, marginTop: 2 }}>{me.code}</div>
                </div>
                <button onClick={signOut} style={ghostBtn}>Sign out</button>
              </div>

              <div style={{ marginTop: 20 }}>
                <div style={{ fontSize: 11, opacity: 0.85, letterSpacing: '.1em', textTransform: 'uppercase' }}>
                  {s ? (owes ? 'You owe' : 'In your credit') : 'Balance'}
                </div>
                <div style={{ fontSize: 40, fontWeight: 800, letterSpacing: '-.03em', marginTop: 3, lineHeight: 1.05 }}>
                  {s ? money(Math.abs(s.balance)) : '—'}
                </div>
                {s && s.balance === 0 && (
                  <div style={{ fontSize: 13, opacity: 0.9, marginTop: 6 }}>
                    Your account is clear. Thank you.
                  </div>
                )}
              </div>
            </section>

            {!me.passwordSet && (
              <button
                onClick={() => setPage('profile')}
                style={{
                  width: '100%', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit',
                  background: '#fff8e6', border: '1px solid #f0dfa8', borderRadius: 16,
                  padding: '13px 15px', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 12,
                }}
              >
                <span style={{ fontSize: 20 }}>🔒</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: '#8a6a12' }}>
                    Set your own password
                  </span>
                  <span style={{ display: 'block', fontSize: 12, color: '#6b756f', marginTop: 2, lineHeight: 1.5 }}>
                    You are still using the one the shop gave you.
                  </span>
                </span>
                <span style={{ fontSize: 17, color: '#8a6a12' }}>›</span>
              </button>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 18 }}>
              <Tile label="Bought" value={s ? money(s.purchased) : '—'} />
              <Tile label="Charged" value={s ? money(s.owed) : '—'} />
              <Tile label="Paid" value={s ? money(s.paid) : '—'} tone="#15643f" />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 11, flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: 15, fontWeight: 800, margin: 0, flex: 1 }}>Your ledger</h2>
              {([['all', 'All'], ['bought', 'Bought'], ['paid', 'Paid']] as const).map(([v, l]) => {
                const on = filter === v;
                return (
                  <button
                    key={v}
                    onClick={() => setFilter(v)}
                    style={{
                      padding: '6px 12px', borderRadius: 9, cursor: 'pointer',
                      fontSize: 12, fontWeight: on ? 700 : 600, fontFamily: 'inherit',
                      border: `1px solid ${on ? '#2f8f5b' : '#e2e7de'}`,
                      background: on ? '#e8f4ec' : '#fff',
                      color: on ? BRAND : '#6b756f',
                    }}
                  >
                    {l}
                  </button>
                );
              })}
            </div>

            <div style={card}>
              {!d ? (
                <Empty text="Loading…" />
              ) : rows.length === 0 ? (
                <Empty text="Nothing here yet." />
              ) : (
                rows.map((r, i) => {
                  const paid = r.row === 'payment';
                  return (
                    <div
                      key={r.row + r.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 13,
                        padding: '14px 16px',
                        borderTop: i === 0 ? 'none' : '1px solid #f0f2ef',
                      }}
                    >
                      <span
                        style={{
                          width: 38, height: 38, flex: 'none', borderRadius: 12,
                          display: 'grid', placeItems: 'center', fontSize: 16, fontWeight: 800,
                          background: paid ? '#e8f4ec' : '#fdf3e3',
                          color: paid ? '#15643f' : '#8a6a12',
                        }}
                      >
                        {paid ? '↓' : '↑'}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                          {paid ? 'Payment received' : r.billNo ? `Bill ${r.billNo}` : 'Added to account'}
                        </div>
                        {r.detail && (
                          <div style={{ fontSize: 12, color: '#7b857f', marginTop: 2, lineHeight: 1.45 }}>
                            {r.detail}
                          </div>
                        )}
                        <div style={{ fontSize: 11, color: '#9aa39d', marginTop: 3 }}>{dayText(r.date)}</div>
                      </div>
                      {/*
                        Rang aur nishan dono. Sirf hindsa dekh kar phone par ye
                        farq nazar se nikal jata hai ke wo barha ya ghata.
                      */}
                      <div style={{ fontSize: 15, fontWeight: 800, flex: 'none', color: paid ? '#15643f' : '#bf3b2b' }}>
                        {paid ? '− ' : '+ '}{money(r.amount)}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <Profile me={me} onChanged={refresh} onSignOut={signOut} />
        )}
      </main>

      {/* ============================ footer ============================ */}
      <footer style={{ background: '#0e2b1d', color: '#cfe0d6', padding: '26px 16px 22px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto' }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: '#fff' }}>A.D &amp; Sons Traders</div>
          <div style={{ fontSize: 11.5, opacity: 0.75, marginTop: 4, lineHeight: 1.6 }}>{ADDRESS}</div>

          {/*
            Dukaan ke numbers.
            Khate par sawal aksar isi waqt uthta hai jab customer usay dekh raha
            hota hai. Us lamhe number dhoondhne bhejna us sawal ko mar deta hai.
          */}
          <div style={{ marginTop: 16, display: 'grid', gap: 7 }}>
            {CONTACTS.slice(0, 3).map(([role, name, phone]) => (
              <a
                key={phone}
                href={`tel:${phone}`}
                style={{
                  display: 'flex', alignItems: 'center', gap: 9,
                  color: '#cfe0d6', textDecoration: 'none', fontSize: 12.5,
                }}
              >
                <span style={{ opacity: 0.55, minWidth: 88, fontSize: 11 }}>{role}</span>
                <span style={{ flex: 1, minWidth: 0 }}>{name}</span>
                <span style={{ fontWeight: 700, color: '#7fe6ad' }}>{phone}</span>
              </a>
            ))}
          </div>

          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,.1)', fontSize: 11, opacity: 0.6, lineHeight: 1.6 }}>
            This is your own account page. If anything looks wrong, please talk to
            the shop.
            <br />
            {EMAIL}
          </div>
        </div>
      </footer>
    </div>
  );
}

/* ============================ profile ============================ */

/**
 * Customer ki apni tafseel — aur password badalne ki jagah.
 *
 * Password yahan hai, khate wale safhe par nahi: wo rozana ki cheez nahi, aur
 * khate ke beech mein rakhne se wo asal sawal ("kitna baqi hai") se nazar
 * hatati hai.
 */
function Profile({
  me,
  onChanged,
  onSignOut,
}: {
  me: { name: string; code: string; email: string; passwordSet: boolean };
  onChanged: () => Promise<void>;
  onSignOut: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setDone('');
    if (next.length < 8) {
      setErr('The new password needs at least 8 letters or numbers.');
      return;
    }
    /*
     * Dobara likhwana zaroori hai.
     *
     * Phone par ek harf ka farq nazar nahi aata, aur ghalat password mehfooz ho
     * jane ke baad customer apne hi khate se bahar ho jata hai — aur us ka ilaj
     * sirf dukaan ke paas hota hai.
     */
    if (next !== again) {
      setErr('The two new passwords are not the same.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await shopApi.post('/password', { current: current.trim(), password: next });
      setCurrent(''); setNext(''); setAgain('');
      setDone('Your password has been changed.');
      await onChanged();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message : 'Could not change it.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section
        style={{
          background: `linear-gradient(135deg, ${BRAND} 0%, #0e4a2f 100%)`,
          color: '#fff', borderRadius: 20, padding: '24px 22px', marginBottom: 16,
          display: 'flex', alignItems: 'center', gap: 15,
        }}
      >
        <div
          style={{
            width: 58, height: 58, flex: 'none', borderRadius: 18,
            display: 'grid', placeItems: 'center',
            background: 'rgba(255,255,255,.15)', fontSize: 20, fontWeight: 800,
          }}
        >
          {me.name.slice(0, 2).toUpperCase()}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{me.name}</div>
          <div style={{ fontSize: 12, opacity: 0.8, marginTop: 3 }}>{me.code}</div>
        </div>
      </section>

      <div style={{ ...card, padding: 4, marginBottom: 16 }}>
        <Line label="Email" value={me.email} />
        <Line label="Customer code" value={me.code} />
        <Line
          label="Password"
          value={me.passwordSet ? 'Your own' : 'Still the shop’s'}
          warn={!me.passwordSet}
        />
      </div>

      <h2 style={{ fontSize: 15, fontWeight: 800, margin: '0 0 11' }}>Change password</h2>

      <form onSubmit={save} style={{ ...card, padding: 17, marginBottom: 16 }}>
        {err && (
          <div style={{ background: '#fdeceb', color: '#bf3b2b', borderRadius: 11, padding: '10px 13px', fontSize: 12.5, fontWeight: 600, marginBottom: 13 }}>
            {err}
          </div>
        )}
        {done && (
          <div style={{ background: '#e8f4ec', color: '#15643f', borderRadius: 11, padding: '10px 13px', fontSize: 12.5, fontWeight: 600, marginBottom: 13 }}>
            {done}
          </div>
        )}

        <Label>Current password</Label>
        <input
          type={show ? 'text' : 'password'}
          required
          autoComplete="current-password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          style={pwInput}
        />

        <Label top>New password</Label>
        <input
          type={show ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={next}
          onChange={(e) => setNext(e.target.value)}
          placeholder="8 letters or more"
          style={pwInput}
        />

        <Label top>New password again</Label>
        <input
          type={show ? 'text' : 'password'}
          required
          autoComplete="new-password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          style={pwInput}
        />

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 12.5, color: '#6b756f', cursor: 'pointer' }}>
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show what I am typing
        </label>

        <button type="submit" disabled={busy} style={{ ...solidBtn, width: '100%', marginTop: 15 }}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
      </form>

      <button onClick={onSignOut} style={{ ...solidBtn, width: '100%', background: '#fff', color: '#bf3b2b', border: '1px solid #f0d5d1' }}>
        Sign out
      </button>
    </>
  );
}

/* ============================ tukre ============================ */

const BRAND = '#15643f';

const card: React.CSSProperties = {
  background: '#fff',
  border: '1px solid #e6eae4',
  borderRadius: 16,
  overflow: 'hidden',
};

function Tile({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div style={{ ...card, padding: '13px 14px' }}>
      <div style={{ fontSize: 10, color: '#9aa39d', letterSpacing: '.08em', textTransform: 'uppercase' }}>
        {label}
      </div>
      <div style={{ fontSize: 15.5, fontWeight: 800, marginTop: 4, color: tone ?? 'inherit' }}>{value}</div>
    </div>
  );
}

function Line({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 14px' }}>
      <span style={{ fontSize: 12.5, color: '#7b857f', minWidth: 118 }}>{label}</span>
      <span
        style={{
          flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700, textAlign: 'right',
          color: warn ? '#8a6a12' : 'inherit', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      >
        {value}
      </span>
    </div>
  );
}

function Label({ children, top }: { children: React.ReactNode; top?: boolean }) {
  return (
    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.07em', textTransform: 'uppercase', color: '#9aa39d', marginTop: top ? 13 : 0, marginBottom: 6 }}>
      {children}
    </label>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div style={{ padding: '38px 16px', textAlign: 'center', color: '#9aa39d', fontSize: 13 }}>
      {text}
    </div>
  );
}

const pwInput: React.CSSProperties = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: 11,
  border: '1px solid #e2e7de',
  background: '#fafbf9',
  fontSize: 15,
  fontFamily: 'inherit',
  outline: 'none',
};

const solidBtn: React.CSSProperties = {
  padding: '12px 16px',
  borderRadius: 12,
  border: 'none',
  cursor: 'pointer',
  background: BRAND,
  color: '#fff',
  fontSize: 14,
  fontWeight: 700,
  fontFamily: 'inherit',
};

const ghostBtn: React.CSSProperties = {
  padding: '7px 13px',
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,.28)',
  background: 'rgba(255,255,255,.12)',
  color: '#fff',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  fontFamily: 'inherit',
  flex: 'none',
};
