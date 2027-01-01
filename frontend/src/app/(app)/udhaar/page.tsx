'use client';
import React, { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money, dtfmt } from '@/lib/format';
import { Card, Spinner, tone, inputStyle } from '@/components/ui';
import { ShopDrawer } from '@/components/ops-drawers';
import { ReturnGoodsDrawer } from '@/components/return-goods-drawer';
import { SourceTag } from '@/components/source-tag';
import { ReturnCheck } from '@/components/return-check';
import { DonutCard } from '@/components/stat-charts';

const ITEM: Record<string, { icon: string; tone: string }> = {
  baqaya: { icon: 'clock', tone: 'gold' },
  cash: { icon: 'coins', tone: 'green' },
  fert: { icon: 'sprout', tone: 'gold' },
  diesel: { icon: 'fuel', tone: 'info' },
  spray: { icon: 'spray', tone: 'gold' },
  bill: { icon: 'receipt', tone: 'slate' },
  cheque: { icon: 'file', tone: 'info' },
};

export default function UdhaarPage() {
  const [d, setD] = useState<any>(null);
  const [drawer, setDrawer] = useState<null | 'purchase' | 'payment'>(null);
  const [presetItem, setPresetItem] = useState('cash');
  const [search, setSearch] = useState('');
  // Kis lakeer ka maal wapas aa raha hai
  const [retFor, setRetFor] = useState<any | null>(null);
  const openLiya = (item: string) => { setPresetItem(item); setDrawer('purchase'); };
  const load = () => api.get('/shop').then(setD).catch(() => {});
  useEffect(() => { load(); }, []);
  if (!d) return <Spinner label="Loading ledger…" />;

  const remain = d.summary.remaining;

  /*
   * TALASH — product ke naam se, ya customer ke naam se.
   *
   * Product ka naam DO jagah milta hai, aur dono dekhni zaroori hain:
   *
   *   `detail`       us waqt likha gaya tha — "Urea · 3 bag"
   *   `productName`  product ka aaj ka naam, server se
   *
   * Naam badal jane par dono alag hote hain. Sirf ek dekhne se wo qatar
   * chhoot jati jo bandey ko chahiye thi — aur chhooti hui qatar sab se
   * bura jawab hai: fehrist bharpoor nazar aati hai, bas us mein wo cheez
   * nahi hoti.
   *
   * Collector ka naam bhi shaamil hai: maal aksar kisi aur ke haath bheja
   * jata hai, aur poochhne wala wohi naam leta hai jo usay yaad hai.
   */
  const q = search.trim().toLowerCase();
  const hit = (hay: string) => hay.toLowerCase().includes(q);
  const purchases = q
    ? d.purchases.filter((p: any) =>
        hit(`${p.forName} ${p.item} ${p.productName || ''} ${p.detail || ''} ${p.collectorName || ''}`),
      )
    : d.purchases;
  const payments = q
    ? d.payments.filter((p: any) => hit(`${p.forName} ${p.detail || ''}`))
    : d.payments;

  /*
   * Chhani hui fehrist ka apna jorh.
   *
   * Ye zaroori hai: koi "Urea" dhoondhe aur neeche "Total Taken" poore
   * khate ka hindsa likha rahe, to wo seedha ye samjhega ke Urea ka hisaab
   * itna hai. Is liye talash chalu ho to footer apna hindsa badal leta hai
   * aur us par "Found" likh deta hai. Ooper wali patti ke teen jorh poore
   * khate ke hain aur waise hi rehte hain — un par talash ka asar nahi.
   */
  const purShown = purchases.reduce((a: number, p: any) => a + p.amount, 0);
  const payShown = payments.reduce((a: number, p: any) => a + p.amount, 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      {/* header banner */}
      <div className="agp-banner" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 18, padding: '22px 24px', borderRadius: 20, background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))', color: '#dcefe2', boxShadow: 'var(--shadow)' }}>
        <span style={{ width: 54, height: 54, borderRadius: 16, display: 'grid', placeItems: 'center', color: 'var(--gold-300)', background: 'rgba(255,255,255,.1)' }}><Icon name="receipt" size={24} /></span>
        <div style={{ minWidth: 0 }}>
          <div className="agp-fz agp-banner-title" style={{ fontSize: 21, fontWeight: 700, color: '#fff' }}>Credit Khata</div>
          <div style={{ fontSize: 12.5, color: '#9fd3b6', marginTop: 3 }}>Complete record of goods taken on credit from the shop</div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="agp-bnstats" style={{ display: 'flex', gap: 11, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Total Taken</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#f3a99b', marginTop: 2 }}>{money(d.summary.purchased)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Total Paid</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#7fe6ad', marginTop: 2 }}>{money(d.summary.paid)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.12)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Balance Payable</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, marginTop: 2, color: remain > 0 ? '#f3a99b' : '#7fe6ad' }}>{money(remain)}</div>
          </div>
          <button onClick={() => openLiya('cash')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '11px 14px', borderRadius: 13, border: 'none', background: 'linear-gradient(150deg,var(--gold-300),var(--gold-500))', color: 'var(--green-900)', fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}><Icon name="plus" size={16} />New Entry</button>
        </div>
      </div>

      {/*
        Wapasi khate tak pohnchi ya nahi.

        Ye khana yahin hai kyunki galat hindsa yahin nazar aata hai: khate par
        wo raqam par rehti hai jo maal wapas aane ke baad ghatni chahiye thi.
        Sab theek ho to ye chhota sa hara khana ban jata hai — chhupta nahi,
        taake dobara poochhne par jawab yahin mil jaye.
      */}
      <ReturnCheck />

      {/*
        Udhaar kis cheez par barha. Neeche wali list har entry alag dikhati
        hai; ye batata hai ke bojh asal mein kis kism ka hai — cash, khaad,
        diesel ya bill.
      */}
      <DonutCard
        title="What was taken on credit"
        sub="Share of everything taken from the shop"
        slices={Object.values(
          (d.purchases ?? []).reduce((acc: Record<string, { label: string; value: number }>, p: any) => {
            const label = p.item || 'Other';
            acc[label] = { label, value: (acc[label]?.value ?? 0) + p.amount };
            return acc;
          }, {}),
        )}
        totalLabel="taken"
        empty="Purchases on credit show up here."
      />

      <Card style={{ padding: 13 }}>
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)' }}>
            <Icon name="search" size={15} />
          </span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by product or customer name…"
            style={{ ...inputStyle, paddingLeft: 36 }}
          />
        </div>
      </Card>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16 }}>
        {/* Taken from Shop */}
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', boxShadow: 'var(--shadow-sm)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '15px 18px', background: 'linear-gradient(120deg,var(--danger-100),transparent)', borderBottom: '1px solid var(--danger-100)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', color: '#fff', background: 'linear-gradient(150deg,var(--brand-danger-a),var(--brand-danger-b))' }}><Icon name="arrow" size={17} /></span>
              <div><div style={{ fontSize: 14, fontWeight: 700 }}>Taken from Shop</div><div style={{ fontSize: 11, color: 'var(--text3)' }}>{q ? `${purchases.length} of ${d.purchases.length} purchases` : `${d.purchases.length} purchases on credit`}</div></div>
            </div>
            <button onClick={() => openLiya('cash')} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 12px', borderRadius: 11, border: 'none', background: 'linear-gradient(150deg,var(--brand-danger-a),var(--brand-danger-b))', color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit' }}><Icon name="plus" size={14} />Add</button>
          </div>
          <div className="agp-scroll" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 9, flex: 1, maxHeight: 460, overflowY: 'auto' }}>
            {purchases.length === 0 ? (
              <div style={{ padding: '26px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text3)' }}>{q ? 'Nothing matches that search' : 'Nothing has been taken from the shop yet'}</div>
            ) : purchases.map((p: any) => {
              const meta = ITEM[p.itemK] || ITEM.cash;
              const [fg, bg] = tone(meta.tone);
              return (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 13, background: 'var(--surface2)', border: '1px solid var(--line2)' }}>
                  <span style={{ width: 42, height: 42, flex: 'none', borderRadius: 11, display: 'grid', placeItems: 'center', color: fg, background: bg }}><Icon name={meta.icon} size={18} /></span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 13.5, fontWeight: 700 }}>{p.item}</span>
                      {/*
                        Poora maal wapas aaya, ya thora sa — do alag baatein hain.
                        Ek hi lafz dono par likh dene se banda samajhta hai ke poora
                        aa gaya, aur wo sab se ghalat jagah hai andaze ke liye.
                      */}
                      {p.returnState === 'full' && (
                        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em', padding: '3px 8px', borderRadius: 7, background: 'var(--danger-100)', color: 'var(--danger)' }}>RETURNED</span>
                      )}
                      {p.returnState === 'part' && (
                        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.06em', padding: '3px 8px', borderRadius: 7, background: 'var(--gold-100)', color: 'var(--gold-600)' }}>PART RETURNED · {p.returnedQty} of {p.qty}</span>
                      )}
                    </div>
                    {p.detail && <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 1 }}>{p.detail}</div>}
                    <div style={{ fontSize: 11, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}><span style={{ color: 'var(--text3)' }}><Icon name="user" size={12} /></span>{p.forName}</div>
                    <div style={{ fontSize: 11, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 4, marginTop: 1 }}><span style={{ color: 'var(--text3)' }}><Icon name="users" size={12} /></span>Collected by: {p.collectorName ? `${p.collectorName}${p.collectorRelation ? ` · ${p.collectorRelation}` : ''}` : 'Self'}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}><Icon name="clock" size={11} />{dtfmt(p.date)}<SourceTag source={p.source} /></div>
                  </div>
                  <span className="agp-fz agp-num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--danger)', whiteSpace: 'nowrap' }}>{money(p.amount)}</span>
                  {/*
                    MITANE KA BUTTON YAHAN SE HATA DIYA GAYA HAI.

                    Entry ek waqia hai jo ho chuka: maal gaya aur khata charha.
                    Mita dene se wo waqia ghayab ho jata hai aur hindse chup
                    chaap badal jate hain.

                    Maal wapas aaye to wapasi — record apni jagah rehta hai aur
                    us ke upar ek nayi lakeer likhi jati hai.
                  */}
                  {p.returnable && p.leftQty > 0.009 && (
                    <button
                      onClick={() => setRetFor(p)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '7px 11px', borderRadius: 10, flex: 'none',
                        border: '1px solid var(--line)', background: 'var(--surface)',
                        color: 'var(--text2)', fontWeight: 600, fontSize: 11.5,
                        cursor: 'pointer', fontFamily: 'inherit',
                      }}
                    >
                      <Icon name="aleft" size={13} />Return
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderTop: '1px solid var(--danger-100)' }}><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{q ? 'Total Found' : 'Total Taken'}</span><span className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: 'var(--danger)' }}>{money(q ? purShown : d.summary.purchased)}</span></div>
        </div>

        {/* Paid to Shop */}
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', boxShadow: 'var(--shadow-sm)', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '15px 18px', background: 'linear-gradient(120deg,var(--green-100),transparent)', borderBottom: '1px solid var(--green-100)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', color: '#fff', background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))' }}><Icon name="wallet" size={17} /></span>
              <div><div style={{ fontSize: 14, fontWeight: 700 }}>Paid to Shop</div><div style={{ fontSize: 11, color: 'var(--text3)' }}>{q ? `${payments.length} of ${d.payments.length} payments` : `${d.payments.length} payments from CEO khata`}</div></div>
            </div>
          </div>
          <div className="agp-scroll" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 9, flex: 1, maxHeight: 460, overflowY: 'auto' }}>
            {payments.length === 0 ? (
              <div style={{ padding: '26px 12px', textAlign: 'center', fontSize: 12, color: 'var(--text3)' }}>{q ? 'Nothing matches that search' : 'No payments have been made yet'}</div>
            ) : payments.map((p: any) => (
              <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 13, borderRadius: 13, background: 'var(--surface2)', border: '1px solid var(--line2)' }}>
                <span style={{ width: 42, height: 42, flex: 'none', borderRadius: 11, display: 'grid', placeItems: 'center', color: 'var(--green-600)', background: 'var(--green-100)' }}><Icon name="wallet" size={18} /></span>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 700 }}>{p.detail || 'Payment to shop'}{p.forName && p.forName !== '—' ? ` · ${p.forName}` : ''}</div><div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}><Icon name="clock" size={11} />{dtfmt(p.date)}<SourceTag source={p.source} /></div></div>
                <span className="agp-fz agp-num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--green-600)', whiteSpace: 'nowrap' }}>{money(p.amount)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderTop: '1px solid var(--green-100)' }}><span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{q ? 'Total Found' : 'Balance Payable'}</span><span className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: q ? 'var(--green-600)' : remain > 0 ? 'var(--danger)' : 'var(--green-600)' }}>{money(q ? payShown : remain)}</span></div>
        </div>
      </div>

      <ShopDrawer open={drawer !== null} onClose={() => setDrawer(null)} onSaved={setD} initialMode="purchase" purchaseOnly initialItem={presetItem} />
      <ReturnGoodsDrawer row={retFor} onClose={() => setRetFor(null)} onSaved={setD} />
    </div>
  );
}
