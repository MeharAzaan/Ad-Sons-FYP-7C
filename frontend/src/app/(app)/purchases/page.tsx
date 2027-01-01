'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/lib/app';
import { useAuth } from '@/lib/auth';
import { Icon } from '@/lib/icons';
import { dfmt, money, num } from '@/lib/format';
import { Spinner, EmptyState, Drawer, Field, inputStyle, Button, Pill } from '@/components/ui';
import { ShopBanner } from '@/components/shop-banner';
import { PrintButton } from '@/components/print-button';
import { BankPicker } from '@/components/bank-picker';
import { AreaCard, DonutCard } from '@/components/stat-charts';
import { liveGet } from '@/lib/live';

/**
 * Purchase Khata — CEO ka poora ikhtiyar.
 *
 * Maal kis se aaya, kitne ka, kitna diya aur kitna baqi — sab yahan. Supplier
 * ko adaigi bhi yahin se ho sakti hai.
 *
 * Maal andar lena (Stock In) counter ka kaam hai aur software se hota hai —
 * us mein taswer, bhao aur stock ek sath chalte hain. Yahan wo record dekha
 * jata hai aur supplier ka khata chukaya jata hai.
 */

const n = (v: string) => {
  const x = parseFloat(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(x) ? x : 0;
};

export default function PurchasesPage() {
  const { isCEO } = useAuth();
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [payOn, setPayOn] = useState<any>(null);
  const [tab, setTab] = useState<'entries' | 'suppliers'>('entries');

  const load = useCallback(() => {
    liveGet('purchase-khata', '/products/purchase-khata', setD).catch(() => setErr('Could not load the purchase khata.'));
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!isCEO) {
    return (
      <EmptyState
        icon="shield"
        title="CEO access only"
        body="The purchase khata — what the shop bought and what it still owes suppliers — is visible to the CEO."
      />
    );
  }

  if (err) return <div className="err">{err}</div>;
  if (!d) return <Spinner label="Loading the purchase khata…" />;

  const s = d.summary ?? {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      <ShopBanner
        icon="down"
        title="Purchases"
        sub="What came into the shop, from whom, and what is still owed"
        stats={[
          { l: 'Bought', v: money(s.bought ?? 0) },
          { l: 'Paid', v: money((s.paidUpfront ?? 0) + (s.paidToSuppliers ?? 0)), c: '#7fe6ad' },
          // `s.owed` yahan hai hi nahi — server `outstanding` bhejta hai. Is
          // ghalat naam ki wajah se ye khana hamesha Rs 0 dikhata raha, chahe
          // neeche list par lakhon ka baqaya para ho.
          { l: 'Still owed', v: money(s.outstanding ?? 0), c: '#f0a898' },
        ]}
      />

      {/*
        Do sawal jo hindson ki list se kabhi nahi milte: maal kis raftaar se
        andar aa raha hai, aur kis supplier par sab se zyada tika hua hai.
      */}
      <div className="agp-2col">
        <AreaCard
          title="Stock coming in"
          sub="Cost of goods received · last 12 months"
          rows={d.months ?? []}
          total={s.bought ?? 0}
          totalSub="bought in total"
        />
        <DonutCard
          title="Who we buy from"
          sub="Share of total buying"
          slices={(d.suppliers ?? []).map((x: any) => ({ label: x.name, value: x.bought }))}
          totalLabel="bought"
          empty="Purchases recorded against a supplier show up here."
        />
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        {([['entries', 'Stock in'], ['suppliers', 'Suppliers']] as const).map(([k, label]) => {
          const on = tab === k;
          return (
            <button
              key={k}
              onClick={() => setTab(k)}
              style={{
                padding: '8px 15px', borderRadius: 11, cursor: 'pointer',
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
      </div>

      {tab === 'entries' ? (
        <div style={{ borderRadius: 18, border: '1px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
          {(d.entries ?? []).length === 0 ? (
            <EmptyState icon="package" title="Nothing bought yet" body="Stock taken in at the counter shows up here." />
          ) : (
            <div style={{ maxHeight: 560, overflowY: 'auto' }} className="agp-scroll">
              {d.entries.map((e: any) => (
                <div
                  key={e.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12,
                    padding: '12px 16px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 170 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>{e.productName}</div>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                      {num(e.qty)} {e.unit} @ {money(e.costPrice)}
                      {e.supplierName ? ` · ${e.supplierName}` : ''}
                      {' · '}{dfmt(e.date)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', minWidth: 96 }}>
                    <div style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '.1em' }}>TOTAL</div>
                    <div className="agp-num" style={{ fontSize: 13.5, fontWeight: 700 }}>{money(e.totalCost)}</div>
                  </div>
                  <div style={{ textAlign: 'right', minWidth: 96 }}>
                    <div style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '.1em' }}>DUE</div>
                    <div
                      className="agp-num"
                      style={{ fontSize: 13.5, fontWeight: 700, color: e.due > 0 ? 'var(--danger)' : 'var(--green-600)' }}
                    >
                      {money(e.due)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div style={{ borderRadius: 18, border: '1px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
          {(d.suppliers ?? []).length === 0 ? (
            <EmptyState icon="users" title="No suppliers yet" body="Suppliers added at the counter show up here." />
          ) : (
            d.suppliers.map((sup: any) => (
              <div
                key={sup.id}
                style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 16px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap',
                }}
              >
                <div style={{ flex: 1, minWidth: 160 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{sup.name}</span>
                    {/*
                      Wohi banda dono taraf — hum se maal leta bhi hai.

                      Daayen taraf ka "Balance" sirf hamara dena batata hai.
                      Us par adaigi ka faisla karna ghalat hai: maal un ke
                      denday se kat sakta tha, bina daraz ko chhuey.
                    */}
                    {sup.linkedCustomer && (
                      <Pill toneName="info">Also a customer · {sup.linkedCustomer.code}</Pill>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                    {num(sup.entryCount)} purchase{sup.entryCount === 1 ? '' : 's'} · bought {money(sup.bought)}
                    {sup.phone ? ` · ${sup.phone}` : ''}
                  </div>
                  {sup.linkedCustomer && (
                    <div style={{ fontSize: 11, marginTop: 3 }}>
                      <span style={{ color: 'var(--text3)' }}>
                        They owe <b className="agp-num" style={{ color: 'var(--text2)' }}>{money(sup.linkedCustomer.theyOwe ?? 0)}</b>
                        {' · '}
                      </span>
                      {(sup.linkedCustomer.net ?? 0) > 0 ? (
                        <b style={{ color: 'var(--gold-600)' }}>
                          net · they owe <span className="agp-num">{money(sup.linkedCustomer.net)}</span>
                        </b>
                      ) : (sup.linkedCustomer.net ?? 0) < 0 ? (
                        <b style={{ color: 'var(--green-600)' }}>
                          net · we owe <span className="agp-num">{money(-sup.linkedCustomer.net)}</span>
                        </b>
                      ) : (
                        <b style={{ color: 'var(--text3)' }}>net · settled</b>
                      )}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right', minWidth: 110 }}>
                  <div style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '.1em' }}>BALANCE</div>
                  <div
                    className="agp-num"
                    style={{ fontSize: 14, fontWeight: 700, color: sup.balance > 0 ? 'var(--danger)' : 'var(--green-600)' }}
                  >
                    {money(sup.balance)}
                  </div>
                </div>
                {/* Poora khata kaghaz par — adaigi se pehle aksar sawal yehi
                    hota hai ke ye baqaya bana kaise */}
                <PrintButton kind="supplier" id={sup.id} label="Ledger PDF" />
                {sup.balance > 0 && (
                  <button
                    onClick={() => setPayOn(sup)}
                    style={{
                      padding: '7px 13px', borderRadius: 10, cursor: 'pointer',
                      border: '1px solid var(--line)', background: 'var(--surface2)',
                      fontSize: 12, fontWeight: 700, fontFamily: 'inherit',
                    }}
                  >
                    <Icon name="wallet" size={13} /> Pay
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      <PaySupplier supplier={payOn} onClose={() => setPayOn(null)} onSaved={load} />
    </div>
  );
}

/* ---------------------------- pay supplier ---------------------------- */

function PaySupplier({
  supplier, onClose, onSaved,
}: {
  supplier: any | null; onClose: () => void; onSaved: () => void;
}) {
  const { notify } = useApp();
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<'CASH' | 'ONLINE'>('CASH');
  const [bankId, setBankId] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supplier) return;
    setAmount(String(supplier.balance ?? ''));
    setMethod('CASH'); setBankId(''); setNote(''); setErr('');
  }, [supplier]);

  if (!supplier) return null;

  const save = async () => {
    if (n(amount) <= 0) { setErr('Enter the amount being paid.'); return; }
    if (method === 'ONLINE' && !bankId) {
      setErr('Choose the account this is paid from.');
      return;
    }
    setBusy(true); setErr('');
    try {
      await api.post(`/products/suppliers/${supplier.id}/payments`, {
        amount: n(amount),
        method,
        bankAccountId: method === 'ONLINE' ? bankId || undefined : undefined,
        note: note.trim() || undefined,
      });
      notify('Payment recorded', `${supplier.name} · ${money(n(amount))}`, 'green');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={!!supplier}
      onClose={onClose}
      title="Pay Supplier"
      sub={`${supplier.name} · owes ${money(supplier.balance)}`}
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Record Payment'}
        </Button>
      }
    >
      {err && (
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', borderRadius: 10, padding: '8px 11px', marginBottom: 12 }}>
          {err}
        </div>
      )}
      <Field label="Amount (Rs) *">
        <input style={inputStyle} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" />
      </Field>
      <Field label="Paid as">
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
      </Field>
      {method === 'ONLINE' && (
        <BankPicker
          value={bankId}
          onChange={setBankId}
          hint="This amount will go out of that account."
        />
      )}
      <Field label="Note">
        <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </Field>
    </Drawer>
  );
}
