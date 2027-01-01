'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/lib/icons';
import { money, num, dtfmt } from '@/lib/format';
import { Donut } from '@/components/charts';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  Field,
  MoneyInput,
  Spinner,
  inputStyle,
  tone,
} from '@/components/ui';
import { SourceTag } from '@/components/source-tag';
import { BankPicker } from '@/components/bank-picker';
import { liveGet } from '@/lib/live';

const n = (v: string) => parseFloat(v) || 0;

/** Kharche ki kismein — icon aur rang ke saath. */
const KINDS: [string, string, string, string][] = [
  ['LABOUR', 'Labour', 'users', 'gold'],
  ['SALARY', 'Salary', 'wallet', 'info'],
  ['ELECTRICITY', 'Electricity', 'receipt', 'slate'],
  ['RENT', 'Rent', 'home', 'gold'],
  ['FUEL', 'Fuel', 'fuel', 'info'],
  ['FOOD', 'Food', 'coins', 'green'],
  ['GUEST', 'Guest', 'user', 'green'],
  ['OTHER', 'Other', 'more', 'slate'],
];
const META = Object.fromEntries(KINDS.map(([k, l, i, t]) => [k, { label: l, icon: i, tone: t }]));

/**
 * Har kism apne hi sawaal poochti hai — sab ke liye ek jaisa form nahi.
 *
 *  person  — kis ko diya (mazdoor / admin ka naam)
 *  period  — kis mahine ka (tankhwah, bijli, kiraya)
 *  scope   — dukaan ka ya ghar ka (sirf bijli aur kiraya par)
 *  ownTitle— user khud unwaan likhe (sirf "Other")
 */
const FORM: Record<
  string,
  { person?: string; period?: boolean; scope?: boolean; ownTitle?: boolean; hint?: string }
> = {
  LABOUR: { person: "Worker's name", hint: 'Who did the work and how much was paid' },
  SALARY: { person: "Admin's name", period: true, hint: 'Whose salary, and for which month' },
  ELECTRICITY: { period: true, scope: true, hint: 'Shop or home bill, and for which month' },
  RENT: { period: true, scope: true, hint: 'Shop or home rent, and for which month' },
  FUEL: { hint: 'How much petrol was put in the bike' },
  FOOD: { hint: "How much today's food cost" },
  GUEST: { person: "Guest's name", hint: 'What was spent on a guest' },
  OTHER: { ownTitle: true, hint: 'Anything else' },
};

/** Aaj ka mahina "YYYY-MM" ki shakl mein. */
function thisMonth() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export default function ExpensesPage() {
  const { notify } = useApp();
  const { isCEO } = useAuth();
  const [d, setD] = useState<any>(null);
  const [drawer, setDrawer] = useState(false);
  const [preset, setPreset] = useState('LABOUR');

  const load = useCallback(() => {
    liveGet('expenses', '/expenses', setD).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!d) return <Spinner label="Loading expenses…" />;

  const t = d.today;
  const m = d.month;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      {/* ── Aaj ka cash hisaab ── */}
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
          <Icon name="wallet" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="agp-fz agp-banner-title" style={{ fontSize: 21, fontWeight: 700, color: '#fff' }}>
            Expenses
          </div>
          <div style={{ fontSize: 12.5, color: '#9fd3b6', marginTop: 3 }}>
            Daily and monthly spending · cash left from today&apos;s sales
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="agp-bnstats" style={{ display: 'flex', gap: 11, flexWrap: 'wrap' }}>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Cash Sales Today</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#7fe6ad', marginTop: 2 }}>{money(t.cashSales)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Cash Spent</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#f3a99b', marginTop: 2 }}>− {money(t.expensesCash ?? t.expenses)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.14)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Cash In Hand</div>
            <div className="agp-fz agp-num" style={{ fontSize: 20, fontWeight: 700, color: t.cashInHand >= 0 ? 'var(--gold-300)' : '#f3a99b', marginTop: 2 }}>
              {money(t.cashInHand)}
            </div>
          </div>
          {/* Online ki apni taraf — kharcha bank se bhi jata hai */}
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Online Spent</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#f3a99b', marginTop: 2 }}>− {money(t.expensesOnline ?? 0)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.12)', border: '1px solid rgba(255,255,255,.14)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Online Left</div>
            <div className="agp-fz agp-num" style={{ fontSize: 20, fontWeight: 700, color: (t.onlineInHand ?? 0) >= 0 ? '#a9c7e3' : '#f3a99b', marginTop: 2 }}>
              {money(t.onlineInHand ?? 0)}
            </div>
          </div>
        </div>
      </div>

      {/* Hisaab ki wazahat — taake number par bharosa rahe */}
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px',
          borderRadius: 13, background: 'var(--surface2)', border: '1px solid var(--line2)',
          fontSize: 12.5, color: 'var(--text2)', flexWrap: 'wrap',
        }}
      >
        <span style={{ color: 'var(--text3)' }}><Icon name="scale" size={16} /></span>
        {t.openingCash > 0 && (
          <>
            <span>Opening cash <b className="agp-num">{money(t.openingCash)}</b></span>
            <span style={{ color: 'var(--text3)' }}>+</span>
          </>
        )}
        <span>Cash sales <b className="agp-num" style={{ color: 'var(--green-600)' }}>{money(t.cashSales)}</b></span>
        <span style={{ color: 'var(--text3)' }}>−</span>
        <span>Cash expenses <b className="agp-num" style={{ color: 'var(--danger)' }}>{money(t.expensesCash ?? t.expenses)}</b></span>
        <span style={{ color: 'var(--text3)' }}>=</span>
        <span><b className="agp-num" style={{ color: 'var(--gold-600)' }}>{money(t.cashInHand)}</b> in hand</span>
        <span style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: 'var(--text3)' }}>
          Online expenses do not come out of the till.
        </span>
      </div>

      {/* Online ki apni ginti — jab bhi online par kuch hua ho */}
      {((t.onlineSales ?? 0) > 0 || (t.expensesOnline ?? 0) > 0) && (
        <div
          style={{
            padding: '12px 16px', borderRadius: 13, background: 'var(--info-100)',
            border: '1px solid var(--line2)', fontSize: 12.5, color: 'var(--text2)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--info)' }}><Icon name="card" size={16} /></span>
            <span>Online sales <b className="agp-num" style={{ color: 'var(--green-600)' }}>{money(t.onlineSales ?? 0)}</b></span>
            <span style={{ color: 'var(--text3)' }}>−</span>
            <span>Online expenses <b className="agp-num" style={{ color: 'var(--danger)' }}>{money(t.expensesOnline ?? 0)}</b></span>
            <span style={{ color: 'var(--text3)' }}>=</span>
            <span><b className="agp-num" style={{ color: 'var(--info)' }}>{money(t.onlineInHand ?? 0)}</b> online</span>
          </div>

          {/* Kis account se gaya — "online" ek jagah nahi hoti */}
          {(t.onlineExpenseBanks ?? []).length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--line2)' }}>
              <span style={{ fontSize: 10.5, color: 'var(--text3)', fontWeight: 700, letterSpacing: '.1em' }}>OUT OF</span>
              {t.onlineExpenseBanks.map((b: any) => (
                <span
                  key={b.name}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6,
                    fontSize: 11.5, padding: '4px 11px', borderRadius: 20,
                    background: 'var(--surface)', border: '1px solid var(--line2)',
                  }}
                >
                  <Icon name="bank" size={12} />
                  {b.name}
                  <b className="agp-num" style={{ color: 'var(--danger)' }}>− {money(b.amount)}</b>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Is mahine ka kharcha ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
        {[
          ['This Month', m.expenses, 'chart', 'danger'],
          ['Shop', m.shop, 'receipt', 'gold'],
          ['Home', m.home, 'home', 'info'],
          ['Monthly Bills', m.recurring, 'calendar', 'slate'],
          ['Daily', m.daily, 'clock', 'green'],
        ].map(([label, val, ic, tn]: any) => {
          const [fg, bg] = tone(tn);
          return (
            <Card key={label} pad={14}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 8 }}>
                <span style={{ width: 28, height: 28, borderRadius: 9, display: 'grid', placeItems: 'center', color: fg, background: bg }}>
                  <Icon name={ic} size={15} />
                </span>
                <span style={{ fontSize: 11.5, color: 'var(--text2)' }}>{label}</span>
              </div>
              <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700 }}>{money(val)}</div>
            </Card>
          );
        })}
      </div>

      {/* ── Kism ke hisaab se ── */}
      {m.byKind.length > 0 && (
        <Card pad={18}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>This Month by Category</div>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 14 }}>
            Where the money went
          </div>
          {/*
            Gol shakal aur list ek sath. List batati hai kis par kitna gaya;
            gol shakal batati hai kis ne mahina bhara. Rang wohi jo list ke
            nishanon par hain, is liye dono ek doosre se mil jate hain.
          */}
          <div className="agp-donutcard" style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <Donut
              slices={m.byKind.map((k: any) => ({
                label: k.label,
                value: k.amount,
                color: tone((META[k.kind] || META.OTHER).tone)[0],
              }))}
              centerValue={money(m.expenses)}
              centerLabel="this month"
            />
            <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 9 }}>
            {m.byKind.map((k: any) => {
              const meta = META[k.kind] || META.OTHER;
              const [fg, bg] = tone(meta.tone);
              const pct = m.expenses > 0 ? Math.round((k.amount / m.expenses) * 100) : 0;
              return (
                <div key={k.kind} style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  <span style={{ width: 32, height: 32, flex: 'none', borderRadius: 10, display: 'grid', placeItems: 'center', color: fg, background: bg }}>
                    <Icon name={meta.icon} size={15} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                      <span style={{ fontWeight: 600 }}>{k.label} <span style={{ color: 'var(--text3)', fontWeight: 400 }}>· {k.count}</span></span>
                      <span className="agp-num" style={{ fontWeight: 700 }}>{money(k.amount)}</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 4, background: 'var(--line2)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${pct}%`, background: fg, borderRadius: 4 }} />
                    </div>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text3)', width: 34, textAlign: 'right' }}>{pct}%</span>
                </div>
              );
            })}
            </div>
          </div>
        </Card>
      )}

      {/* ── Quick add ── */}
      <Card pad={14}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em', marginRight: 4 }}>
            Add expense
          </span>
          {KINDS.map(([k, label, ic]) => (
            <Button key={k} variant="ghost" icon={ic} onClick={() => { setPreset(k); setDrawer(true); }}>
              {label}
            </Button>
          ))}
        </div>
      </Card>

      {/* ── List ── */}
      <Card pad={0}>
        {d.expenses.length === 0 ? (
          <div style={{ padding: 20 }}>
            <EmptyState icon="wallet" title="No expenses yet" body="Record what the shop spends — labour, salaries, bills, rent, fuel and food." />
          </div>
        ) : (
          d.expenses.map((e: any) => {
            const meta = META[e.kind] || META.OTHER;
            const [fg, bg] = tone(meta.tone);
            return (
              <div key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '13px 18px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap' }}>
                <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, display: 'grid', placeItems: 'center', color: fg, background: bg }}>
                  <Icon name={meta.icon} size={18} />
                </span>
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13.5, fontWeight: 700 }}>{e.title}</span>
                    <span style={{ fontSize: 10, fontWeight: 700, color: fg, background: bg, borderRadius: 20, padding: '2px 8px' }}>
                      {e.kindLabel}
                    </span>
                    {e.scope === 'HOME' && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--info)', background: 'var(--info-100)', borderRadius: 20, padding: '2px 8px' }}>
                        Home
                      </span>
                    )}
                    {/* Mill ka kharcha — dukaan ke golak aur munafe se bahar */}
                    {e.scope === 'MILL' && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--gold-600)', background: 'var(--gold-100)', borderRadius: 20, padding: '2px 8px' }}>
                        Mill
                      </span>
                    )}
                    {e.monthly && (
                      <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--slate-600)', background: 'var(--line2)', borderRadius: 20, padding: '2px 8px' }}>
                        Monthly
                      </span>
                    )}
                  </div>
                  {(e.paidTo || e.note) && (
                    <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 2 }}>
                      {[e.paidTo && `Paid to ${e.paidTo}`, e.note].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 3, display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span>{dtfmt(e.date)}</span>
                    <span>·</span>
                    <span>by {e.byName || '—'}</span>
                    <SourceTag source={e.source} />
                  </div>
                </div>
                <span className="agp-fz agp-num" style={{ fontSize: 17, fontWeight: 700, color: 'var(--danger)', whiteSpace: 'nowrap' }}>
                  − {money(e.amount)}
                </span>
              </div>
            );
          })
        )}
      </Card>

      <ExpenseDrawer
        open={drawer}
        preset={preset}
        onClose={() => setDrawer(false)}
        onSaved={(res) => { setD(res); notify('Expense recorded', '', 'gold'); }}
      />
    </div>
  );
}

function ExpenseDrawer({
  open, preset, onClose, onSaved,
}: {
  open: boolean;
  preset: string;
  onClose: () => void;
  onSaved: (d: any) => void;
}) {
  const [kind, setKind] = useState('LABOUR');
  const [scope, setScope] = useState<'SHOP' | 'HOME' | 'MILL'>('SHOP');
  // Paisa kahan se gaya — golak se ya online account se
  const [method, setMethod] = useState<'CASH' | 'ONLINE'>('CASH');
  // Online gaya to kis account se
  const [bankId, setBankId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [paidTo, setPaidTo] = useState('');
  const [period, setPeriod] = useState(thisMonth());
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setKind(preset);
    setScope('SHOP');
    setMethod('CASH');
    setBankId('');
    setTitle('');
    setAmount('');
    setPaidTo('');
    setPeriod(thisMonth());
    setNote('');
    setErr('');
  }, [open, preset]);

  const f = FORM[kind] ?? FORM.OTHER;
  // Kiraya, bijli aur tankhwah hamesha mahana hote hain — user se poochne ki
  // zarurat nahi, khud tay ho jata hai.
  const monthly = ['RENT', 'ELECTRICITY', 'SALARY'].includes(kind);

  const save = async () => {
    if (n(amount) <= 0) { setErr('Enter a valid amount.'); return; }
    if (method === 'ONLINE' && !bankId) {
      setErr('Choose the account this is paid from.');
      return;
    }
    if (f.ownTitle && !title.trim()) { setErr('Please describe the expense.'); return; }
    if (f.person && !paidTo.trim()) { setErr(`Enter the ${f.person.toLowerCase()}.`); return; }
    setBusy(true);
    setErr('');
    try {
      const res = await api.post('/expenses', {
        kind,
        scope,
        title: f.ownTitle ? title.trim() : undefined,
        amount: n(amount),
        method,
        bankAccountId: method === 'ONLINE' ? bankId : undefined,
        paidTo: f.person ? paidTo.trim() : undefined,
        period: f.period ? period : undefined,
        note: note.trim() || undefined,
        monthly,
      });
      onSaved(res);
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Add Expense"
      sub={f.hint || "Comes out of today's cash sales"}
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Save Expense'}
        </Button>
      }
    >
      {err && (
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', borderRadius: 10, padding: '9px 12px', marginBottom: 14 }}>
          {err}
        </div>
      )}

      <Field label="Category">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
          {KINDS.map(([k, label, ic]) => {
            const on = kind === k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '8px 12px', borderRadius: 11, cursor: 'pointer',
                  fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                  border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                  background: on ? 'var(--green-100)' : 'var(--surface2)',
                  color: on ? 'var(--green-700)' : 'var(--text2)',
                }}
              >
                <Icon name={ic} size={14} />{label}
              </button>
            );
          })}
        </div>
      </Field>

      {/*
        Kharcha KIS KHATE ka hai.

        Pehle ye sawal sirf bijli aur kiraye par poochha jata tha, kyunki
        baqi sab dukaan ka hi hota tha. Mill ka khata khulne se ye baat
        badal gayi: mazdoori, bardana, diesel — har kism ka kharcha mill
        par bhi hota hai, aur us ko dukaan ke khate mein ginna dono hisaab
        ghalat kar deta.

        Mill ka kharcha na golak se katta hai aur na rozana munafe mein se
        (dekhein `ExpenseScope`) — us ka apna jorh Stock Management ke Rice
        Processing wale hisse par nazar aata hai.
      */}
      <Field label="Which account">
        <div style={{ display: 'flex', gap: 7 }}>
            {(['SHOP', 'HOME', 'MILL'] as const).map((s) => {
              const on = scope === s;
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScope(s)}
                  style={{
                    flex: 1, padding: '9px', borderRadius: 11, cursor: 'pointer',
                    fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                    border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                    background: on ? 'var(--green-100)' : 'var(--surface2)',
                    color: on ? 'var(--green-700)' : 'var(--text2)',
                  }}
                >
                  {s === 'SHOP' ? 'Shop' : s === 'HOME' ? 'Home' : 'Mill'}
                </button>
              );
            })}
        </div>
        {scope === 'MILL' && (
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>
            Mill costs stay out of the shop&apos;s till and daily profit.
          </div>
        )}
      </Field>

      {f.person && (
        <Field label={`${f.person} *`}>
          <input
            autoFocus
            value={paidTo}
            onChange={(e) => setPaidTo(e.target.value)}
            placeholder={kind === 'SALARY' ? 'e.g. Mohsin' : 'e.g. Akram'}
            style={inputStyle}
          />
        </Field>
      )}

      {f.period && (
        <Field label="For which month">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            style={inputStyle}
          />
        </Field>
      )}

      {f.ownTitle && (
        <Field label="What was it for? *">
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Repair work"
            style={inputStyle}
          />
        </Field>
      )}

      {/* Kahan se gaya — golak sirf cash wale kharche se halka hota hai */}
      <Field label="Paid from">
        <div style={{ display: 'flex', gap: 7 }}>
          {(['CASH', 'ONLINE'] as const).map((m) => {
            const on = method === m;
            return (
              <button
                key={m}
                type="button"
                onClick={() => setMethod(m)}
                style={{
                  flex: 1, padding: '9px', borderRadius: 11, cursor: 'pointer',
                  fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                  border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                  background: on ? 'var(--green-100)' : 'var(--surface2)',
                  color: on ? 'var(--green-700)' : 'var(--text2)',
                }}
              >
                {m === 'CASH' ? 'Cash' : 'Online'}
              </button>
            );
          })}
        </div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6 }}>
          {method === 'CASH'
            ? 'This comes out of the cash in hand.'
            : 'This comes out of a bank account — the cash in hand is untouched.'}
        </div>
      </Field>

      {/* Online gaya to kis account se — warna paisa kahin se nikalta hua
          nazar hi nahi aata aur bank ka balance ghalat reh jata hai */}
      {method === 'ONLINE' && (
        <BankPicker
          value={bankId}
          onChange={setBankId}
          hint="This amount will go out of that account."
        />
      )}

      <Field label="Amount (Rs) *">
        <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
      </Field>

      <Field label="Note">
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" style={inputStyle} />
      </Field>

      {monthly && (
        <div style={{ fontSize: 11.5, color: 'var(--text3)', lineHeight: 1.6 }}>
          Saved as a <b>monthly</b> expense, so it is shown separately from daily spending.
        </div>
      )}
    </Drawer>
  );
}
