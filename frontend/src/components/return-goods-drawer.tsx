'use client';
import React, { useEffect, useState } from 'react';

/*
 * WAPASI DO TARAH KI HOTI HAI, AUR DONO KA MATLAB ALAG HAI.
 *
 *   Goods returned   khareedar maal wapas kar gaya — dukaan ka rozana kaam
 *   Billing mistake  counter par entry hi ghalat lag gayi thi
 *
 * Hisaab par asar bilkul ek jaisa hai: maal stock mein wapas, khata halka.
 * Is liye baad mein hindse dekh kar inhein alag karna mumkin hi nahi hota,
 * aur sawal hamesha isi par uthta hai — "itna maal wapas kyun aaya?"
 *
 * Wajah khate par bhi likhi jati hai, sirf is screen par nahi — warna wo
 * drawer band hote hi gum ho jati. Wahi do lafz POS par bhi hain, taake
 * khata do jagah do zabanein na bole.
 */
type Reason = 'CUSTOMER' | 'MISTAKE';

const REASONS: [Reason, string, string][] = [
  ['CUSTOMER', 'Goods returned', 'The buyer brought the goods back.'],
  ['MISTAKE', 'Billing mistake', 'The entry was wrong — the goods never went out.'],
];
import { api } from '@/lib/api';
import { Icon } from '@/lib/icons';
import { money } from '@/lib/format';
import { Drawer, Field, inputStyle } from '@/components/ui';

/**
 * Wo qismein jin ki wapasi RUPAY ki shakal mein hoti hai, maal ki nahi.
 *
 * Server par yehi fehrist `MONEY_BACK` hai. Dono jagah ek jaisi rehni chahiye:
 * yahan se sirf ye tay hota hai ke screen maqdar poochhe ya raqam.
 */
const MONEY_BACK = new Set(['cash', 'diesel', 'bill', 'fare', 'cheque']);

/**
 * Wapasi — Credit Khata ki us lakeer par jahan se cheez gayi thi.
 *
 * MITANE KE BAJAYE WAPASI. Entry ho chuki hai: cheez gayi thi aur khata charha
 * tha. Mita dene se wo waqia hi ghayab ho jata hai, aur agli dafa hisaab
 * milate waqt dono taraf ke jorh alag nikalte hain.
 *
 * Do soortein hain aur sawal alag alag hai:
 *
 *  - MAAL (fertilizer, spray) — maqdar poochhi jati hai, rupay nahi. Rupay usi
 *    bhao par khud nikal aate hain jis par maal diya gaya tha; grower se us se
 *    zyada ya kam wapas lena us waqt ka faisla nahi tha. Maal stock mein wapas
 *    chala jata hai.
 *  - PAISA (naqdi, diesel, bill, karaya, cheque) — yahan maqdar ka matlab hi
 *    nahi, sirf raqam hai. Naqdi thi to golak mein wapas, account se gayi thi
 *    to usi account mein.
 *
 * Dono soorton mein thori wapasi chalti hai: do bori wapas aur teen us ke
 * paas, ya aadhe paise wapas — ye aam baat hai. Poori wapasi par majboor karna
 * usay register par likhne par majboor karna hai.
 */
export function ReturnGoodsDrawer({
  row,
  onClose,
  onSaved,
}: {
  row: any | null;
  onClose: () => void;
  onSaved: (d: any) => void;
}) {
  const [val, setVal] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<Reason>('CUSTOMER');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const isMoney = !!row && MONEY_BACK.has(row.itemK);
  const left = row
    ? Number((isMoney ? row.leftAmount : row.leftQty) ?? 0)
    : 0;

  useEffect(() => {
    if (!row) return;
    // Poori wapasi sab se aam soorat hai — pehle se bhar do
    setVal(String(left));
    setNote('');
    setErr('');
  }, [row, left]);

  if (!row) return null;

  const v = parseFloat(val);
  /*
   * Rupay wohi hisaab jo server par hai.
   *
   * Screen par pehle se dikhana zaroori hai, warna banda maqdar likh kar
   * "kitne rupay utrenge" ka andaza lagata hai — aur andaza wahin ghalat
   * hota hai jahan us ka sab se zyada nuqsan hai.
   */
  const back = isMoney
    ? v > 0
      ? Math.round(v)
      : 0
    : v > 0 && row.qty > 0
      ? Math.abs(v - left) < 0.009
        ? Math.round(row.amount - (row.returnedAmount ?? 0))
        : Math.round((row.amount * v) / row.qty)
      : 0;

  const save = async () => {
    if (!(v > 0)) {
      setErr(isMoney ? 'Enter how much came back.' : 'Enter how much came back.');
      return;
    }
    if (v > left + 0.009) {
      setErr(
        isMoney
          ? `Only ${money(left)} can still come back.`
          : `Only ${left} can still come back.`,
      );
      return;
    }
    setBusy(true);
    setErr('');
    try {
      onSaved(
        await api.post(`/shop/purchases/${row.id}/returns`, {
          ...(isMoney ? { amount: v } : { qty: v }),
          reason,
          note: note.trim() || undefined,
        }),
      );
      onClose();
    } catch (e: any) {
      setErr(e?.message || 'Could not record the return.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={!!row}
      onClose={onClose}
      title={isMoney ? 'Money Returned' : 'Goods Returned'}
      sub={row.detail || row.item}
    >
      {err && (
        <div
          style={{
            marginBottom: 14, padding: '10px 12px', borderRadius: 11,
            background: 'var(--danger-100)', color: 'var(--danger)',
            fontSize: 12, lineHeight: 1.5,
          }}
        >
          {err}
        </div>
      )}

      <div
        style={{
          marginBottom: 14, padding: '11px 13px', borderRadius: 12,
          background: 'var(--surface2)', border: '1px solid var(--line2)',
          fontSize: 12, color: 'var(--text2)', lineHeight: 1.6,
        }}
      >
        <div><b>{row.forName}</b></div>
        <div>
          Taken: {isMoney ? money(row.amount) : `${row.qty} · ${money(row.amount)}`}
        </div>
        {(isMoney ? row.returnedAmount > 0 : row.returnedQty > 0) && (
          <div>
            Already back:{' '}
            {isMoney
              ? money(row.returnedAmount)
              : `${row.returnedQty} · ${money(row.returnedAmount)}`}
          </div>
        )}
        <div>Can still come back: {isMoney ? money(left) : left}</div>
      </div>

      {/* Wajah pehle — "kyun" ka jawab "kitna" se pehle aata hai */}
      <Field label="Why is this coming back *">
        <div style={{ display: 'flex', gap: 8 }}>
          {REASONS.map(([v, label]) => {
            const on = reason === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => setReason(v)}
                style={{
                  flex: 1, padding: '10px 8px', borderRadius: 11, cursor: 'pointer',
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
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6, lineHeight: 1.5 }}>
          {REASONS.find(([v]) => v === reason)?.[2]}
        </div>
      </Field>

      <Field label="How much came back *">
        <input
          style={inputStyle}
          type="number"
          autoFocus
          value={val}
          onChange={(e) => setVal(e.target.value)}
          placeholder="0"
        />
      </Field>
      <Field label="Note">
        <input
          style={inputStyle}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="optional"
        />
      </Field>

      <div
        style={{
          padding: '11px 13px', borderRadius: 12, marginBottom: 14,
          background: 'var(--green-100)', border: '1px solid var(--green-100)',
          fontSize: 12, color: 'var(--green-700)', lineHeight: 1.6,
        }}
      >
        {isMoney ? (
          <>
            <b>{money(back)}</b> comes off {row.forName}&apos;s account and goes
            back to {row.method === 'ONLINE' ? 'the account it was paid from' : 'cash in hand'}.
          </>
        ) : (
          <>
            Goods go back into the shop stock, and <b>{money(back)}</b> comes off{' '}
            {row.forName}&apos;s account.
          </>
        )}
      </div>

      <button
        onClick={save}
        disabled={busy}
        style={{
          width: '100%', display: 'inline-flex', alignItems: 'center',
          justifyContent: 'center', gap: 6, padding: '12px', borderRadius: 12,
          border: 'none', cursor: busy ? 'default' : 'pointer',
          background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
          color: '#fff', fontWeight: 700, fontSize: 13, fontFamily: 'inherit',
          opacity: busy ? 0.6 : 1,
        }}
      >
        <Icon name="aleft" size={16} />
        {busy ? 'Saving…' : 'Record Return'}
      </button>
    </Drawer>
  );
}
