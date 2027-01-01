'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money, num } from '@/lib/format';
import { Card, Spinner, EmptyState, inputStyle } from '@/components/ui';
import { liveGet } from '@/lib/live';

/**
 * Shop Products — website par ye page SIRF DEKHNE ke liye hai.
 *
 * Product add/edit, stock in, supplier — ye sab ab desktop POS app se hote
 * hain. Yahan sirf haal dikhta hai taake phone ya kisi bhi browser se stock
 * aur bhao dekhe ja sakein.
 */
export default function ProductsPage() {
  const [d, setD] = useState<any>(null);
  const [search, setSearch] = useState('');

  const load = useCallback(() => {
    liveGet('products', '/products', setD).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!d) return <Spinner label="Loading products…" />;

  const s = d.summary;
  const q = search.trim().toLowerCase();
  const list = q
    ? d.products.filter((p: any) =>
        `${p.name} ${p.code || ''} ${p.category || ''}`.toLowerCase().includes(q),
      )
    : d.products;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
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
          <Icon name="package" size={24} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div className="agp-fz agp-banner-title" style={{ fontSize: 21, fontWeight: 700, color: '#fff' }}>
            Shop Products
          </div>
          <div style={{ fontSize: 12.5, color: '#9fd3b6', marginTop: 3 }}>
            AD And Sons Traders · inventory and pricing
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div className="agp-bnstats" style={{ display: 'flex', gap: 11, flexWrap: 'wrap' }}>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Products</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginTop: 2 }}>{num(s.count)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.07)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Stock at Cost</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: '#fff', marginTop: 2 }}>{money(s.stockValueCost)}</div>
          </div>
          <div style={{ padding: '10px 15px', borderRadius: 13, background: 'rgba(255,255,255,.1)', border: '1px solid rgba(255,255,255,.12)' }}>
            <div style={{ fontSize: 10, color: '#9fd3b6', textTransform: 'uppercase' }}>Stock at Sell</div>
            <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: 'var(--gold-300)', marginTop: 2 }}>{money(s.stockValueSell)}</div>
          </div>
        </div>
      </div>

      {/* Website view-only hai — badlaav POS app se hote hain */}
      <div
        style={{
          display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px',
          borderRadius: 13, background: 'var(--info-100)', fontSize: 12.5,
          color: 'var(--text2)', lineHeight: 1.55,
        }}
      >
        <span style={{ color: 'var(--info)', flex: 'none' }}><Icon name="eye" size={16} /></span>
        <span>
          This is a view of the shop&apos;s stock. Products, prices and stock are
          managed from the shop's product catalogue.
        </span>
      </div>

      {d.lowStock.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderRadius: 13, background: 'var(--danger-100)', fontSize: 12.5, color: 'var(--text2)', flexWrap: 'wrap' }}>
          <span style={{ color: 'var(--danger)', flex: 'none' }}><Icon name="shield" size={16} /></span>
          <b style={{ color: 'var(--danger)' }}>{d.lowStock.length} product{d.lowStock.length > 1 ? 's' : ''} running low:</b>
          {d.lowStock.slice(0, 6).map((p: any) => (
            <span key={p.id}>{p.name} ({num(p.stockQty)} {p.unit})</span>
          ))}
        </div>
      )}

      <Card pad={16}>
        <div style={{ position: 'relative' }}>
          <span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text3)' }}>
            <Icon name="search" size={15} />
          </span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, code or category…"
            style={{ ...inputStyle, paddingLeft: 36 }}
          />
        </div>
      </Card>

      {list.length === 0 ? (
        <EmptyState
          icon="package"
          title={q ? 'No products found' : 'No products yet'}
          body={q ? 'Try a different search.' : 'No products yet.'}
        />
      ) : (
        <div className="agp-prodgrid">
          {list.map((p: any) => {
            const low = p.lowStockAt > 0 && p.stockQty <= p.lowStockAt;
            const out = p.stockQty <= 0;
            const profit = p.sellPrice - p.costPrice;
            return (
              <div
                key={p.id}
                style={{
                  borderRadius: 16, background: 'var(--surface)',
                  border: '1px solid var(--line)', boxShadow: 'var(--shadow-sm)',
                  overflow: 'hidden', display: 'flex', flexDirection: 'column',
                }}
              >
                {/* Taswer ko inset se pin kiya hai. height:100% mobile Safari par
                    kabhi kabhi hal nahi hota aur taswer card se neeche gir jati
                    hai — jaisa phone par ho raha tha. */}
                {/* Chorus (1:1) — wahi nisbat jo POS aur software par hai,
                    taake ek hi tasveer teenon jagah theek lage */}
                {/* 3:2 — wahi shakal jo POS ke counter par hai. Do jagah do
                    shakal rakhne se ek hi tasveer ek jagah poora khana bharti
                    aur doosri jagah kinaron par khali chhorti. Ek shakal ka
                    matlab hai ek naap: 1200 x 800. */}
                <div style={{ position: 'relative', aspectRatio: '3 / 2', flex: 'none', background: 'var(--surface2)', display: 'grid', placeItems: 'center', color: 'var(--text3)', overflow: 'hidden' }}>
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={mediaUrl(p.imageUrl)}
                      alt={p.name}
                      /*
                       * `contain`, `cover` nahi — poori tasveer nazar aaye.
                       *
                       * `cover` khana bhar deta tha magar bori/dabbe ke kinare
                       * kaat deta tha, aur product pehchanna mushkil ho jata.
                       * Phone par ye aur bura lagta hai (mobile app yehi
                       * safha WebView mein dikhata hai), kyunki wahan card
                       * chhota hota hai aur kata hua hissa aur barh jata hai.
                       */
                      style={{ position: 'absolute', inset: 0, display: 'block', width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <Icon name="package" size={34} />
                  )}
                  <span
                    style={{
                      position: 'absolute', top: 9, right: 9, fontSize: 10, fontWeight: 700,
                      padding: '3px 9px', borderRadius: 20,
                      color: out ? 'var(--danger)' : low ? 'var(--gold-600)' : 'var(--green-700)',
                      background: out ? 'var(--danger-100)' : low ? 'var(--gold-100)' : 'var(--green-100)',
                    }}
                  >
                    {out ? 'Out of stock' : `${num(p.stockQty)} ${p.unit}`}
                  </span>
                </div>

                <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{p.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                      {[p.code, p.category].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Sell</div>
                      <div className="agp-fz agp-num" style={{ fontSize: 18, fontWeight: 700, color: 'var(--green-600)' }}>
                        {money(p.sellPrice)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase' }}>Cost</div>
                      <div className="agp-num" style={{ fontSize: 13, fontWeight: 600, color: 'var(--text2)' }}>
                        {money(p.costPrice)}
                      </div>
                    </div>
                  </div>

                  {p.costPrice > 0 && (
                    <div style={{ fontSize: 11, color: profit >= 0 ? 'var(--green-700)' : 'var(--danger)' }}>
                      Profit {money(profit)} per {p.unit}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
