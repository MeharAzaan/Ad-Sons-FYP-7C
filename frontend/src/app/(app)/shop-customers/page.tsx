'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { money, num, initialsFor, gradientFor } from '@/lib/format';
import { Icon } from '@/lib/icons';
import { Avatar, Pill, Spinner, EmptyState, inputStyle } from '@/components/ui';
import { ShopBanner, ViewOnly } from '@/components/shop-banner';
import { BarsCard } from '@/components/stat-charts';
import { PrintButton } from '@/components/print-button';
import { liveGet } from '@/lib/live';

/**
 * Dukaan ke apne customer — website par sirf dekhne ke liye.
 *
 * Ye commission shop ke growers se bilkul alag log hain: bas wo jo dukaan se
 * maal khareedte hain. Un ka udhaar bhi apna alag khata hai.
 */
export default function ShopCustomersPage() {
  const [d, setD] = useState<any>(null);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    liveGet('shop-customers', '/shop-customers', setD).catch(() => setErr('Could not load shop customers.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const list = d?.customers ?? [];
    const s = q.trim().toLowerCase();
    if (!s) return list;
    return list.filter((c: any) =>
      `${c.name} ${c.code} ${c.phone ?? ''} ${c.address ?? ''}`.toLowerCase().includes(s),
    );
  }, [d, q]);

  if (err) return <div className="err">{err}</div>;
  if (!d) return <Spinner label="Loading shop customers…" />;

  const sum = d.summary ?? {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      <ShopBanner
        icon="users"
        title="Shop Customers"
        sub="The shop's own buyers — separate from commission shop growers"
        stats={[
          { l: 'Customers', v: num(sum.count ?? (d.customers ?? []).length) },
          { l: 'Owed to us', v: money(sum.owed ?? 0), c: 'var(--gold-300)' },
        ]}
      />

      <ViewOnly what="adding customers and taking payments" />

      {/*
        Udhaar kis par khara hai. Poori list mein ye dhoondna parta hai; yahan
        sab se bare khate saamne aa jate hain — wasooli wahin se shuru hoti hai.
      */}
      <BarsCard
        title="Who owes the most"
        sub="Largest outstanding balances"
        rows={(d.customers ?? []).map((c: any) => ({ label: c.name, value: c.balance ?? 0 }))}
        empty="Nobody owes anything right now."
      />

      <input
        style={{ ...inputStyle, maxWidth: 380 }}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name, code or phone…"
      />

      {shown.length === 0 ? (
        <EmptyState
          icon="users"
          title={q ? 'No match' : 'No shop customers yet'}
          body={q ? 'Try a different name or number.' : 'Customers added at the counter show up here.'}
        />
      ) : (
        /*
          Ek qatar mein kai khate — jaisi commission shop ke customers ki
          list hai. Ek satar wali list mein har banda barabar lagta tha;
          card mein khata poora dikhta hai: kitna liya, kitna diya, kitna
          baqi — aur ye teenon saath mile baghair adaigi ki baat nahi hoti.
        */
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill,minmax(288px,1fr))' }}>
          {shown.map((c: any) => {
            const bal = c.balance ?? 0;
            const clear = bal <= 0;
            return (
              <div
                key={c.id}
                style={{
                  padding: 16, borderRadius: 18,
                  background: 'var(--surface)', border: '1px solid var(--line)',
                  boxShadow: 'var(--shadow-sm)',
                  display: 'flex', flexDirection: 'column', gap: 13,
                  opacity: c.active === false ? 0.55 : 1,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <Avatar initials={initialsFor(c.name)} gradient={gradientFor(c.id)} size={46} radius={13} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.name}
                    </div>
                    <div className="agp-num" style={{ fontSize: 11.5, color: 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.code}{c.phone ? ` · ${c.phone}` : ''}
                    </div>
                  </div>
                  {/* Wohi banda dono taraf — poora hisaab neeche hai */}
                  {c.alsoSupplier && <Pill toneName="info">Also a supplier</Pill>}
                  {c.active === false && <Pill toneName="slate">Inactive</Pill>}
                </div>

                {c.address && (
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: 'var(--text2)', minWidth: 0 }}>
                    <span style={{ color: 'var(--text3)', flex: 'none' }}><Icon name="pin" size={13} /></span>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.address}</span>
                  </div>
                )}

                {/* Khate ke teen hindse — sirf baqaya batane se ye nahi
                    khulta ke banda khareedta kitna hai aur deta kitna hai */}
                <div style={{ display: 'flex', gap: 8 }}>
                  {([
                    ['Bought', c.purchased ?? 0, 'var(--text)'],
                    ['Paid', c.paid ?? 0, 'var(--green-600)'],
                  ] as const).map(([l, v, col]) => (
                    <div key={l} style={{ flex: 1, minWidth: 0, padding: '8px 10px', borderRadius: 11, background: 'var(--surface2)', border: '1px solid var(--line2)' }}>
                      <div style={{ fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--text3)', fontWeight: 700 }}>{l}</div>
                      <div className="agp-num" style={{ fontSize: 13, fontWeight: 700, color: col, marginTop: 2 }}>{money(v)}</div>
                    </div>
                  ))}
                </div>

                {/*
                  WOHI BANDA DONO TARAF — neeche wala "Owes" poori baat nahi.

                  Jo khata daar hamara supplier bhi hai, us par sirf un ka
                  dena dikhana gumraah karta hai: Abid Ali par Rs 2,66,200 ka
                  taqaza nazar aata hai jabke us waqt HAM un ke Rs 1,50,350 ke
                  qarzdaar hain. Asal hisaab dono khaton ka FARQ hai.

                  Hindsa hamesha seedha likha jata hai aur faisla lafzon mein
                  — manfi ka nishan aankh se phisal jata hai.
                */}
                {c.alsoSupplier && (
                  <div style={{ padding: '9px 11px', borderRadius: 11, background: 'var(--info-100)', border: '1px solid var(--line2)' }}>
                    <div style={{ fontSize: 9.5, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--info)', fontWeight: 700 }}>
                      Also a supplier
                    </div>
                    <div style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: 11, flexWrap: 'wrap' }}>
                      <span style={{ color: 'var(--text3)' }}>
                        They owe <b className="agp-num" style={{ color: 'var(--text2)' }}>{money(bal)}</b>
                      </span>
                      <span style={{ color: 'var(--text3)' }}>
                        We owe <b className="agp-num" style={{ color: 'var(--text2)' }}>{money(c.alsoSupplier.weOwe ?? 0)}</b>
                      </span>
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 700, marginTop: 5 }}>
                      {(c.alsoSupplier.net ?? 0) > 0 ? (
                        <span style={{ color: 'var(--gold-600)' }}>
                          Net · they owe <span className="agp-num">{money(c.alsoSupplier.net)}</span>
                        </span>
                      ) : (c.alsoSupplier.net ?? 0) < 0 ? (
                        <span style={{ color: 'var(--green-600)' }}>
                          Net · we owe <span className="agp-num">{money(-c.alsoSupplier.net)}</span>
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text3)' }}>Net · settled</span>
                      )}
                    </div>
                  </div>
                )}

                <div style={{ height: 1, background: 'var(--line2)' }} />

                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 10.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.08em' }}>
                      {clear ? 'Settled' : 'Owes'}
                    </div>
                    <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: clear ? 'var(--green-600)' : 'var(--gold-600)' }}>
                      {money(bal)}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 2 }}>
                      {num(c.billCount ?? 0)} bill{(c.billCount ?? 0) === 1 ? '' : 's'}
                    </div>
                  </div>
                  {/* Poora khata kaghaz par — wahi jo counter par PDF banta hai */}
                  <PrintButton kind="shop-customer" id={c.id} label="PDF" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
