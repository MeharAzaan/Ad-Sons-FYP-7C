'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money, num } from '@/lib/format';
import { Spinner } from '@/components/ui';
import { ShopBanner, ViewOnly } from '@/components/shop-banner';
import { shopDay, shopDayAgo, shopMonthStart } from '@/lib/day';
import { ProfitChart } from '@/components/profit-chart';

/**
 * Dukaan ka nafa nuqsan — website par sirf dekhne ke liye.
 *
 * Hisaab wahi jo software mein hai: bikri par jo munafa bana, us mein se us
 * arse ke kharche manha. Udhaar ki bikri ka munafa bhi ginta hai (maal ja
 * chuka), is liye "kitna waqai haath mein aaya" alag se neeche.
 */

const pretty = (s: string) => {
  const [y, m, dd] = s.split('-').map(Number);
  if (!y || !m || !dd) return s;
  return new Date(y, m - 1, dd).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

type Preset = 'today' | 'week' | 'month' | 'custom';
const PRESETS: [Preset, string][] = [
  ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom'],
];

const grid: React.CSSProperties = {
  display: 'grid', gap: 14,
  gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
  alignItems: 'stretch',
};

function Stat({
  label, sub, value, color, icon, big,
}: {
  label: string; sub?: string; value: string; color: string; icon: string; big?: boolean;
}) {
  return (
    <div
      style={{
        borderRadius: 16, border: `1px solid ${big ? color : 'var(--line)'}`,
        background: 'var(--surface)', padding: '15px 16px 16px',
        display: 'flex', flexDirection: 'column',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <span
          style={{
            width: 30, height: 30, flex: 'none', borderRadius: 9,
            display: 'grid', placeItems: 'center', color, background: 'var(--surface2)',
          }}
        >
          <Icon name={icon} size={15} />
        </span>
        <span style={{ fontSize: 13.5, fontWeight: 700 }}>{label}</span>
      </div>
      <div
        className="agp-num"
        style={{ fontSize: big ? 29 : 25, fontWeight: 700, lineHeight: 1.15, marginTop: 12, color }}
      >
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>
          {sub}
        </div>
      )}
    </div>
  );
}

export default function ProfitPage() {
  const [preset, setPreset] = useState<Preset>('today');
  const [from, setFrom] = useState(shopDay());
  const [to, setTo] = useState(shopDay());
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');

  const load = useCallback((f: string, t: string) => {
    api.get(`/shop/profit?from=${f}&to=${t}`).then(setD).catch(() => setErr('Could not load the report.'));
  }, []);
  useEffect(() => { load(from, to); }, [load, from, to]);

  const pick = (p: Preset) => {
    setPreset(p);
    if (p === 'custom') return;
    const today = shopDay();
    if (p === 'week') { setFrom(shopDayAgo(6)); setTo(today); }
    else if (p === 'month') { setFrom(shopMonthStart()); setTo(today); }
    else { setFrom(today); setTo(today); }
  };

  if (err) return <div className="err">{err}</div>;
  if (!d) return <Spinner label="Working out the profit…" />;

  /*
   * Kissan card ki kamayi — maal ke munafe se alag, magar net ka hissa.
   *
   * Ye khana yahan pehle THA HI NAHI, aur us ki wajah se website aur POS do
   * alag net profit dikha rahe the. Ek hi sawal ke do jawab — aur farq utna
   * hi jitni us din card par kamayi hui ho.
   */
  const cardFees = d.kissan?.fee ?? 0;
  // Net sifar par ruk jata hai — kharcha munafe se zyada ho to baqi asal
  // maal ke paisay se jata hai, aur wo alag se dikhaya jata hai
  const net = (d.netKept ?? d.net ?? 0) + cardFees;
  const fromSales = d.fromSales ?? 0;
  const netColor = fromSales > 0 ? 'var(--gold-600)' : 'var(--green-600)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      <ShopBanner
        icon="scale"
        title="Profit"
        sub="Profit on sales, less shop expenses"
        stats={[
          { l: 'Sales', v: money(d.totalSales ?? 0) },
          { l: 'Gross profit', v: money(d.grossProfit ?? 0), c: '#7fe6ad' },
          { l: 'Expenses', v: money(d.expenses ?? 0), c: '#f0a898' },
          { l: 'Net profit', v: money(net), c: '#7fe6ad' },
          ...(fromSales > 0 ? [{ l: 'From sales money', v: money(fromSales), c: 'var(--gold-300)' }] : []),
        ]}
      />

      <ViewOnly what="recording sales, expenses and returns" />

      {/* ---- arsa ---- */}
      <div
        style={{
          display: 'flex', gap: 9, flexWrap: 'wrap', alignItems: 'center',
          padding: 14, borderRadius: 16, border: '1px solid var(--line)',
          background: 'var(--surface)',
        }}
      >
        {PRESETS.map(([k, label]) => {
          const on = preset === k;
          return (
            <button
              key={k}
              onClick={() => pick(k)}
              style={{
                padding: '8px 14px', borderRadius: 11, cursor: 'pointer',
                fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                background: on ? 'var(--green-100)' : 'var(--surface2)',
                color: on ? 'var(--green-700)' : 'var(--text2)',
              }}
            >
              {label}
            </button>
          );
        })}
        <div style={{ flex: 1 }} />
        <div style={{ fontSize: 12, color: 'var(--text3)' }}>
          Showing <b style={{ color: 'var(--text2)' }}>{pretty(from)} – {pretty(to)}</b>
        </div>

        {preset === 'custom' && (
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', width: '100%', marginTop: 4 }}>
            <label style={{ display: 'block' }}>
              <span style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: 'var(--text3)', marginBottom: 4 }}>
                FROM
              </span>
              <input
                type="date" value={from} max={to}
                onChange={(e) => setFrom(e.target.value)}
                style={{ ...(({} as React.CSSProperties)), padding: '9px 11px', borderRadius: 11, border: '1px solid var(--line)', background: 'var(--surface2)', color: 'var(--text)', fontFamily: 'inherit', fontSize: 13 }}
              />
            </label>
            <label style={{ display: 'block' }}>
              <span style={{ display: 'block', fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: 'var(--text3)', marginBottom: 4 }}>
                TO
              </span>
              <input
                type="date" value={to} min={from} max={shopDay()}
                onChange={(e) => setTo(e.target.value)}
                style={{ padding: '9px 11px', borderRadius: 11, border: '1px solid var(--line)', background: 'var(--surface2)', color: 'var(--text)', fontFamily: 'inherit', fontSize: 13 }}
              />
            </label>
          </div>
        )}
      </div>

      {/*
        Arse ka har din alag. Upar ke hindse jorh batate hain; ye batata hai
        ke munafa kis din bana aur kis din kharche mein chala gaya.
      */}
      <ProfitChart days={d.days ?? []} />

      {/* ---- teen tareeqe ---- */}
      <div style={grid}>
        {([
          ['Cash', d.cash, 'var(--green-600)', 'dollar', ''],
          ['Online', d.online, 'var(--info)', 'card', ''],
          ['Credit Khata', d.credit, 'var(--gold-600)', 'wallet', 'payment due later'],
        ] as const).map(([label, leg, color, icon, hint]) => (
          <div
            key={label}
            style={{
              borderRadius: 16, border: '1px solid var(--line)',
              background: 'var(--surface)', padding: '15px 16px 16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <span
                style={{
                  width: 38, height: 38, flex: 'none', borderRadius: 11,
                  display: 'grid', placeItems: 'center', color, background: 'var(--surface2)',
                }}
              >
                <Icon name={icon} size={18} />
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{label}</div>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 1 }}>
                  {num(leg?.bills ?? 0)} bill{(leg?.bills ?? 0) === 1 ? '' : 's'}
                  {hint ? ' · ' + hint : ''}
                </div>
              </div>
            </div>
            {/* Har tareeqe ka apna poora hisaab — gross, kharcha, net. Kharcha
                wahin se katta hai jahan se gaya: golak ka cash se, bank ka
                online se. */}
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.14em', color: 'var(--text3)', marginTop: 14 }}>
              NET PROFIT
            </div>
            <div
              className="agp-num"
              style={{
                fontSize: 26, fontWeight: 700, marginTop: 2,
                color: (leg?.net ?? 0) < 0 ? 'var(--danger)' : color,
              }}
            >
              {money(leg?.net ?? leg?.profit ?? 0)}
            </div>

            <div style={{ marginTop: 12, paddingTop: 11, borderTop: '1px solid var(--line2)', display: 'grid', gap: 6, fontSize: 11.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--text3)' }}>Sales</span>
                <span className="agp-num" style={{ fontWeight: 700 }}>{money(leg?.sales ?? 0)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--text3)' }}>Gross profit</span>
                <span className="agp-num" style={{ fontWeight: 700 }}>{money(leg?.profit ?? 0)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ color: 'var(--text3)' }}>Expenses</span>
                <span className="agp-num" style={{ fontWeight: 700, color: (leg?.expenses ?? 0) > 0 ? 'var(--danger)' : 'var(--text3)' }}>
                  {(leg?.expenses ?? 0) > 0 ? `− ${money(leg.expenses)}` : money(0)}
                </span>
              </div>

              {/* Kharcha munafe se zyada nikla — baqi asal maal ke paisay se
                  gaya. Ye baat chhupi nahi rehni chahiye. */}
              {(leg?.fromSales ?? 0) > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, paddingLeft: 10, fontSize: 11 }}>
                    <span style={{ color: 'var(--text3)' }}>· from profit</span>
                    <span className="agp-num">− {money(leg.fromProfit)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, paddingLeft: 10, fontSize: 11 }}>
                    <span style={{ color: 'var(--gold-600)', fontWeight: 700 }}>· from sales money</span>
                    <span className="agp-num" style={{ color: 'var(--gold-600)', fontWeight: 700 }}>
                      − {money(leg.fromSales)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {(leg?.fromSales ?? 0) > 0 && (
              <div style={{ marginTop: 10, padding: '8px 11px', borderRadius: 10, background: 'var(--gold-100)', fontSize: 11, color: 'var(--text2)', lineHeight: 1.5 }}>
                All the profit went on expenses, and <b>{money(leg.fromSales)}</b> more
                came out of the money meant for restocking.
              </div>
            )}

            {/* Online kharcha kis account se gaya */}
            {label === 'Online' && (d.onlineExpenseBanks ?? []).length > 0 && (
              <div style={{ marginTop: 9, paddingTop: 9, borderTop: '1px dashed var(--line2)', display: 'grid', gap: 4 }}>
                {d.onlineExpenseBanks.map((b: any) => (
                  <div key={b.name} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11, color: 'var(--text3)' }}>
                    <span>{b.name}</span>
                    <span className="agp-num">− {money(b.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* ---- gross / kharche / net ---- */}
      <div style={grid}>
        <Stat
          label="Gross Profit"
          sub="Earned on sales, before expenses"
          value={money(d.grossProfit ?? 0)}
          color="var(--green-600)"
          icon="up"
        />
        {/*
          Kissan card — sirf us waqt jab is arse mein kuch hua ho.

          Rozana nazar aane wali khali lakeer nazar ko us ka aadi kar deti hai,
          aur phir jab wahan waqai hindsa aata hai to wo bhi nazar nahi aata.
        */}
        {cardFees > 0 && (
          <Stat
            label="Kissan Card"
            sub={`Our fee on ${num(d.kissan?.count ?? 0)} withdrawal${(d.kissan?.count ?? 0) === 1 ? '' : 's'} · ${money(d.kissan?.amount ?? 0)} taken from cards`}
            value={money(cardFees)}
            color="var(--green-600)"
            icon="card"
          />
        )}
        <Stat
          label="Shop Expenses"
          sub={
            (d.expensesCash ?? 0) > 0 || (d.expensesOnline ?? 0) > 0
              ? `Cash ${money(d.expensesCash ?? 0)} · Online ${money(d.expensesOnline ?? 0)}`
              : 'Paid out of the shop'
          }
          value={`− ${money(d.expenses ?? 0)}`}
          color="var(--danger)"
          icon="down"
        />
        <Stat
          label="Net Profit"
          sub={
            fromSales > 0
              ? `All the profit went on expenses, and ${money(fromSales)} more came out of the money meant for restocking.`
              : 'What is left after expenses'
          }
          value={money(net)}
          color={netColor}
          icon="scale"
          big
        />
      </div>

      {/* ---- udhaar ka paisa ---- */}
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.14em', color: 'var(--text3)', marginTop: 4 }}>
        CREDIT RECOVERY
      </div>
      <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.55, maxWidth: 760, marginTop: -8 }}>
        The profit above already counts credit sales — the goods have gone out
        and the profit is earned. Shown here is the money that has actually come in.
        {/* Do khate alag — wo do alag karobar hain */}
        {(d.recovered?.total ?? 0) > 0 && (
          <>
            {' '}Of {money(d.recovered.total)} recovered,{' '}
            <b>{money(d.recovered.traders)}</b> came from Traders and{' '}
            <b>{money(d.recovered.shop)}</b> from Commission Shop customers.
          </>
        )}
      </div>
      <div style={grid}>
        {/*
          Paisa KAHAN aaya — aur kahan nahi aaya.

          "Online" ke khane mein wo raqam bhi chali jati thi jo hamare haath se
          guzri hi nahi (khareedar ne seedha supplier ko bhej di, ya maal us ke
          apne denday se kat gaya), halanke upar likha hai "the money that has
          actually come in".

          Khana sirf us raaste ka jo is arse mein chala ho.
        */}
        {([
          ['Received — Cash', d.recovered?.cash ?? 0, 'var(--green-600)', 'dollar', 'This period'],
          ['Received — Bank', d.recovered?.bank ?? 0, 'var(--info)', 'card', 'This period'],
          ['Received — Kissan card', d.recovered?.kissan ?? 0, 'var(--gold-600)', 'card', 'This period'],
          ['Settled against accounts', d.recovered?.adjusted ?? 0, 'var(--text2)', 'refresh', 'No money came in'],
        ] as [string, number, string, string, string][])
          .filter(([, v]) => v > 0)
          .map(([label, v, color, icon, sub]) => (
            <Stat key={label} label={label} sub={sub} value={money(v)} color={color} icon={icon} />
          ))}
        <Stat
          label="Still Owed"
          sub="Everything owed as of today — not just this period"
          value={money(d.outstanding ?? 0)}
          color={(d.outstanding ?? 0) > 0 ? 'var(--gold-600)' : 'var(--green-600)'}
          icon="wallet"
        />
      </div>

      <Ledger d={d} net={net} cardFees={cardFees} />
    </div>
  );
}

/**
 * Munafe ka khata — lakeer dar lakeer, kahan se aaya.
 *
 * Upar wale khane batate hain KITNA, aur ye batata hai KAHAN SE. Dono alag
 * sawal hain: kul hindsa dekh kar agla sawal hamesha yehi banta hai ke is mein
 * maal ka kitna hai aur card ka kitna, aur maal wale mein cash ka kitna aur
 * udhaar ka kitna.
 *
 * UDHAAR DO KHATON MEIN BAANTA HAI — dukaan ka apna customer aur commission
 * shop ka grower. Dono par udhaar chalta hai magar hisaab alag jagah rehta
 * hai, aur ek hindsa dekh kar wo sawal kabhi hal nahi hota.
 */
function Ledger({ d, net, cardFees }: { d: any; net: number; cardFees: number }) {
  const r2 = (x: number) => Math.round(x * 100) / 100;
  const books = d.creditBooks;
  const cash = d.cash ?? { sales: 0, profit: 0, bills: 0 };
  const online = d.online ?? { sales: 0, profit: 0, bills: 0 };
  const credit = d.credit ?? { sales: 0, profit: 0, bills: 0 };
  const goods = r2(cash.profit + online.profit + credit.profit);
  const earned = r2(goods + cardFees);

  const Line = ({
    label, sub, value, color, bold, deep, top,
  }: {
    label: string; sub?: string; value: string;
    color?: string; bold?: boolean; deep?: boolean; top?: boolean;
  }) => (
    <div
      style={{
        display: 'flex', alignItems: 'baseline', gap: 12,
        padding: deep ? '6px 0 6px 26px' : '9px 0',
        borderTop: top ? '1px solid var(--line)' : 'none',
      }}
    >
      <span style={{ flex: 1, minWidth: 0, fontSize: deep ? 12.5 : 13.5, fontWeight: bold ? 700 : 500 }}>
        {label}
        {sub && (
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)', marginTop: 1, fontWeight: 400 }}>
            {sub}
          </span>
        )}
      </span>
      <span
        className="agp-num"
        style={{ fontSize: bold ? 15.5 : 13.5, fontWeight: 700, color: color ?? 'var(--text1)', whiteSpace: 'nowrap' }}
      >
        {value}
      </span>
    </div>
  );

  const Head = ({ children }: { children: React.ReactNode }) => (
    <div
      style={{
        fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em',
        textTransform: 'uppercase', color: 'var(--text3)', margin: '12px 0 2px',
      }}
    >
      {children}
    </div>
  );

  return (
    <>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.14em', color: 'var(--text3)', marginTop: 4 }}>
        PROFIT LEDGER
      </div>
      <div style={{ fontSize: 12, color: 'var(--text3)', lineHeight: 1.55, maxWidth: 760, marginTop: -8 }}>
        Where the profit came from. Every line shows the sales it was earned on,
        so a big number and a thin margin never look the same.
      </div>

      <div style={{ borderRadius: 16, border: '1px solid var(--line)', background: 'var(--surface)', padding: '6px 18px 14px', maxWidth: 760 }}>
        <Head>Selling goods</Head>
        <Line
          label="Cash"
          sub={`${money(cash.sales)} sold · ${num(cash.bills)} bill${cash.bills === 1 ? '' : 's'}`}
          value={money(cash.profit)}
          color="var(--green-600)"
        />
        <Line
          label="Online"
          sub={`${money(online.sales)} sold · ${num(online.bills)} bill${online.bills === 1 ? '' : 's'}`}
          value={money(online.profit)}
          color="var(--info)"
          top
        />
        <Line
          label="Credit khata"
          sub={`${money(credit.sales)} sold · ${num(credit.bills)} bill${credit.bills === 1 ? '' : 's'}`}
          value={money(credit.profit)}
          color="var(--gold-600)"
          top
        />
        {/*
          Purane server par ye tafseel hai hi nahi, aur us soorat mein ye do
          lakeerein chhup jati hain. Sifar likh dena us se bura hota: wo jhoot
          bolta hai.
        */}
        {books && (
          <>
            <Line deep label="Shop customers" sub={`${money(books.shop.sales)} sold`} value={money(books.shop.profit)} color="var(--text2)" />
            <Line deep label="Commission shop" sub={`${money(books.commission.sales)} sold`} value={money(books.commission.profit)} color="var(--text2)" />
          </>
        )}
        <Line label="Earned on goods" value={money(goods)} color="var(--green-600)" bold top />

        {cardFees > 0 && (
          <>
            <Head>Other earnings</Head>
            <Line
              label="Kissan card"
              sub={`Our fee on ${num(d.kissan?.count ?? 0)} withdrawal${(d.kissan?.count ?? 0) === 1 ? '' : 's'} · ${money(d.kissan?.amount ?? 0)} taken from cards`}
              value={money(cardFees)}
              color="var(--green-600)"
            />
          </>
        )}

        <Line label="Everything earned" value={money(earned)} bold top />
        <Line
          label="Shop expenses"
          sub={
            (d.expensesCash ?? 0) > 0 || (d.expensesOnline ?? 0) > 0
              ? `Cash ${money(d.expensesCash ?? 0)} · Online ${money(d.expensesOnline ?? 0)}`
              : 'Paid out of the shop'
          }
          value={(d.expenses ?? 0) > 0 ? '− ' + money(d.expenses) : money(0)}
          color={(d.expenses ?? 0) > 0 ? 'var(--danger)' : 'var(--text3)'}
        />

        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 8, padding: '12px 14px', borderRadius: 12, background: 'var(--green-100)' }}>
          <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: 'var(--green-700)' }}>Net profit</span>
          <span className="agp-num" style={{ fontSize: 20, fontWeight: 700, color: 'var(--green-700)' }}>{money(net)}</span>
        </div>
      </div>
    </>
  );
}
