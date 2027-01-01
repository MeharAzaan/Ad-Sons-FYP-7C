'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money, num, dtfmt } from '@/lib/format';
import { Drawer, EmptyState, Field, inputStyle, MoneyInput, Pill, Spinner } from '@/components/ui';
import { BankPicker } from '@/components/bank-picker';
import { SourceTag } from '@/components/source-tag';
import { useAuth } from '@/lib/auth';

/**
 * Kissan card — wohi safha jo dukaan ke software par hai.
 *
 * Kissan apna card le kar aata hai aur kehta hai "is mein se paise nikaal do".
 * Hum apni machine se nikaal kar usay cash dete hain; raqam hamare account
 * mein aati hai aur us par hamari fee hamara munafa hai.
 *
 * Ye safha yahan is liye hai ke mobile app YEHI website dikhati hai. Jo cheez
 * yahan na ho, wo phone par bhi nahi hoti — chahe dukaan ke counter par mojood
 * ho. Hindse, qawaid aur naam sab wahi hain jo POS par hain, taake do jagah do
 * jawab na banen.
 */

/**
 * Bank apni fee khud kaat kar baqi bhejta hai — 2%.
 *
 * Ye khana yahan likhne ke liye nahi hai: bank ka faisla hai, dukaan ka nahi.
 * Nazar phir bhi aata hai, hisaab wali lakeer par.
 */
const BANK_FEE = 2;

/** Hamari apni fee — aksar inhi mein se koi */
const QUICK = [1.5, 1.8, 2, 2.5];

/**
 * Kissan card ki raqam SIRF Bank of Punjab mein aati hai.
 *
 * Machine usi bank ki hai — paisa kahin aur ja hi nahi sakta.
 */
const IN_BANK = /punjab|\bbop\b/i;

/** Haq kis shakl mein ada hua */
const KIND: [string, string, string, string][] = [
  ['CASH', 'Cash', 'coins', 'Out of the till'],
  ['ONLINE', 'Bank', 'card', 'From an account'],
  ['ACCOUNT', 'Their account', 'users', 'Onto their khata'],
  ['GOODS', 'Goods', 'package', 'Took goods instead'],
];
const kindLabel = (k: string) => KIND.find(([v]) => v === k)?.[1] ?? k;

const n = (v: string) => {
  const x = parseFloat(String(v).replace(/[^0-9.]/g, ''));
  return Number.isFinite(x) ? x : 0;
};
const r2 = (x: number) => Math.round(x * 100) / 100;

const DAYS: [number, string][] = [
  [1, 'Today'],
  [7, '7 days'],
  [30, '30 days'],
];

export default function KissanPage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  const [days, setDays] = useState(7);
  const [tab, setTab] = useState<'rows' | 'cards'>('rows');
  const [drawer, setDrawer] = useState(false);
  const [payFor, setPayFor] = useState<any | null>(null);
  /* Jis adaigi ko wapas liya ja raha hai — card ka naam saath, taake
     poochhte waqt saamne rahe ke ye kis ki adaigi thi */
  const [undoFor, setUndoFor] = useState<any | null>(null);

  const load = useCallback((span: number) => {
    const to = new Date();
    const from = new Date(+to - (span - 1) * 86400000);
    const ymd = (x: Date) => x.toISOString().slice(0, 10);
    api
      .get(`/kissan?from=${ymd(from)}&to=${ymd(to)}`)
      .then((r: any) => (setD(r), setErr('')))
      .catch(() => setErr('Could not load the kissan card record.'));
  }, []);

  useEffect(() => { load(days); }, [days, load]);

  if (!d && !err) return <Spinner full label="Loading kissan card…" />;

  const s = d?.summary ?? {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      {/* header */}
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
          <Icon name="card" size={24} />
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="agp-fz agp-banner-title" style={{ fontSize: 21, fontWeight: 700, color: '#fff' }}>
            Kissan Card
          </div>
          <div style={{ fontSize: 12.5, opacity: 0.85 }}>
            Money taken out on a farmer&apos;s card — and what we still owe them
          </div>
        </div>
        <button
          onClick={() => setDrawer(true)}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '10px 15px', borderRadius: 12, border: 'none',
            background: 'var(--gold-300)', color: '#2b2000',
            fontWeight: 700, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit',
          }}
        >
          <Icon name="plus" size={15} />New Withdrawal
        </button>
      </div>

      {err && (
        <div style={{ padding: '11px 14px', borderRadius: 12, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12.5 }}>
          {err}
        </div>
      )}

      {/*
        Char hindse jo aapas mein juray hue hain: card se kitna nikla, bank ne
        apna kitna kaata, hamara munafa kitna bana, aur kissan ka haq kitna.
        Paanchwan alag rakha hai — jo abhi hamare zimme hai.
      */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
        {([
          ['Taken out', money(s.amount ?? 0), 'var(--text)'],
          ['Bank kept', money(s.bankFee ?? 0), 'var(--text3)'],
          ['Our fee', money(s.fee ?? 0), 'var(--green-600)'],
          ["Farmer's due", money(s.payable ?? 0), 'var(--text2)'],
          ['Still owed', money(s.pending ?? 0), (s.pending ?? 0) > 0 ? 'var(--danger)' : 'var(--green-600)'],
        ] as const).map(([l, v, c]) => (
          <div key={l} style={{ padding: '13px 15px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)' }}>
            <div style={{ fontSize: 10, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{l}</div>
            <div className="agp-fz agp-num" style={{ fontSize: 17, fontWeight: 700, color: c, marginTop: 3 }}>{v}</div>
          </div>
        ))}
      </div>

      {/*
        Jo hamare zimme hai wo arse se azad hai — 7 din ka safha khula ho aur
        purani baqaya kahin peeche reh jaye, wo sab se bura hai: banda samajhta
        hai hisaab saaf ho chuka.
      */}
      {(d?.pending?.length ?? 0) > 0 && (
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--gold-300)', overflow: 'hidden' }}>
          <div style={{ padding: '13px 18px', borderBottom: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--gold-600)' }}><Icon name="clock" size={16} /></span>
            <span style={{ fontSize: 14, fontWeight: 700 }}>Still owed to farmers</span>
            <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>
              {d.pending.length} — from any day, not just these
            </span>
          </div>
          {d.pending.map((r: any) => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {r.card.holder} · ****{r.card.last4}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                  {dtfmt(r.date)} · took {money(r.amount)} · paid {money(r.paid)}
                </div>
              </div>
              <span className="agp-fz agp-num" style={{ fontSize: 15, fontWeight: 700, color: 'var(--danger)' }}>
                {money(r.pending)}
              </span>
              <button
                onClick={() => setPayFor(r)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '8px 13px', borderRadius: 11, border: 'none',
                  background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
                  color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                <Icon name="coins" size={14} />Pay
              </button>
            </div>
          ))}
        </div>
      )}

      {/* tabs + arsa */}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {([['rows', 'Withdrawals'], ['cards', 'Cards']] as const).map(([k, l]) => {
          const on = tab === k;
          return (
            <button
              key={k}
              onClick={() => setTab(k)}
              style={{
                padding: '8px 15px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 12.5, fontWeight: on ? 700 : 500,
                border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                background: on ? 'var(--green-100)' : 'var(--surface)',
                color: on ? 'var(--green-700)' : 'var(--text2)',
              }}
            >
              {l}
            </button>
          );
        })}
        {tab === 'rows' && (
          <div style={{ display: 'flex', gap: 7, marginLeft: 'auto' }}>
            {DAYS.map(([v, l]) => {
              const on = days === v;
              return (
                <button
                  key={v}
                  onClick={() => setDays(v)}
                  style={{
                    padding: '8px 13px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
                    fontSize: 12, fontWeight: on ? 700 : 500,
                    border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                    background: on ? 'var(--green-100)' : 'var(--surface)',
                    color: on ? 'var(--green-700)' : 'var(--text2)',
                  }}
                >
                  {l}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {tab === 'rows' ? (
        <Rows d={d} onPay={setPayFor} onUndo={setUndoFor} />
      ) : (
        <Cards />
      )}

      <NewWithdrawal
        open={drawer}
        onClose={() => setDrawer(false)}
        onSaved={() => { setDrawer(false); load(days); }}
      />
      <PayPending
        row={payFor}
        onClose={() => setPayFor(null)}
        onSaved={() => { setPayFor(null); load(days); }}
      />
      <ReversePayout
        p={undoFor}
        onClose={() => setUndoFor(null)}
        onDone={() => { setUndoFor(null); load(days); }}
      />
    </div>
  );
}

/* ----------------------------- nikaali gayi raqmein ----------------------------- */

function Rows({
  d,
  onPay,
  onUndo,
}: {
  d: any;
  onPay: (r: any) => void;
  onUndo: (p: any) => void;
}) {
  /*
   * Wapas lene ka button sirf CEO ko.
   *
   * Server par bhi yehi rok hai — yahan chhupana sirf is liye hai ke
   * counter par khara banda aisa button na dekhe jo us ke dabane par
   * waise bhi mana kar dega.
   */
  const { isCEO } = useAuth();
  if (!d?.rows?.length) {
    return (
      <EmptyState
        icon="card"
        title="Nothing on these days"
        body="Money taken out on a farmer's card will show up here."
      />
    );
  }
  return (
    <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', overflow: 'hidden' }}>
      {d.rows.map((r: any) => (
        <div key={r.id} style={{ padding: '14px 18px', borderBottom: '1px solid var(--line2)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, display: 'grid', placeItems: 'center', color: 'var(--gold-600)', background: 'var(--gold-100)' }}>
              <Icon name="card" size={18} />
            </span>
            <div style={{ flex: 1, minWidth: 160 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                {r.card.holder} · ****{r.card.last4}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>
                Into {r.inAccount || '—'} · bank kept {money(r.bankFee)} ({r.bankFeePercent}%)
              </div>
              <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 3, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <Icon name="clock" size={11} />{dtfmt(r.date)}
                {r.byName ? ` · by ${r.byName}` : ''}
                <SourceTag source={r.source} />
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Taken out</div>
              <div className="agp-fz agp-num" style={{ fontSize: 16, fontWeight: 700 }}>{money(r.amount)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Our fee</div>
              <div className="agp-fz agp-num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--green-600)' }}>
                {money(r.fee)} <span style={{ fontSize: 11, color: 'var(--text3)' }}>({r.feePercent}%)</span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>
                {r.pending > 0.009 ? 'Still owed' : "Farmer's due"}
              </div>
              <div className="agp-fz agp-num" style={{ fontSize: 16, fontWeight: 700, color: r.pending > 0.009 ? 'var(--danger)' : 'var(--text2)' }}>
                {money(r.pending > 0.009 ? r.pending : r.payable)}
              </div>
            </div>
            {r.pending > 0.009 && (
              <button
                onClick={() => onPay(r)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '8px 13px', borderRadius: 11, border: 'none',
                  background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
                  color: '#fff', fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit',
                }}
              >
                <Icon name="coins" size={14} />Pay
              </button>
            )}
          </div>

          {/* Har adaigi apni lakeer par — kis shakl mein, kab, aur kis ne */}
          {r.payouts?.length > 0 && (
            <div style={{ marginTop: 10, paddingLeft: 52, display: 'flex', flexDirection: 'column', gap: 5 }}>
              {r.payouts.map((p: any) => (
                <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text2)', flexWrap: 'wrap' }}>
                  <Pill toneName={p.kind === 'CASH' ? 'green' : p.kind === 'ONLINE' ? 'info' : 'gold'}>
                    {kindLabel(p.kind)}
                  </Pill>
                  <span className="agp-num" style={{ fontWeight: 700 }}>{money(p.amount)}</span>
                  <span style={{ color: 'var(--text3)' }}>
                    {p.bankName ? `· ${p.bankName}` : ''}
                    {p.customerName ? `· ${p.customerName}` : ''}
                    {p.billNo ? `· bill ${p.billNo}` : ''}
                    {p.note ? `· ${p.note}` : ''}
                    {` · ${dtfmt(p.date)}`}
                    {p.byName ? ` · by ${p.byName}` : ''}
                  </span>
                  {isCEO && (
                    <button
                      onClick={() => onUndo({ ...p, card: r.card, payable: r.payable })}
                      title="Reverse this payment"
                      style={{
                        marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4,
                        padding: '3px 9px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit',
                        fontSize: 11, fontWeight: 600,
                        border: '1px solid var(--line)', background: 'var(--surface)',
                        color: 'var(--danger)',
                      }}
                    >
                      <Icon name="aleft" size={11} />Reverse
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------- cards ---------------------------------- */

function Cards() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      api
        .get(`/kissan/cards${q.trim() ? `?search=${encodeURIComponent(q.trim())}` : ''}`)
        .then((r: any) => setRows(r.cards ?? r ?? []))
        .catch(() => setRows([]));
    }, q.trim() ? 350 : 0);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <input
        style={inputStyle}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by name or last 4 digits…"
      />
      {rows === null ? (
        <Spinner label="Loading cards…" />
      ) : rows.length === 0 ? (
        <EmptyState icon="card" title="No cards yet" body="A card is saved the first time money is taken out on it." />
      ) : (
        <div style={{ borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', overflow: 'hidden' }}>
          {rows.map((c: any) => (
            <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '13px 18px', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap' }}>
              <span style={{ width: 38, height: 38, flex: 'none', borderRadius: 11, display: 'grid', placeItems: 'center', color: 'var(--gold-600)', background: 'var(--gold-100)' }}>
                <Icon name="card" size={16} />
              </span>
              <div style={{ flex: 1, minWidth: 150 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{c.holder}</div>
                <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 1 }}>
                  ****{c.last4}{c.phone ? ` · ${c.phone}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Times used</div>
                <div className="agp-fz agp-num" style={{ fontSize: 15, fontWeight: 700 }}>{num(c.uses ?? 0)}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: 9.5, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>We earned</div>
                <div className="agp-fz agp-num" style={{ fontSize: 15, fontWeight: 700, color: 'var(--green-600)' }}>{money(c.earned ?? 0)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------------------- nayi nikasi ---------------------------- */

function NewWithdrawal({
  open, onClose, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [holder, setHolder] = useState('');
  const [last4, setLast4] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState('');
  const [feePercent, setFeePercent] = useState('2');
  const [inBankId, setInBankId] = useState('');
  const [inBank, setInBank] = useState<any | null>(null);
  const [banksLoaded, setBanksLoaded] = useState(false);

  // Abhi kitna diya ja raha hai — khali chhorne par poora haq baqaya
  const [payNow, setPayNow] = useState('');
  /*
   * Shuru mein kuch bhi chuna hua nahi.
   *
   * Pehle CASH pehle se chuna hua aata tha. Aam soorat wohi hai, magar
   * counter par haath tezi se chalta hai: banda raqam likh kar seedha
   * Save daba deta hai. Jis dafa adaigi online honi thi, paisa daraz se
   * nikal jata aur us waqt kisi ko pata na chalta.
   *
   * Ek zyada click lagta hai, aur wohi maqsad hai: shakl chunna ek
   * FAISLA hai, us ka jawab pehle se bhara hua nahi hona chahiye.
   */
  const [kind, setKind] = useState('');
  const [bankId, setBankId] = useState('');
  const [custId, setCustId] = useState('');
  const [custs, setCusts] = useState<any[]>([]);
  /*
   * Kis taraf ka khata — dukaan ka apna, ya commission shop ka.
   *
   * Taraf badalte hi chuna hua naam hata diya jata hai: wo naam doosri
   * fehrist ka hai, aur wahan reh jane se paisa us khate par chala jata
   * jis ka zikr hi nahi tha.
   */
  const [side, setSideRaw] = useState<'shop' | 'commission'>('shop');
  const setSide = (v: 'shop' | 'commission') => { setSideRaw(v); setCustId(''); };
  const [growers, setGrowers] = useState<any[]>([]);
  const [billNo, setBillNo] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setHolder(''); setLast4(''); setPhone(''); setAmount('');
    setFeePercent('2'); setPayNow(''); setKind('');
    setBankId(''); setCustId(''); setBillNo(''); setNote(''); setErr('');
    /*
     * Bank of Punjab khud dhoondh kar chun liya jata hai.
     *
     * Na mile to fehrist khul jati hai aur wajah likhi hoti hai — rok dena us
     * se bura hai: paisa nikal chuka hota hai, aur entry rok dene se wo kahin
     * likha hi nahi jata.
     */
    api.get('/banks').then((r: any) => {
      const list = r.accounts ?? [];
      const bop = list.find((b: any) => IN_BANK.test(b.name ?? ''));
      setInBank(bop ?? null);
      setInBankId(bop?.id ?? '');
      setBanksLoaded(true);
    }).catch(() => setBanksLoaded(true));
    api.get('/shop-customers').then((r: any) => setCusts(r.customers ?? r ?? [])).catch(() => {});
    api.get('/customers').then((r: any) => setGrowers(r.customers ?? r ?? [])).catch(() => {});
  }, [open]);

  const amt = n(amount);
  const bankFee = r2((amt * BANK_FEE) / 100);
  const fee = r2((amt * n(feePercent)) / 100);
  const received = r2(amt - bankFee);
  const payable = r2(received - fee);
  const now = payNow.trim() ? n(payNow) : payable;
  const left = r2(payable - now);

  const save = async () => {
    if (holder.trim().length < 2) { setErr("Enter the card holder's name."); return; }
    if (!/^[0-9]{4}$/.test(last4.trim())) { setErr('Enter the last 4 digits of the card.'); return; }
    if (amt <= 0) { setErr('Enter how much was taken out.'); return; }
    if (!inBankId) { setErr('Choose the account the money came into.'); return; }
    if (payable < 0) { setErr('The two fees together are more than the amount.'); return; }
    if (now < 0 || now > payable + 0.009) { setErr(`The farmer is owed ${money(payable)}.`); return; }
    if (now > 0 && !kind) { setErr('Choose how the farmer is being paid — cash, bank, their account, or goods.'); return; }
    if (now > 0 && kind === 'ONLINE' && !bankId) { setErr('Choose the account it was paid from.'); return; }
    if (now > 0 && kind === 'ACCOUNT' && !custId) { setErr('Choose whose account it goes onto.'); return; }

    setBusy(true); setErr('');
    try {
      await api.post('/kissan', {
        holder: holder.trim(),
        last4: last4.trim(),
        phone: phone.trim() || undefined,
        amount: amt,
        bankFeePercent: BANK_FEE,
        feePercent: n(feePercent),
        inAccountId: inBankId,
        note: note.trim() || undefined,
        settle: now > 0
          ? [{
              kind,
              amount: now,
              bankAccountId: kind === 'ONLINE' ? bankId : undefined,
              shopCustomerId: kind === 'ACCOUNT' && side === 'shop' ? custId : undefined,
              customerId: kind === 'ACCOUNT' && side === 'commission' ? custId : undefined,
              billNo: kind === 'GOODS' ? billNo.trim() || undefined : undefined,
            }]
          : undefined,
      });
      onSaved();
    } catch (e: any) {
      setErr(e?.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer open={open} onClose={onClose} title="Kissan Card" sub="Money taken out on a farmer's card">
      {err && <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 11, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12 }}>{err}</div>}

      <Field label="Card holder *">
        <input style={inputStyle} value={holder} onChange={(e) => setHolder(e.target.value)} placeholder="Name on the card" />
      </Field>
      <Field label="Last 4 digits *">
        <input
          style={{ ...inputStyle, width: 130, textAlign: 'center', letterSpacing: '.3em' }}
          value={last4}
          inputMode="numeric"
          maxLength={4}
          onChange={(e) => setLast4(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
          placeholder="0000"
        />
      </Field>
      <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: -8, marginBottom: 12, lineHeight: 1.5 }}>
        The full card number is never asked for and never kept. Four digits are
        enough to know the card again.
      </div>
      <Field label="Phone">
        <input style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="optional" />
      </Field>

      <Field label="Taken out (Rs) *">
        <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
      </Field>

      <Field label="Money comes into">
        {!banksLoaded ? (
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>Loading accounts…</div>
        ) : inBank ? (
          <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12.5, fontWeight: 600 }}>
            {inBank.name}
            <div style={{ fontSize: 10.5, color: 'var(--text3)', fontWeight: 400, marginTop: 2 }}>
              The machine belongs to that bank — the money cannot land anywhere else.
            </div>
          </div>
        ) : (
          <>
            <div style={{ padding: '11px 13px', borderRadius: 12, background: 'var(--gold-100)', color: 'var(--gold-600)', fontSize: 12, fontWeight: 600, lineHeight: 1.55, marginBottom: 10 }}>
              Bank of Punjab is not on the Bank screen yet. Kissan card money
              always comes into that account — add it there, or pick where it
              landed this time.
            </div>
            <BankPicker value={inBankId} onChange={setInBankId} label="" hint="" />
          </>
        )}
      </Field>

      {/*
        Bank ki fee likhne ka khana NAHI hai — wo dukaan ka faisla hi nahi.
        Nazar phir bhi aati hai, neeche hisaab wali lakeer par.
      */}
      <Field label="Our fee %">
        <input
          style={{ ...inputStyle, width: 120, textAlign: 'right' }}
          value={feePercent}
          onChange={(e) => setFeePercent(e.target.value.replace(/[^0-9.]/g, ''))}
        />
      </Field>
      <div style={{ display: 'flex', gap: 7, marginTop: -6, marginBottom: 12, flexWrap: 'wrap' }}>
        {QUICK.map((p) => {
          const on = n(feePercent) === p;
          return (
            <button
              key={p}
              type="button"
              onClick={() => setFeePercent(String(p))}
              style={{
                padding: '6px 12px', borderRadius: 10, cursor: 'pointer', fontFamily: 'inherit',
                fontSize: 12, fontWeight: on ? 700 : 500,
                border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                background: on ? 'var(--green-100)' : 'var(--surface2)',
                color: on ? 'var(--green-700)' : 'var(--text2)',
              }}
            >
              {p}%
            </button>
          );
        })}
      </div>

      {/* Poora hisaab ek jagah — kissan ke saamne yehi parha jata hai */}
      {amt > 0 && (
        <div style={{ padding: '12px 14px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12, lineHeight: 1.8, marginBottom: 14 }}>
          <Row l="Taken out" v={money(amt)} />
          <Row l={`Bank keeps (${BANK_FEE}%)`} v={`− ${money(bankFee)}`} />
          <Row l="Into our account" v={money(received)} />
          <Row l={`Our fee (${n(feePercent)}%)`} v={`− ${money(fee)}`} tone="var(--green-600)" />
          <div style={{ borderTop: '1px solid var(--line2)', marginTop: 6, paddingTop: 6 }}>
            <Row l="Farmer gets" v={money(payable)} bold />
          </div>
        </div>
      )}

      <Field label="Paying now">
        <MoneyInput value={payNow} onChange={setPayNow} placeholder={String(Math.round(payable))} />
      </Field>
      <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: -8, marginBottom: 12, lineHeight: 1.5 }}>
        Leave it as it is to pay the whole amount. Pay less and the rest stays
        on our head — it shows under &ldquo;Still owed&rdquo; until it is paid.
        {left > 0.009 && <b style={{ color: 'var(--gold-600)' }}> {money(left)} will stay pending.</b>}
      </div>

      {now > 0 && (
        <>
          <Field
            label="How is the farmer being paid? *"
            hint={kind ? '' : 'Choose one — nothing is picked for you'}
          >
            <div
              style={{
                display: 'flex', gap: 7, flexWrap: 'wrap',
                padding: kind ? 0 : 5, margin: kind ? 0 : -5, borderRadius: 12,
                border: '1px solid ' + (kind ? 'transparent' : 'var(--gold-500)'),
                background: kind ? 'transparent' : 'var(--gold-100)',
              }}
            >
              {KIND.map(([v, l, ic, hint]) => {
                const on = kind === v;
                return (
                  <button
                    key={v}
                    type="button"
                    title={hint}
                    onClick={() => setKind(v)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '9px 13px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
                      fontSize: 12.5, fontWeight: on ? 700 : 500,
                      border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                      background: on ? 'var(--green-100)' : 'var(--surface2)',
                      color: on ? 'var(--green-700)' : 'var(--text2)',
                    }}
                  >
                    <Icon name={ic} size={14} />{l}
                  </button>
                );
              })}
            </div>
          </Field>
          {kind === 'ONLINE' && (
            <BankPicker value={bankId} onChange={setBankId} label="Paid from" hint="This amount will go out of that account." />
          )}
          {/*
            Pehle ye ke KIS taraf ka khata, phir kaun sa.

            Dono fehristein alag hain: dukaan ke apne customer, aur commission
            shop ke grower. Mila kar ek fehrist bana dena aasan lagta hai,
            magar wahan do alag naam ek jaise ho sakte hain aur paisa us khate
            par charh jata jis ka zikr hi nahi tha.
          */}
          {kind === 'ACCOUNT' && (
            <>
              <Field label="Whose account">
                <div style={{ display: 'grid', gap: 7, gridTemplateColumns: '1fr 1fr' }}>
                  {([
                    ['shop', 'Shop customer'],
                    ['commission', 'Commission shop'],
                  ] as const).map(([v, l]) => {
                    const on = side === v;
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setSide(v)}
                        style={{
                          padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                          fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                          border: '1px solid ' + (on ? 'var(--green-600)' : 'var(--line2)'),
                          background: on ? 'var(--green-100)' : 'var(--surface2)',
                          color: on ? 'var(--green-700)' : 'var(--text2)',
                        }}
                      >
                        {l}
                      </button>
                    );
                  })}
                </div>
              </Field>
              <Field label={side === 'shop' ? 'Which shop customer' : 'Which grower'}>
                <select style={inputStyle} value={custId} onChange={(e) => setCustId(e.target.value)}>
                  <option value="">{side === 'shop' ? 'Choose a shop customer…' : 'Choose a grower…'}</option>
                  {(side === 'shop' ? custs : growers).map((c: any) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </Field>
            </>
          )}
          {kind === 'GOODS' && (
            <Field label="Bill number">
              <input style={inputStyle} value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="optional — the bill they took goods on" />
            </Field>
          )}
        </>
      )}

      <Field label="Note">
        <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </Field>

      <button
        onClick={save}
        disabled={busy}
        style={{
          width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          gap: 6, padding: '12px', borderRadius: 12, border: 'none',
          cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
          background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
          color: '#fff', fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
        }}
      >
        <Icon name="check" size={16} />{busy ? 'Saving…' : 'Save Withdrawal'}
      </button>
    </Drawer>
  );
}

function Row({ l, v, bold, tone: t }: { l: string; v: string; bold?: boolean; tone?: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
      <span style={{ color: 'var(--text3)' }}>{l}</span>
      <span className="agp-num" style={{ fontWeight: bold ? 700 : 600, color: t ?? 'var(--text)' }}>{v}</span>
    </div>
  );
}

/* ------------------------- adaigi wapas lena ------------------------- */

/**
 * Ghalti se likhi hui adaigi wapas lena — wajah ke saath.
 *
 * Card se paisa nikalna aur kissan ko adaigi karna do alag baatein hain.
 * Pehli ho chuki hoti hai; doosri kabhi ghalti se likh di jati hai. Aisi
 * soorat mein poori entry mitana ghalat hoga — card se paisa waqai nikla
 * tha aur bank mein waqai aaya tha. Sirf adaigi wapas jati hai, aur raqam
 * dobara hamare zimme aa jati hai.
 *
 * WAJAH LIKHNA LAZMI HAI. Hindsa baad mein bhi nikala ja sakta hai, magar
 * "kyun" sirf usi waqt maloom hota hai jab kaam kiya ja raha ho. Mahine baad
 * khate par ulti lakeer dekh kar koi andaza nahi laga sakta ke wo adaigi
 * likhi hi ghalti se gayi thi.
 */
function ReversePayout({
  p, onClose, onDone,
}: {
  p: any | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setReason(''); setErr(''); }, [p]);

  if (!p) return null;

  const go = async () => {
    if (reason.trim().length < 3) { setErr('Write why this is being reversed.'); return; }
    setBusy(true); setErr('');
    try {
      await api.post(`/kissan/payouts/${p.id}/reverse`, { reason: reason.trim() });
      onDone();
    } catch (e: any) {
      setErr(e?.message || 'Could not reverse this payment.');
    } finally {
      setBusy(false);
    }
  };

  /* Paisa kahan wapas jayega — banda dabane se pehle ye parh le */
  const backTo =
    p.kind === 'CASH' ? 'the cash in hand'
      : p.kind === 'ONLINE' ? (p.bankName || 'the bank account')
        : p.kind === 'GOODS' ? 'the cash in hand (this was paid as goods)'
          : `${p.customerName || 'the customer'}’s account`;

  return (
    <Drawer
      open={!!p}
      onClose={onClose}
      title="Reverse this payment"
      sub={`${p.card.holder} · ****${p.card.last4}`}
    >
      {err && <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 11, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12 }}>{err}</div>}

      <div style={{ marginBottom: 14, padding: '11px 13px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12, lineHeight: 1.7 }}>
        <Row l="Paid" v={`${money(p.amount)} · ${kindLabel(p.kind)}`} bold />
        <Row l="On" v={dtfmt(p.date)} />
        {p.byName && <Row l="By" v={p.byName} />}
        <Row l="Goes back to" v={backTo} tone="var(--green-700)" />
        <Row l="Will be owed again" v={money(p.amount)} bold tone="var(--danger)" />
      </div>

      <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 11, background: 'var(--gold-100)', color: 'var(--gold-700)', fontSize: 11.5, lineHeight: 1.65 }}>
        The card withdrawal itself stays — the money did come out of the card
        and reach the bank. Only this payment is undone, and the amount goes
        back into <b>what we owe</b>.
      </div>

      <Field label="Why is this being reversed? *">
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Paid by mistake — the farmer has not been given the cash yet"
          style={inputStyle}
          maxLength={200}
        />
      </Field>

      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: -6, marginBottom: 14, lineHeight: 1.6 }}>
        This stays on the record. The original payment is not erased — the
        reversal is written next to it, and the full entry is kept in the
        Recycle Bin so it can be brought back.
      </div>

      <button
        onClick={go}
        disabled={busy}
        style={{
          width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          gap: 7, padding: '13px 0', borderRadius: 13, border: 'none',
          background: 'var(--danger)', color: '#fff',
          fontWeight: 700, fontSize: 13.5, cursor: busy ? 'default' : 'pointer',
          opacity: busy ? 0.6 : 1, fontFamily: 'inherit',
        }}
      >
        <Icon name="aleft" size={16} />{busy ? 'Reversing…' : 'Reverse Payment'}
      </button>
    </Drawer>
  );
}

/* --------------------------- baqaya haq ada karna --------------------------- */

function PayPending({
  row, onClose, onSaved,
}: {
  row: any | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [amount, setAmount] = useState('');
  /*
   * Shuru mein kuch bhi chuna hua nahi.
   *
   * Pehle CASH pehle se chuna hua aata tha. Aam soorat wohi hai, magar
   * counter par haath tezi se chalta hai: banda raqam likh kar seedha
   * Save daba deta hai. Jis dafa adaigi online honi thi, paisa daraz se
   * nikal jata aur us waqt kisi ko pata na chalta.
   *
   * Ek zyada click lagta hai, aur wohi maqsad hai: shakl chunna ek
   * FAISLA hai, us ka jawab pehle se bhara hua nahi hona chahiye.
   */
  const [kind, setKind] = useState('');
  const [bankId, setBankId] = useState('');
  const [custId, setCustId] = useState('');
  const [custs, setCusts] = useState<any[]>([]);
  /*
   * Kis taraf ka khata — dukaan ka apna, ya commission shop ka.
   *
   * Taraf badalte hi chuna hua naam hata diya jata hai: wo naam doosri
   * fehrist ka hai, aur wahan reh jane se paisa us khate par chala jata
   * jis ka zikr hi nahi tha.
   */
  const [side, setSideRaw] = useState<'shop' | 'commission'>('shop');
  const setSide = (v: 'shop' | 'commission') => { setSideRaw(v); setCustId(''); };
  const [growers, setGrowers] = useState<any[]>([]);
  const [billNo, setBillNo] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!row) return;
    setAmount(String(Math.round(row.pending)));
    setKind(''); setBankId(''); setCustId(''); setBillNo(''); setNote(''); setErr('');
    api.get('/shop-customers').then((r: any) => setCusts(r.customers ?? r ?? [])).catch(() => {});
    api.get('/customers').then((r: any) => setGrowers(r.customers ?? r ?? [])).catch(() => {});
  }, [row]);

  if (!row) return null;

  const amt = n(amount);

  const save = async () => {
    if (amt <= 0) { setErr('Enter how much is being paid.'); return; }
    if (amt > row.pending + 0.009) { setErr(`Only ${money(row.pending)} is still owed on this one.`); return; }
    if (!kind) { setErr('Choose how the farmer is being paid — cash, bank, their account, or goods.'); return; }
    if (kind === 'ONLINE' && !bankId) { setErr('Choose the account it is paid from.'); return; }
    if (kind === 'ACCOUNT' && !custId) { setErr('Choose whose account it goes onto.'); return; }
    setBusy(true); setErr('');
    try {
      await api.post(`/kissan/${row.id}/payouts`, {
        kind,
        amount: amt,
        bankAccountId: kind === 'ONLINE' ? bankId : undefined,
        shopCustomerId: kind === 'ACCOUNT' && side === 'shop' ? custId : undefined,
        customerId: kind === 'ACCOUNT' && side === 'commission' ? custId : undefined,
        billNo: kind === 'GOODS' ? billNo.trim() || undefined : undefined,
        note: note.trim() || undefined,
      });
      onSaved();
    } catch (e: any) {
      setErr(e?.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      title="Pay the farmer"
      sub={`${row.card.holder} · ****${row.card.last4}`}
    >
      {err && <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 11, background: 'var(--danger-100)', color: 'var(--danger)', fontSize: 12 }}>{err}</div>}

      <div style={{ marginBottom: 14, padding: '11px 13px', borderRadius: 12, background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12, lineHeight: 1.7 }}>
        <Row l="Taken out" v={money(row.amount)} />
        <Row l="Farmer's due" v={money(row.payable)} />
        <Row l="Already paid" v={money(row.paid)} />
        <Row l="Still owed" v={money(row.pending)} bold tone="var(--danger)" />
      </div>

      <Field label="Paying now (Rs) *">
        <MoneyInput value={amount} onChange={setAmount} placeholder="0" />
      </Field>

      <Field
        label="How is the farmer being paid? *"
        hint={kind ? '' : 'Choose one — nothing is picked for you'}
      >
        <div
          style={{
            display: 'flex', gap: 7, flexWrap: 'wrap',
            padding: kind ? 0 : 5, margin: kind ? 0 : -5, borderRadius: 12,
            border: '1px solid ' + (kind ? 'transparent' : 'var(--gold-500)'),
            background: kind ? 'transparent' : 'var(--gold-100)',
          }}
        >
          {KIND.map(([v, l, ic, hint]) => {
            const on = kind === v;
            return (
              <button
                key={v}
                type="button"
                title={hint}
                onClick={() => setKind(v)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '9px 13px', borderRadius: 11, cursor: 'pointer', fontFamily: 'inherit',
                  fontSize: 12.5, fontWeight: on ? 700 : 500,
                  border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                  background: on ? 'var(--green-100)' : 'var(--surface2)',
                  color: on ? 'var(--green-700)' : 'var(--text2)',
                }}
              >
                <Icon name={ic} size={14} />{l}
              </button>
            );
          })}
        </div>
      </Field>
      {kind === 'ONLINE' && (
        <BankPicker value={bankId} onChange={setBankId} label="Paid from" hint="This amount will go out of that account." />
      )}
      {kind === 'ACCOUNT' && (
        <>
          <Field label="Whose account">
            <div style={{ display: 'grid', gap: 7, gridTemplateColumns: '1fr 1fr' }}>
              {([
                ['shop', 'Shop customer'],
                ['commission', 'Commission shop'],
              ] as const).map(([v, l]) => {
                const on = side === v;
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setSide(v)}
                    style={{
                      padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                      fontSize: 12.5, fontWeight: on ? 700 : 500, fontFamily: 'inherit',
                      border: '1px solid ' + (on ? 'var(--green-600)' : 'var(--line2)'),
                      background: on ? 'var(--green-100)' : 'var(--surface2)',
                      color: on ? 'var(--green-700)' : 'var(--text2)',
                    }}
                  >
                    {l}
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label={side === 'shop' ? 'Which shop customer' : 'Which grower'}>
            <select style={inputStyle} value={custId} onChange={(e) => setCustId(e.target.value)}>
              <option value="">{side === 'shop' ? 'Choose a shop customer…' : 'Choose a grower…'}</option>
              {(side === 'shop' ? custs : growers).map((c: any) => (
                <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
              ))}
            </select>
          </Field>
        </>
      )}
      {kind === 'GOODS' && (
        <Field label="Bill number">
          <input style={inputStyle} value={billNo} onChange={(e) => setBillNo(e.target.value)} placeholder="optional" />
        </Field>
      )}
      <Field label="Note">
        <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </Field>

      <button
        onClick={save}
        disabled={busy}
        style={{
          width: '100%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          gap: 6, padding: '12px', borderRadius: 12, border: 'none',
          cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.6 : 1,
          background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
          color: '#fff', fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
        }}
      >
        <Icon name="check" size={16} />{busy ? 'Saving…' : 'Record Payment'}
      </button>
    </Drawer>
  );
}
