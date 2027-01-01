'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money, num, dtfmt } from '@/lib/format';
import { Spinner, EmptyState, Pill } from '@/components/ui';
import { ShopBanner, ViewOnly } from '@/components/shop-banner';

/**
 * WASOOLI — udhaar wapas aaya kitna.
 *
 * Wohi safha jo counter wale software par hai. Dukaan har roz maal udhaar par
 * bhejti hai, aur us ka wapas aana apne aap mein ek alag kaam hai: us ka
 * munafa us din gina ja chuka tha jab maal gaya tha, magar paisa aaj aata hai.
 *
 * DO KHATE, ALAG ALAG — wo do alag karobar hain aur un ka jorh kisi sawal ka
 * jawab nahi deta.
 *
 * Hindse server se bane bane aate hain (`RecoveryService`), yahan dobara nahi
 * ginte — wohi hisaab jo POS par aur dukaan band karne wale paigham par
 * chalta hai. Teen jagah ek hindsa, kyunki wo hai hi EK.
 */

type Source = 'CASH' | 'BANK' | 'KISSAN' | 'ADJUSTED';
type Side = 'TRADERS' | 'SHOP';

type Way = { source: Source; via: string; amount: number; count: number };

type Totals = {
  total: number; traders: number; shop: number;
  cash: number; bank: number; kissan: number; adjusted: number;
  count: number; ways: Way[];
};

type Row = {
  id: string; side: Side; source: Source;
  customerId: string | null; customerName: string; code: string;
  amount: number; via: string; note: string; date: string; byName: string;
};

type Data = {
  days: number;
  spans: Record<'1' | '7' | '30', Totals>;
  summary: Totals;
  rows: Row[];
  byCustomer: {
    side: Side; customerId: string | null; name: string; code: string;
    amount: number; count: number; ways: Way[];
  }[];
};

const DAYS: [number, string][] = [
  [1, 'Today'],
  [7, 'Last 7 days'],
  [30, 'Last 30 days'],
];

/**
 * Paisa kahan se aaya — nishan aur rang.
 *
 * `ADJUSTED` ka rang jaan boojh kar sabz nahi. Us par khata utra hai magar
 * paisa hamare haath se guzra hi nahi — sabz rang usay wasooli hui naqdi ke
 * barabar dikha deta.
 */
const SOURCE: Record<Source, { label: string; icon: string; color: string }> = {
  CASH: { label: 'Cash', icon: 'coins', color: 'var(--green-600)' },
  BANK: { label: 'Bank', icon: 'card', color: 'var(--info)' },
  KISSAN: { label: 'Kissan card', icon: 'card', color: 'var(--gold-600)' },
  ADJUSTED: { label: 'Adjusted', icon: 'arrow', color: 'var(--text2)' },
};

const SIDE: Record<Side, string> = {
  TRADERS: 'Traders',
  SHOP: 'Commission Shop',
};

/**
 * "Cash Rs 40,000 · Bank Al Habib Rs 90,000" — ek hi lakeer mein.
 *
 * Yehi wo jawab hai jo sab se zyada poochha jata hai: naqdi mein aaya ya kisi
 * account mein, aur account mein to KIS account mein. Account ka naam `via`
 * par aata hai — "Bank" likh dena kaafi nahi, kyunki nau account hain aur
 * bank ka hisaab milate waqt sawal usi naam ka hota hai.
 */
function Ways({ ways, size = 11 }: { ways: Way[]; size?: number }) {
  if (!ways?.length) return null;
  return (
    <div style={{ fontSize: size, color: 'var(--text3)', marginTop: 3, lineHeight: 1.6 }}>
      {ways.map((w, i) => (
        <span key={w.source + w.via}>
          {i > 0 && ' · '}
          <b style={{ color: SOURCE[w.source].color }}>{w.via || SOURCE[w.source].label}</b>{' '}
          <span className="agp-num">{money(w.amount)}</span>
        </span>
      ))}
    </div>
  );
}

export default function RecoveryPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [days, setDays] = useState(1);
  /** Har qatar, ya sirf jorh — ek hi khane mein dono rakhna uljhan banata hai */
  const [detail, setDetail] = useState(false);

  const load = useCallback((span: number) => {
    api
      .get<Data>(`/recovery?days=${span}`)
      .then((x) => { setD(x); setErr(''); })
      .catch(() => setErr('Could not load the recovery.'));
  }, []);

  useEffect(() => { load(days); }, [load, days]);

  if (err && !d) return <div className="err">{err}</div>;
  if (!d) return <Spinner label="Adding up the recovery…" />;

  const t = d.summary;
  const span = DAYS.find(([n]) => n === days)?.[1] ?? 'Today';

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <ShopBanner
        icon="coins"
        title="Recovery"
        sub="What customers paid back against their credit"
        stats={[
          { l: 'Traders', v: money(t.traders), c: '#7fe6ad' },
          { l: 'Commission Shop', v: money(t.shop), c: 'var(--gold-300)' },
          { l: span, v: money(t.total), c: '#fff' },
        ]}
      />

      <ViewOnly what="Recovery is recorded at the counter. This page shows what came back." />

      {/*
        Teen arse — aur har khane par us arse ka hindsa likha hua.

        Hindsa button par hi likhna zaroori hai: bina us ke banda ko teen dafa
        chhanni badal kar teen hindse yaad rakhne parte hain, aur asal sawal
        yehi hota hai ke aaj ka hindsa pichhle hafte ke muqable kaisa hai.
      */}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))' }}>
        {DAYS.map(([n, label]) => {
          const on = days === n;
          const s = d.spans?.[String(n) as '1' | '7' | '30'];
          return (
            <button
              key={n}
              type="button"
              onClick={() => setDays(n)}
              style={{
                padding: '14px 16px', borderRadius: 16, textAlign: 'left',
                cursor: 'pointer', fontFamily: 'inherit',
                border: '1px solid ' + (on ? 'var(--green-600)' : 'var(--line)'),
                background: on ? 'var(--green-100)' : 'var(--surface)',
                boxShadow: on ? 'none' : 'var(--shadow-sm)',
              }}
            >
              <div
                style={{
                  fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em',
                  textTransform: 'uppercase',
                  color: on ? 'var(--green-700)' : 'var(--text3)',
                }}
              >
                {label}
              </div>
              <div
                className="agp-num"
                style={{
                  fontSize: 22, fontWeight: 700, marginTop: 4,
                  color: on ? 'var(--green-700)' : 'var(--text)',
                }}
              >
                {s ? money(s.total) : '—'}
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 2 }}>
                {s ? num(s.count) : 0} payment{s && s.count === 1 ? '' : 's'}
              </div>
            </button>
          );
        })}
      </div>

      {/*
        DO KHATE — yehi is safhe ka asal sawal.

        Dono ka jorh ek hindse mein mila dene se ye pata hi nahi chalta ke
        paisa kis karobar mein aaya, aur dono ka hisaab alag chalta hai.
      */}
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))' }}>
        {([
          ['Traders', t.traders, 'Shop customers — bills on credit'],
          ['Commission Shop', t.shop, 'Growers — against their khata'],
        ] as const).map(([l, v, sub]) => (
          <div
            key={l}
            style={{
              padding: '15px 16px', borderRadius: 16,
              background: 'var(--surface)', border: '1px solid var(--line)',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ fontSize: 10.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.07em', fontWeight: 700 }}>
              {l}
            </div>
            <div className="agp-num" style={{ fontSize: 24, fontWeight: 700, color: 'var(--green-600)', marginTop: 4 }}>
              {money(v)}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>{sub}</div>
          </div>
        ))}
      </div>

      {/*
        PAISA KAHAN AAYA — aur kahan NAHI aaya.

        Aakhri khana sab se zaroori hai. Khareedar ne hamari taraf se seedha
        supplier ko paisa bhej diya, ya us ka maal us ke apne denday se kaat
        liya gaya — un soorton mein us ka udhaar utra magar daraz aur account
        dono waise ke waise rahe.
      */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {([
          ['CASH', t.cash],
          ['BANK', t.bank],
          ['KISSAN', t.kissan],
          ['ADJUSTED', t.adjusted],
        ] as [Source, number][])
          .filter(([, v]) => v > 0)
          .map(([k, v]) => (
            <div
              key={k}
              style={{
                display: 'flex', alignItems: 'center', gap: 9,
                padding: '10px 14px', borderRadius: 12,
                background: 'var(--surface)', border: '1px solid var(--line)',
              }}
            >
              <span style={{ color: SOURCE[k].color, display: 'grid', placeItems: 'center' }}>
                <Icon name={SOURCE[k].icon} size={15} />
              </span>
              <span style={{ fontSize: 11.5, color: 'var(--text3)', fontWeight: 700 }}>
                {SOURCE[k].label}
              </span>
              <b className="agp-num" style={{ fontSize: 14, color: SOURCE[k].color }}>{money(v)}</b>
            </div>
          ))}
      </div>

      {/*
        Upar ke khane raasta batate hain, magar BANK par ye nahi ke kaun sa
        account. Nau account hain, aur bank ka hisaab milate waqt sawal usi
        account ke naam ka hota hai.
      */}
      {t.ways.filter((w) => w.via).length > 0 && (
        <div
          style={{
            padding: '13px 16px', borderRadius: 14,
            background: 'var(--surface2)', border: '1px solid var(--line)',
          }}
        >
          <div style={{ fontSize: 10.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.07em', fontWeight: 700 }}>
            Where it landed
          </div>
          <Ways ways={t.ways} size={12.5} />
        </div>
      )}

      {t.adjusted > 0 && (
        <div
          style={{
            padding: '12px 15px', borderRadius: 14,
            background: 'var(--info-100)', border: '1px solid var(--line)',
            fontSize: 12, color: 'var(--text2)', lineHeight: 1.6,
          }}
        >
          <b className="agp-num">{money(t.adjusted)}</b> of this was settled against accounts —
          the customer paid a supplier for us, or their stock came off their own balance.
          Their credit went down, but no money reached the till or a bank.
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12.5, color: 'var(--text3)', flex: 1, minWidth: 160 }}>
          {span} · {num(t.count)} payment{t.count === 1 ? '' : 's'}
        </div>
        <div style={{ display: 'flex', gap: 0, borderRadius: 11, overflow: 'hidden', border: '1px solid var(--line)' }}>
          {([[false, 'By customer'], [true, 'Every payment']] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setDetail(v)}
              style={{
                padding: '8px 14px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                fontFamily: 'inherit', border: 'none',
                background: detail === v ? 'var(--green-100)' : 'var(--surface)',
                color: detail === v ? 'var(--green-700)' : 'var(--text2)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {t.count === 0 ? (
        <EmptyState
          icon="coins"
          title="Nothing came back yet"
          body="Payments against credit will show up here."
        />
      ) : (
        <div className="agp-card" style={{ borderRadius: 16, background: 'var(--surface)', border: '1px solid var(--line)', overflow: 'hidden' }}>
          {detail
            ? d.rows.map((r) => (
                <div
                  key={r.side + r.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '13px 16px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      width: 34, height: 34, flex: 'none', borderRadius: 11,
                      display: 'grid', placeItems: 'center',
                      color: SOURCE[r.source].color, background: 'var(--surface2)',
                    }}
                  >
                    <Icon name={SOURCE[r.source].icon} size={15} />
                  </span>
                  <div style={{ flex: 1, minWidth: 150 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>{r.customerName}</span>
                      <Pill toneName="slate">{r.code}</Pill>
                      <Pill toneName={r.side === 'SHOP' ? 'gold' : 'info'}>{SIDE[r.side]}</Pill>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                      {[
                        SOURCE[r.source].label + (r.via ? ' · ' + r.via : ''),
                        dtfmt(r.date),
                        r.byName,
                        r.note,
                      ].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div className="agp-num" style={{ fontSize: 15, fontWeight: 700, color: SOURCE[r.source].color }}>
                    {money(r.amount)}
                  </div>
                </div>
              ))
            : d.byCustomer.map((c) => (
                <div
                  key={c.side + (c.customerId ?? c.name)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '13px 16px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap',
                  }}
                >
                  <span
                    style={{
                      width: 38, height: 38, flex: 'none', borderRadius: 12,
                      display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 700,
                      color: c.side === 'SHOP' ? 'var(--gold-600)' : 'var(--green-700)',
                      background: c.side === 'SHOP' ? 'var(--gold-100)' : 'var(--green-100)',
                    }}
                  >
                    {c.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</span>
                      <Pill toneName="slate">{c.code}</Pill>
                      <Pill toneName={c.side === 'SHOP' ? 'gold' : 'info'}>{SIDE[c.side]}</Pill>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                      {num(c.count)} payment{c.count === 1 ? '' : 's'}
                    </div>
                    {/*
                      Paisa kahan aaya — isi lakeer par. Sawal yahin uthta
                      hai, is liye jawab bhi yahin hona chahiye.
                    */}
                    <Ways ways={c.ways} />
                  </div>
                  <div className="agp-num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--green-600)' }}>
                    {money(c.amount)}
                  </div>
                </div>
              ))}
        </div>
      )}
    </div>
  );
}
