'use client';
import React, { useState } from 'react';
import { money, num } from '@/lib/format';
import { EmptyState } from '@/components/ui';

export interface ProfitDay {
  day: string;
  label: string;
  sales: number;
  gross: number;
  expenses: number;
  net: number;
  bills: number;
}

const H = 200;

/**
 * Arse ka har din — bikri, munafa, kharcha, bacha hua.
 *
 * Upar wale hindse poore arse ka jorh batate hain. Un se ye pata nahi chalta
 * ke munafa kis din bana aur kis din kharche mein chala gaya. Yahan har din
 * ka apna sutoon hai: neeche halka sutoon us din ki poori bikri, us par gehra
 * sutoon jo us mein se bacha.
 *
 * Ghata (jab kharcha munafe se barh jaye) lakeer ke neeche laal mein jata
 * hai — chhupata nahi, kyunki asal sawal wohi din hote hain.
 */
export function ProfitChart({ days }: { days: ProfitDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!days || days.length === 0) return null;

  const worst = Math.min(0, ...days.map((d) => d.net));
  const best = Math.max(0, ...days.map((d) => d.sales), ...days.map((d) => d.net));
  const span = best - worst || 1;
  // Sifar ki lakeer kahan girti hai — ghate wale din is ke neeche jate hain
  const zeroY = (best / span) * H;

  const sum = days.reduce(
    (a, d) => ({
      sales: a.sales + d.sales,
      gross: a.gross + d.gross,
      expenses: a.expenses + d.expenses,
      net: a.net + d.net,
      bills: a.bills + d.bills,
    }),
    { sales: 0, gross: 0, expenses: 0, net: 0, bills: 0 },
  );

  const shown = hover != null ? days[hover] : null;
  const view = shown ?? sum;
  const loss = view.net < 0;

  const legend: [string, number, string][] = [
    ['Sales', view.sales, '#a9c7e3'],
    ['Gross profit', view.gross, '#2c9466'],
    ['Expenses', view.expenses, '#bf3b2b'],
    [loss ? 'Net loss' : 'Net profit', Math.abs(view.net), loss ? '#bf3b2b' : '#c9a227'],
  ];

  // Ek hi din ka arsa ho to sutoon poori chaurai le kar bhadda lagta hai
  const barMax = days.length <= 3 ? 74 : undefined;

  return (
    <div style={{ borderRadius: 18, border: '1px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, padding: '13px 16px', borderBottom: '1px solid var(--line2)' }}>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 700 }}>
            {shown ? shown.label : 'Day by day'}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 2 }}>
            {shown
              ? `${num(shown.bills)} ${shown.bills === 1 ? 'bill' : 'bills'}`
              : `${days.length} ${days.length === 1 ? 'day' : 'days'} · ${num(sum.bills)} bills`}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {legend.map(([l, v, c]) => (
            <span
              key={l}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px',
                borderRadius: 20, background: 'var(--surface2)', border: '1px solid var(--line2)',
                fontSize: 11, fontWeight: 700, color: 'var(--text2)',
              }}
            >
              <span style={{ width: 9, height: 9, borderRadius: 3, background: c, flex: 'none' }} />
              {l}
              <span className="agp-num" style={{ color: 'var(--text)' }}>{money(v)}</span>
            </span>
          ))}
        </div>
      </div>

      {best <= 0 && worst >= 0 ? (
        <EmptyState icon="chart" title="Nothing in this period" body="Pick another date range, or make a bill at the counter." />
      ) : (
        <div style={{ padding: '18px 16px 12px' }}>
          <div style={{ position: 'relative', height: H }}>
            {/* Sifar ki lakeer — is ke neeche ka hissa ghata hai */}
            <div style={{ position: 'absolute', left: 0, right: 0, top: zeroY, borderTop: '1px solid var(--line)', pointerEvents: 'none' }} />
            <div style={{ position: 'absolute', right: 0, top: -14, fontSize: 10, color: 'var(--text3)', fontWeight: 600 }}>
              {money(best)}
            </div>

            <div style={{ display: 'flex', alignItems: 'stretch', gap: 6, height: '100%' }}>
              {days.map((d, i) => {
                const up = Math.max(0, d.net);
                const down = Math.max(0, -d.net);
                return (
                  <div
                    key={d.day}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                    style={{
                      flex: 1, minWidth: 0, maxWidth: barMax, position: 'relative',
                      opacity: hover == null || hover === i ? 1 : 0.45,
                      transition: 'opacity .16s',
                    }}
                  >
                    {/* Peechhe halka sutoon: us din ki poori bikri */}
                    <div
                      style={{
                        position: 'absolute', left: '18%', right: '18%', bottom: H - zeroY,
                        height: Math.max(1, (d.sales / span) * H),
                        background: 'linear-gradient(180deg,#a9c7e3,#cfe0ef)',
                        borderRadius: '5px 5px 0 0', opacity: 0.55,
                      }}
                    />
                    {/* Aage gehra sutoon: us mein se jo bacha */}
                    {up > 0 && (
                      <div
                        style={{
                          position: 'absolute', left: 0, right: 0, bottom: H - zeroY,
                          height: Math.max(2, (up / span) * H),
                          background: 'linear-gradient(180deg,#e3cd84,#c9a227)',
                          borderRadius: '6px 6px 2px 2px',
                        }}
                      />
                    )}
                    {down > 0 && (
                      <div
                        style={{
                          position: 'absolute', left: 0, right: 0, top: zeroY,
                          height: Math.max(2, (down / span) * H),
                          background: 'linear-gradient(180deg,#d9695a,#bf3b2b)',
                          borderRadius: '2px 2px 6px 6px',
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            {days.map((d, i) => (
              <div
                key={d.day}
                style={{
                  flex: 1, minWidth: 0, maxWidth: barMax, textAlign: 'center', fontSize: 9.5,
                  fontWeight: hover === i ? 700 : 500,
                  color: hover === i ? 'var(--text)' : 'var(--text3)',
                  whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}
              >
                {/* Mahina bhar ke sutoon patle hote hain — har din ka naam
                    likhna dhabba ban jata hai, is liye har doosra din */}
                {days.length > 16 && i % 2 === 1 ? '' : d.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
