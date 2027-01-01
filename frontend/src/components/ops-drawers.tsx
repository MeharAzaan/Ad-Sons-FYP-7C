'use client';
import React, { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Icon } from '@/lib/icons';
import { Drawer, Field, inputStyle, Button, MoneyInput } from './ui';
import { money } from '@/lib/format';
import { BankPicker } from './bank-picker';

function Pills({
  options,
  value,
  onChange,
}: {
  options: [string, string, string?][];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {options.map(([val, label, icon]) => {
        const on = value === val;
        return (
          <button
            key={val}
            type="button"
            onClick={() => onChange(val)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 11,
              fontSize: 12.5,
              fontWeight: 600,
              fontFamily: 'inherit',
              cursor: 'pointer',
              border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
              background: on ? 'var(--green-100)' : 'var(--surface2)',
              color: on ? 'var(--green-700)' : 'var(--text2)',
            }}
          >
            {icon && <Icon name={icon} size={14} />}
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Searchable customer dropdown (combobox) — filter by name/code/village/phone.
export function CustomerCombobox({
  customers,
  value,
  onChange,
  error,
}: {
  customers: any[];
  value: string;
  onChange: (id: string) => void;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const selected = customers.find((c) => c.id === value);
  const ql = q.trim().toLowerCase();
  const filtered = ql
    ? customers.filter((c) =>
        `${c.name} ${c.code} ${c.village || ''} ${c.phone || ''}`
          .toLowerCase()
          .includes(ql),
      )
    : customers;
  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        style={{
          ...inputStyle,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          textAlign: 'left',
          borderColor: error ? 'var(--danger)' : 'var(--line)',
        }}
      >
        <span
          style={{
            color: selected ? 'var(--text)' : 'var(--text3)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {selected ? `${selected.name} · ${selected.code}` : '— Select customer —'}
        </span>
        <Icon name="cdown" size={15} />
      </button>
      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 50,
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 12,
            boxShadow: 'var(--shadow)',
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: 8, borderBottom: '1px solid var(--line2)' }}>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer…"
              style={{ ...inputStyle, padding: '8px 10px' }}
            />
          </div>
          <div className="agp-scroll" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 12, fontSize: 12, color: 'var(--text3)', textAlign: 'center' }}>
                No customers found
              </div>
            ) : (
              filtered.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onChange(c.id);
                    setOpen(false);
                    setQ('');
                  }}
                  style={{
                    display: 'block',
                    width: '100%',
                    textAlign: 'left',
                    padding: '9px 11px',
                    border: 'none',
                    background: c.id === value ? 'var(--surface2)' : 'transparent',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    color: 'inherit',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text3)' }}>
                    {c.code}
                    {c.village ? ` · ${c.village}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ModeToggle({
  mode,
  setMode,
}: {
  mode: string;
  setMode: (m: string) => void;
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 5,
        padding: 5,
        borderRadius: 13,
        background: 'var(--surface2)',
        border: '1px solid var(--line)',
        marginBottom: 16,
      }}
    >
      {[
        ['purchase', 'Purchase'],
        ['payment', 'Payment'],
      ].map(([m, l]) => {
        const on = mode === m;
        return (
          <button
            key={m}
            onClick={() => setMode(m)}
            style={{
              flex: 1,
              padding: '9px',
              borderRadius: 10,
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'inherit',
              fontSize: 13,
              fontWeight: on ? 700 : 500,
              background: on ? 'var(--surface)' : 'transparent',
              color: on ? 'var(--green-700)' : 'var(--text2)',
              boxShadow: on ? 'var(--shadow-sm)' : 'none',
            }}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

function ErrMsg({ msg }: { msg: string }) {
  if (!msg) return null;
  return (
    <div
      style={{
        fontSize: 12.5,
        fontWeight: 600,
        color: 'var(--danger)',
        background: 'var(--danger-100)',
        borderRadius: 10,
        padding: '8px 11px',
        marginBottom: 12,
      }}
    >
      {msg}
    </div>
  );
}

export function useCustomers(open: boolean) {
  const [customers, setCustomers] = useState<any[]>([]);
  useEffect(() => {
    // Sirf ACTIVE customers — inactive ko nayi entry nahi de sakte
    if (open) api.get('/customers?status=ACTIVE').then(setCustomers).catch(() => {});
  }, [open]);
  return customers;
}

// "Collected by" — customer khud aaya ya koi doosra banda (naam + rishta)
function CollectorPicker({
  who,
  setWho,
  name,
  setName,
  relation,
  setRelation,
}: {
  who: string;
  setWho: (v: string) => void;
  name: string;
  setName: (v: string) => void;
  relation: string;
  setRelation: (v: string) => void;
}) {
  return (
    <>
      <Field label="Collected by">
        <Pills
          options={[
            ['self', 'Self', 'user'],
            ['third', 'Someone else', 'users'],
          ]}
          value={who}
          onChange={setWho}
        />
      </Field>
      {who === 'third' && (
        <>
          <Field label="Collector's Name">
            <input
              style={inputStyle}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Akram"
            />
          </Field>
          <Field label="Relationship to Customer">
            <input
              style={inputStyle}
              value={relation}
              onChange={(e) => setRelation(e.target.value)}
              placeholder="e.g. Son, Brother, Munshi, Labourer"
            />
          </Field>
        </>
      )}
    </>
  );
}

/*
 * Opening Balance yahan jaan boojh kar nahi hai.
 *
 * Wo shuru mein tha, jab purane register se baqaya software mein daala ja
 * raha tha. Wo kaam ho chuka — aur us ke baad ye khana sirf ghalti ki jagah
 * bacha rehta hai: dabaane par customer ka baqaya bina kisi maal ke barh
 * jata hai, aur us qatar ke peeche koi bill ya raseed hoti hi nahi.
 *
 * Purani entries apna naam khud saath rakhti hain, is liye wo jyon ki tyon
 * nazar aati rehti hain.
 */
const SHOP_ITEMS: [string, string, string][] = [
  ['cash', 'Cash', 'coins'],
  ['fert', 'Fertilizer', 'sprout'],
  ['spray', 'Spray', 'spray'],
  ['diesel', 'Diesel', 'fuel'],
  ['bill', 'Bill Payment', 'receipt'],
  // Maal customer tak pohnchane ka karaya — dukaan deti hai, khate par charhta hai
  ['fare', 'Rickshaw Fare', 'fuel'],
];

/** Jin entries mein dukaan se paisa waqai nikalta hai. */
const MONEY_OUT = new Set(['cash', 'diesel', 'bill']);
/** Cash apni tareef se hi golak se jata hai. */
const ALWAYS_CASH = new Set(['cash']);

export function ShopDrawer({
  open,
  onClose,
  onSaved,
  initialMode = 'purchase',
  paymentOnly = false,
  purchaseOnly = false,
  initialItem = 'cash',
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (data: any) => void;
  initialMode?: 'purchase' | 'payment';
  paymentOnly?: boolean;
  purchaseOnly?: boolean;
  initialItem?: string;
}) {
  const { notify } = useApp();
  const customers = useCustomers(open);
  const [mode, setMode] = useState('purchase');
  const [itemK, setItemK] = useState('cash');
  const [forCustomerId, setForCustomerId] = useState('');
  const [amount, setAmount] = useState('');
  /*
   * Maal dukaan ke apne stock se jata hai — is liye product chuna jata hai,
   * likha nahi.
   *
   * Pehle yahan sirf naam likha jata tha ("DAP") aur boriyan. Khata charh
   * jata tha magar stock ko koi haath nahi lagta tha: maal dukaan se ja
   * chuka hota aur software ko lagta rehta ke abhi paas hai. Likha hua naam
   * kisi product se jurhta bhi nahi — "DAP", "Dap 50kg", "D.A.P" sab alag
   * cheezen ban jate.
   */
  const [goods, setGoods] = useState<any[] | null>(null);
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('');
  const [who, setWho] = useState('self');
  const [collectorName, setCollectorName] = useState('');
  const [collectorRelation, setCollectorRelation] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  // Paisa kahan se gaya — golak se ya kisi bank account se
  const [method, setMethod] = useState<'CASH' | 'ONLINE'>('CASH');
  const [bankId, setBankId] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(paymentOnly ? 'payment' : purchaseOnly ? 'purchase' : initialMode);
      setItemK(initialItem);
      setForCustomerId('');
      setMethod('CASH');
      setBankId('');
      setAmount('');
      setProductId('');
      setQty('');
      setWho('self');
      setCollectorName('');
      setCollectorRelation('');
      setErr('');
      setRemaining(null);
      api.get('/shop').then((s: any) => setRemaining(s?.summary?.remaining ?? null)).catch(() => {});
      api
        .get('/products/catalogue')
        .then((r: any) => setGoods(r?.products ?? r ?? []))
        .catch(() => setGoods([]));
    }
  }, [open, initialItem]);

  // Is entry se paisa waqai nikal raha hai ya nahi; cash par chunne ko kuch
  // nahi — wo hamesha golak se hi jata hai
  const movesMoney = mode === 'purchase' && MONEY_OUT.has(itemK);
  const canPickSource = movesMoney && !ALWAYS_CASH.has(itemK);

  /** Jin qismon mein dukaan ka apna maal jata hai */
  const fromStock = mode === 'purchase' && (itemK === 'fert' || itemK === 'spray');
  const picked = (goods ?? []).find((g: any) => g.id === productId) ?? null;

  /*
   * Product aur maqdar se raqam khud ban jati hai — magar band nahi hoti.
   *
   * Grower ko bhao alag diya ja sakta hai, aur counter par wo faisla wahin
   * hota hai. Khana bhar dena madad hai; taala laga dena dukaan ka faisla
   * chheen lena hai.
   */
  const setPicked = (id: string) => {
    setProductId(id);
    const g = (goods ?? []).find((x: any) => x.id === id);
    const q = parseFloat(qty);
    if (g && q > 0) setAmount(String(Math.round(g.sellPrice * q)));
  };
  const setQtyAnd = (v: string) => {
    setQty(v);
    const q = parseFloat(v);
    if (picked && q > 0) setAmount(String(Math.round(picked.sellPrice * q)));
  };

  const save = async () => {
    // Purani baqaya seedhi Credit Khata ki hai — koi customer select nahi hota.
    if (mode === 'purchase' && itemK !== 'baqaya' && !forCustomerId) {
      setErr('Please select customer');
      return;
    }
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      setErr('Please enter a valid amount.');
      return;
    }
    if (fromStock && !productId) {
      setErr('Choose the item from the shop stock.');
      return;
    }
    if (fromStock && !(parseFloat(qty) > 0)) {
      setErr('Enter how much was given.');
      return;
    }
    if (mode === 'purchase' && itemK !== 'baqaya' && who === 'third' && !collectorName.trim()) {
      setErr('Please enter the name of the person collecting.');
      return;
    }
    if (canPickSource && method === 'ONLINE' && !bankId) {
      setErr('Choose the account this is paid from.');
      return;
    }
    /*
     * Maal wali entry ki tafseel server khud banata hai — product ke naam,
     * maqdar aur unit se. Yahan likh kar bhejne se do jagah do soorten ban
     * jatin: khate par kuch aur, stock par kuch aur.
     */
    let detail = '';
    if (itemK === 'bill') detail = 'Electricity bill';
    else if (itemK === 'baqaya') detail = 'Opening balance (from register)';
    // Baqaya par "collected by" ka sawal hi nahi — CollectorPicker chhupa hua hai
    const third = who === 'third' && itemK !== 'baqaya';
    const cName = third ? collectorName.trim() : '';
    const cRel = third ? collectorRelation.trim() : '';
    setBusy(true);
    setErr('');
    try {
      const data =
        mode === 'purchase'
          ? await api.post('/shop/purchases', {
              itemK,
              // Purani baqaya seedhi Credit Khata ki hai — kisi customer ke naam nahi
              forCustomerId: itemK === 'baqaya' ? undefined : forCustomerId || undefined,
              amount: amt,
              detail,
              // Apne stock se gaya maal — stock yahin se ghatega
              productId: fromStock ? productId : undefined,
              qty: fromStock ? parseFloat(qty) : undefined,
              method: canPickSource ? method : undefined,
              bankAccountId:
                canPickSource && method === 'ONLINE' ? bankId : undefined,
              collectorName: cName,
              collectorRelation: cRel,
            })
          : await api.post('/shop/payments', { amount: amt });
      notify(mode === 'purchase' ? 'Shop purchase added' : 'Shop payment added', money(amt), 'gold');
      onSaved(data);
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
      title={paymentOnly ? 'Credit Khata Payment' : 'Credit Khata Entry'}
      sub={paymentOnly ? 'Payment to the shop' : 'Shop purchase or payment'}
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Save'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      {!paymentOnly && !purchaseOnly && <ModeToggle mode={mode} setMode={setMode} />}
      {mode === 'payment' && remaining != null && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '11px 14px', borderRadius: 12, background: 'var(--danger-100)', marginBottom: 14 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text2)' }}>Balance Payable</span>
          <span className="agp-fz agp-num" style={{ fontSize: 17, fontWeight: 700, color: remaining > 0 ? 'var(--danger)' : 'var(--green-600)' }}>{money(remaining)}</span>
        </div>
      )}
      {mode === 'purchase' && (
        <>
          <Field label="Item">
            <Pills
              options={SHOP_ITEMS}
              value={itemK}
              onChange={(k) => {
                setItemK(k);
                // Baqaya par customer ka koi taalluq nahi — pehle se chuna hua saaf karo
                if (k === 'baqaya') setForCustomerId('');
              }}
            />
          </Field>
          {itemK === 'baqaya' ? (
            <div style={{ padding: '10px 13px', borderRadius: 12, background: 'var(--gold-100)', border: '1px solid var(--line2)', fontSize: 12, color: 'var(--text2)', marginBottom: 14, lineHeight: 1.5 }}>
              Outstanding balance carried over from the paper register. This is added directly to the credit khata and is not linked to any customer.
            </div>
          ) : (
            <Field label="For Customer *">
              <CustomerCombobox
                customers={customers}
                value={forCustomerId}
                onChange={setForCustomerId}
                error={!!err && !forCustomerId}
              />
            </Field>
          )}
          {fromStock && (
            <>
              <Field label={itemK === 'fert' ? 'Fertilizer *' : 'Pesticide *'}>
                {goods === null ? (
                  <div style={{ fontSize: 12, color: 'var(--text3)' }}>Loading stock…</div>
                ) : goods.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--gold-600)', fontWeight: 600, lineHeight: 1.5 }}>
                    No products yet — add them on the Products screen first.
                  </div>
                ) : (
                  <select
                    style={inputStyle}
                    value={productId}
                    onChange={(e) => setPicked(e.target.value)}
                  >
                    <option value="">Choose from shop stock…</option>
                    {goods.map((g: any) => (
                      <option key={g.id} value={g.id}>
                        {g.name} — {g.stockQty} {g.unit} left
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={`How much${picked ? ` (${picked.unit})` : ''} *`}>
                <input
                  style={inputStyle}
                  type="number"
                  value={qty}
                  onChange={(e) => setQtyAnd(e.target.value)}
                  placeholder="0"
                />
              </Field>
              {/*
                Stock ka hindsa saamne — maal dene se pehle, baad mein nahi.
                Server bhi rokta hai, magar wo "nahi" counter par us waqt
                aata hai jab banda saamne khara hota hai.
              */}
              {picked && (
                <div
                  style={{
                    marginTop: -6, marginBottom: 13, fontSize: 11,
                    lineHeight: 1.55,
                    color:
                      parseFloat(qty) > picked.stockQty
                        ? 'var(--danger)'
                        : 'var(--text3)',
                  }}
                >
                  {parseFloat(qty) > picked.stockQty
                    ? `Only ${picked.stockQty} ${picked.unit} in stock.`
                    : `${picked.stockQty} ${picked.unit} in stock · Rs ${Math.round(picked.sellPrice)} per ${picked.unit}. This comes out of the shop stock.`}
                </div>
              )}
            </>
          )}
          {itemK !== 'baqaya' && (
            <CollectorPicker
              who={who}
              setWho={setWho}
              name={collectorName}
              setName={setCollectorName}
              relation={collectorRelation}
              setRelation={setCollectorRelation}
            />
          )}
        </>
      )}
      {/* Paisa kahan se gaya. Cash par poochna kuch nahi — magar batana
          zaroori hai, warna banda samajhta hai ye sirf kaghazi entry hai. */}
      {movesMoney && !canPickSource && (
        <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12, color: 'var(--text2)', marginBottom: 13, lineHeight: 1.55 }}>
          This comes out of the cash in hand.
        </div>
      )}

      {canPickSource && (
        <>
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
          {method === 'ONLINE' && (
            <BankPicker
              value={bankId}
              onChange={setBankId}
              hint="This amount will go out of that account."
            />
          )}
        </>
      )}

      <Field
        label={
          mode === 'payment'
            ? 'Amount (Rs)'
            : itemK === 'fert'
              ? 'Total Amount (Rs)'
              : itemK === 'spray'
                ? 'Total Price (Rs)'
                : itemK === 'bill'
                  ? 'Bill Amount (Rs)'
                  : itemK === 'baqaya'
                    ? 'Opening Balance (Rs)'
                    : 'Amount (Rs)'
        }
      >
        <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
      </Field>
    </Drawer>
  );
}

export function PetrolDrawer({
  open,
  onClose,
  onSaved,
  initialMode = 'purchase',
  paymentOnly = false,
  purchaseOnly = false,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (data: any) => void;
  initialMode?: 'purchase' | 'payment';
  paymentOnly?: boolean;
  purchaseOnly?: boolean;
}) {
  const { notify } = useApp();
  const customers = useCustomers(open);
  const [mode, setMode] = useState('purchase');
  const [forCustomerId, setForCustomerId] = useState('');
  const [litres, setLitres] = useState('');
  const [rate, setRate] = useState('275');
  const [cashAmount, setCashAmount] = useState('');
  const [amount, setAmount] = useState('');
  const [who, setWho] = useState('self');
  const [cashSource, setCashSource] = useState<'customer' | 'ceo' | 'credit'>('customer');
  const [collectorName, setCollectorName] = useState('');
  const [collectorRelation, setCollectorRelation] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(paymentOnly ? 'payment' : purchaseOnly ? 'purchase' : initialMode);
      setForCustomerId('');
      setLitres('');
      setRate('275');
      setCashAmount('');
      setAmount('');
      setWho('self');
      setCashSource('customer');
      setCollectorName('');
      setCollectorRelation('');
      setErr('');
      setRemaining(null);
      api.get('/petrol').then((s: any) => setRemaining(s?.summary?.remaining ?? null)).catch(() => {});
    }
  }, [open]);

  const isCashMode = cashSource === 'ceo' || cashSource === 'credit';
  const total = isCashMode
    ? (parseFloat(cashAmount) || 0)
    : (parseFloat(litres) || 0) * (parseFloat(rate) || 0);

  const save = async () => {
    setBusy(true);
    setErr('');
    try {
      let data;
      if (mode === 'purchase') {
        if (!forCustomerId) {
          setErr('Please select customer');
          setBusy(false);
          return;
        }
        if (isCashMode) {
          // CEO / Credit source — sirf amount chahiye
          const amt = parseFloat(cashAmount);
          if (!amt || amt <= 0) {
            setErr('Please enter a valid amount.');
            setBusy(false);
            return;
          }
          if (who === 'third' && !collectorName.trim()) {
            setErr('Please enter the name of the person collecting.');
            setBusy(false);
            return;
          }
          data = await api.post('/petrol/purchases', {
            forCustomerId: forCustomerId || undefined,
            amount: amt,
            cashSource,
            collectorName: who === 'third' ? collectorName.trim() : '',
            collectorRelation: who === 'third' ? collectorRelation.trim() : '',
          });
        } else {
          // Customer source — litres × rate
          const l = parseFloat(litres);
          const r = parseFloat(rate);
          if (!l || !r) {
            setErr('Please enter the quantity and rate.');
            setBusy(false);
            return;
          }
          if (who === 'third' && !collectorName.trim()) {
            setErr('Please enter the name of the person collecting.');
            setBusy(false);
            return;
          }
          data = await api.post('/petrol/purchases', {
            forCustomerId: forCustomerId || undefined,
            litres: l,
            rate: r,
            cashSource,
            collectorName: who === 'third' ? collectorName.trim() : '',
            collectorRelation: who === 'third' ? collectorRelation.trim() : '',
          });
        }
      } else {
        const amt = parseFloat(amount);
        if (!amt || amt <= 0) {
          setErr('Please enter a valid amount.');
          setBusy(false);
          return;
        }
        data = await api.post('/petrol/payments', { amount: amt });
      }
      notify('Petrol entry saved', mode === 'purchase' ? money(total) : money(parseFloat(amount)), 'info');
      onSaved(data);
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
      title={paymentOnly ? 'Petrol Pump Payment' : 'Petrol Pump Entry'}
      sub={paymentOnly ? 'Payment to the pump' : 'Diesel purchase or payment'}
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Save'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      {!paymentOnly && !purchaseOnly && <ModeToggle mode={mode} setMode={setMode} />}
      {mode === 'payment' && remaining != null && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '11px 14px', borderRadius: 12, background: 'var(--danger-100)', marginBottom: 14 }}>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text2)' }}>Balance Payable</span>
          <span className="agp-fz agp-num" style={{ fontSize: 17, fontWeight: 700, color: remaining > 0 ? 'var(--danger)' : 'var(--green-600)' }}>{money(remaining)}</span>
        </div>
      )}
      {mode === 'purchase' ? (
        <>
          <Field label="For Customer *">
            <CustomerCombobox
              customers={customers}
              value={forCustomerId}
              onChange={setForCustomerId}
              error={!!err && !forCustomerId}
            />
          </Field>
          <Field label="Cash Source">
            <Pills
              options={[
                ['customer', 'Customer Account (Diesel)', 'fuel'],
                ['ceo', 'CEO Account (Cash)', 'coins'],
                ['credit', 'Credit Account (Cash)', 'receipt'],
              ]}
              value={cashSource}
              onChange={(v) => setCashSource(v as 'customer' | 'ceo' | 'credit')}
            />
            {cashSource === 'ceo' && (
              <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 10, background: 'var(--gold-100)', fontSize: 11.5, color: 'var(--gold-700)', fontWeight: 600 }}>
                ⚠️ CEO se cash liya — customer ledger mein CASH entry hogi (petrol pump balance pe asar nahi)
              </div>
            )}
            {cashSource === 'credit' && (
              <div style={{ marginTop: 8, padding: '8px 11px', borderRadius: 10, background: 'var(--gold-100)', fontSize: 11.5, color: 'var(--gold-700)', fontWeight: 600 }}>
                ⚠️ Credit Khata se cash liya — customer ledger mein CASH entry + Credit Khata balance update hogi (petrol pump pe asar nahi)
              </div>
            )}
          </Field>
          {isCashMode ? (
            <>
              <Field label="Amount (Rs)">
                <MoneyInput value={cashAmount} onChange={setCashAmount} placeholder="0" />
              </Field>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 14px',
                  borderRadius: 12,
                  background: 'var(--surface2)',
                  border: '1px solid var(--line)',
                  fontSize: 13,
                }}
              >
                <span style={{ color: 'var(--text2)' }}>Total</span>
                <span className="agp-num" style={{ fontWeight: 700 }}>
                  {money(total)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Field label="Litres">
                    <input
                      style={inputStyle}
                      type="number"
                      value={litres}
                      onChange={(e) => setLitres(e.target.value)}
                      placeholder="0"
                    />
                  </Field>
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="Rate (Rs / L)">
                    <MoneyInput value={rate} onChange={setRate} />
                  </Field>
                </div>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '11px 14px',
                  borderRadius: 12,
                  background: 'var(--surface2)',
                  border: '1px solid var(--line)',
                  fontSize: 13,
                }}
              >
                <span style={{ color: 'var(--text2)' }}>Total</span>
                <span className="agp-num" style={{ fontWeight: 700 }}>
                  {money(total)}
                </span>
              </div>
            </>
          )}
          <div style={{ height: 14 }} />
          <CollectorPicker
            who={who}
            setWho={setWho}
            name={collectorName}
            setName={setCollectorName}
            relation={collectorRelation}
            setRelation={setCollectorRelation}
          />
        </>
      ) : (
        <Field label="Amount (Rs)">
          <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
        </Field>
      )}
    </Drawer>
  );
}

const CROP_OPTS: [string, string, string][] = [
  ['WHEAT', 'Wheat', 'wheat'],
  ['RICE', 'Rice', 'package'],
];

export function BuyDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (data: any) => void;
}) {
  const { notify } = useApp();
  const [crop, setCrop] = useState('WHEAT');
  const [boree, setBoree] = useState('');
  const [man, setMan] = useState('');
  const [seller, setSeller] = useState('');
  const [rate, setRate] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCrop('WHEAT');
      setBoree('');
      setMan('');
      setSeller('');
      setRate('');
      setErr('');
    }
  }, [open]);

  // boree <-> man (1 boree = 1.25 Man)
  const onBoree = (v: string) => {
    setBoree(v);
    const b = parseFloat(v);
    setMan(b ? String(Math.round(b * 1.25 * 100) / 100) : '');
  };
  const onMan = (v: string) => {
    setMan(v);
    const m = parseFloat(v);
    setBoree(m ? String(Math.round((m / 1.25) * 100) / 100) : '');
  };

  const buyTotal = (parseFloat(man) || 0) * (parseFloat(rate) || 0);

  const save = async () => {
    const m = parseFloat(man);
    if (!m || m <= 0) {
      setErr('Please enter the weight or number of sacks.');
      return;
    }
    if (!seller.trim()) {
      setErr("Please enter the seller's name.");
      return;
    }
    const r = parseFloat(rate);
    if (!r || r <= 0) {
      setErr('Please enter the rate in Rs per Man.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const data = await api.post('/stock/buy', {
        crop,
        man: m,
        boree: parseFloat(boree) || undefined,
        seller: seller.trim(),
        rate: r,
      });
      notify('Stock kharidi', `${m} Man ${crop} · ${money(buyTotal)}`, 'green');
      onSaved(data);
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
      title="Buy Stock"
      sub="Buy crop from an outside seller and add it to stock"
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Add to Stock'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      <Field label="Crop">
        <Pills options={CROP_OPTS} value={crop} onChange={setCrop} />
      </Field>
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <Field label="Number of Sacks">
            <input
              style={inputStyle}
              type="number"
              value={boree}
              onChange={(e) => onBoree(e.target.value)}
              placeholder="0"
            />
          </Field>
        </div>
        <div style={{ flex: 1 }}>
          <Field label="Total Man (40 KG)">
            <input
              style={inputStyle}
              type="number"
              value={man}
              onChange={(e) => onMan(e.target.value)}
              placeholder="0"
            />
          </Field>
        </div>
      </div>
      <Field label="Seller *">
        <input
          style={inputStyle}
          value={seller}
          onChange={(e) => setSeller(e.target.value)}
          placeholder="e.g. market or trader name (not a customer)"
        />
      </Field>
      <Field label="Rate (Rs / Man) *">
        <MoneyInput value={rate} onChange={setRate} placeholder="0" />
      </Field>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '11px 14px',
          borderRadius: 12,
          background: 'var(--gold-100)',
          border: '1px solid var(--gold-300)',
          fontSize: 13,
          marginBottom: 10,
        }}
      >
        <span style={{ color: 'var(--gold-600)', fontWeight: 600 }}>
          Stock mein add hoga
        </span>
        <span className="agp-num agp-fz" style={{ fontWeight: 700 }}>
          {man || 0} Man
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '11px 14px',
          borderRadius: 12,
          background: 'var(--danger-100)',
          fontSize: 13,
        }}
      >
        <span style={{ color: 'var(--text2)', fontWeight: 600 }}>
          Kharidari kharcha (CEO se)
        </span>
        <span className="agp-num agp-fz" style={{ fontWeight: 700, color: 'var(--danger)' }}>
          {money(buyTotal)}
        </span>
      </div>
    </Drawer>
  );
}

export function SellDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (data: any) => void;
}) {
  const { notify } = useApp();
  const [crop, setCrop] = useState('WHEAT');
  const [man, setMan] = useState('');
  const [rate, setRate] = useState('4650');
  const [buyer, setBuyer] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setCrop('WHEAT');
      setMan('');
      setRate('4650');
      setBuyer('');
      setErr('');
    }
  }, [open]);

  const total = (parseFloat(man) || 0) * (parseFloat(rate) || 0);

  const save = async () => {
    const m = parseFloat(man);
    const r = parseFloat(rate);
    if (!m || m <= 0 || !r || r <= 0) {
      setErr('Please enter the weight and rate.');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const data = await api.post('/stock/sell', { crop, man: m, rate: r, buyer });
      notify('Stock sold', `${m} Man · ${money(total)}`, 'gold');
      onSaved(data);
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
      title="Sell Stock"
      sub="Sell crop from stock"
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Record Sale'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      <Field label="Crop">
        <Pills options={CROP_OPTS} value={crop} onChange={setCrop} />
      </Field>
      <div style={{ display: 'flex', gap: 12 }}>
        <div style={{ flex: 1 }}>
          <Field label="Weight (Man)">
            <input
              style={inputStyle}
              type="number"
              value={man}
              onChange={(e) => setMan(e.target.value)}
              placeholder="0"
            />
          </Field>
        </div>
        <div style={{ flex: 1 }}>
          <Field label="Rate (Rs / Man)">
            <MoneyInput value={rate} onChange={setRate} />
          </Field>
        </div>
      </div>
      <Field label="Buyer">
        <input
          style={inputStyle}
          value={buyer}
          onChange={(e) => setBuyer(e.target.value)}
          placeholder="Buyer / company name"
        />
      </Field>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          padding: '11px 14px',
          borderRadius: 12,
          background: 'var(--surface2)',
          border: '1px solid var(--line)',
          fontSize: 13,
        }}
      >
        <span style={{ color: 'var(--text2)' }}>Total value</span>
        <span className="agp-num" style={{ fontWeight: 700 }}>
          {money(total)}
        </span>
      </div>
    </Drawer>
  );
}

/*
 * CEO khud sirf PAISA deta hai — maal nahi.
 *
 * Pehle yahan Fertilizer aur Spray bhi the. Maal dukaan se jata hai aur us ka
 * record wahin banta hai (Credit Khata, aur POS ki bikri) — CEO ke khate se
 * bhi maal darj karne ka matlab ye tha ke wahi bori do jagah chadh sakti thi.
 * Ab yahan sirf wo tareeqe hain jin mein waqai paisa CEO ke haath se nikalta
 * hai.
 *
 * Purani FERT/SPRAY wali entries apni jagah salamat hain aur ledger par waise
 * hi nazar aati hain — sirf nayi banane ka raasta band hua hai.
 */
const CEO_GIVE_KINDS: [string, string, string][] = [
  ['CASH', 'Cash', 'coins'],
  ['CHEQUE', 'Cheque', 'file'],
  ['BILL', 'Bill Payment', 'receipt'],
];

// CEO direct payment to a customer (Cash/Cheque/Bill) — customer ledger mein.
export function CeoGiveDrawer({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { notify } = useApp();
  const customers = useCustomers(open);
  const [forCustomerId, setForCustomerId] = useState('');
  const [kind, setKind] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [who, setWho] = useState('self');
  const [collectorName, setCollectorName] = useState('');
  const [collectorRelation, setCollectorRelation] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setForCustomerId('');
      setKind('CASH');
      setAmount('');
      setWho('self');
      setCollectorName('');
      setCollectorRelation('');
      setErr('');
    }
  }, [open]);

  const save = async () => {
    if (!forCustomerId) {
      setErr('Please select customer');
      return;
    }
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) {
      setErr('Please enter a valid amount.');
      return;
    }
    if (who === 'third' && !collectorName.trim()) {
      setErr('Please enter the name of the person collecting.');
      return;
    }
    const desc = kind === 'BILL' ? 'Electricity bill' : '';
    setBusy(true);
    setErr('');
    try {
      await api.post(`/customers/${forCustomerId}/transactions`, {
        kind,
        /*
         * Ye CEO ki apni jeb se ja raha hai, dukaan ki daraz se nahi.
         *
         * Bina is nishan ke ye entry Credit Khata par bhi charh jati hai (jo
         * dukaan ka khata hai) aur golak se bhi kat jati — dono ghalat. Aur
         * CEO Khata apni entries "jis par mirror na ho" se pehchanta hai, is
         * liye wo apne hi khate se ghayab ho jati.
         */
        fromCeo: true,
        amount: amt,
        desc,
        collectorName: who === 'third' ? collectorName.trim() : '',
        collectorRelation: who === 'third' ? collectorRelation.trim() : '',
      });
      const cust = customers.find((c) => c.id === forCustomerId);
      const label = CEO_GIVE_KINDS.find((k) => k[0] === kind)?.[1] || kind;
      notify('Given to customer', `${label} · ${money(amt)}${cust ? ' · ' + cust.name : ''}`, 'green');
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
      open={open}
      onClose={onClose}
      title="Pay Customer"
      sub="Direct payment from the CEO, recorded in the customer's ledger"
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : 'Record Payment'}
        </Button>
      }
    >
      <ErrMsg msg={err} />
      <Field label="Customer *">
        <CustomerCombobox
          customers={customers}
          value={forCustomerId}
          onChange={setForCustomerId}
          error={!!err && !forCustomerId}
        />
      </Field>
      <Field label="Type">
        <Pills options={CEO_GIVE_KINDS} value={kind} onChange={setKind} />
      </Field>
      <CollectorPicker
        who={who}
        setWho={setWho}
        name={collectorName}
        setName={setCollectorName}
        relation={collectorRelation}
        setRelation={setCollectorRelation}
      />
      <Field label={kind === 'BILL' ? 'Bill Amount (Rs)' : 'Amount (Rs)'}>
        <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
      </Field>
    </Drawer>
  );
}
