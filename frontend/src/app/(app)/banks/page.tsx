'use client';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BankMark } from '@/components/bank-mark';
import { api, ApiError, mediaUrl, uploadFile } from '@/lib/api';
import { useApp } from '@/lib/app';
import { Icon } from '@/lib/icons';
import { dfmt, dtfmt, money, num } from '@/lib/format';
import { Spinner, EmptyState, Drawer, Field, inputStyle, Button } from '@/components/ui';
import { ShopBanner } from '@/components/shop-banner';
import { BarsCard } from '@/components/stat-charts';
import { PrintButton } from '@/components/print-button';
import { liveGet } from '@/lib/live';

/**
 * Dukaan ke bank account — website par poora ikhtiyar (CEO aur admin dono).
 *
 * Account banaya ja sakta hai, band kiya ja sakta hai, aur ek se doosre mein
 * paisa bheja ja sakta hai. Badla ya mitaya NAHI ja sakta: naam, number aur
 * opening balance us paisay ki bunyaad hain jo is account mein aa-ja chuka
 * hai — unhen baad mein chherna purane record ko chup chaap ghalat kar deta
 * hai. Ghalat ho to naya bana kar purane ko band kar dein.
 */

const n = (v: string) => {
  const x = parseFloat(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(x) ? x : 0;
};

/**
 * Wahi kaam, magar minus ke saath.
 *
 * `n` jaan boojh kar minus kha jata hai — transfer ki raqam manfi nahi ho
 * sakti, aur wahan minus qubool kar lena ghalat entry ka raasta khol deta
 * hai. Magar opening balance manfi ho sakta hai: overdraft wala account, ya
 * wo account jo software mein us waqt daala jaye jab wo pehle se manfi mein
 * ho. Us ka opening sifar likhne se hisaab shuru se hi ghalat chalta hai.
 */
const nSigned = (v: string) => {
  const neg = v.trim().startsWith('-');
  const x = parseFloat(v.replace(/[^0-9.]/g, ''));
  return Number.isFinite(x) ? (neg ? -x : x) : 0;
};

const KIND: Record<string, string> = {
  sale: 'Bill',
  saleReturn: 'Return refund',
  expense: 'Expense',
  shopCustomerPayment: 'Customer payment',
  stockEntry: 'Stock in',
  supplierPayment: 'Supplier payment',
  transfer: 'Transfer',
};

export default function BanksPage() {
  const { notify } = useApp();
  const [d, setD] = useState<any>(null);
  const [feed, setFeed] = useState<any>(null);
  const [err, setErr] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [xfer, setXfer] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [histBusy, setHistBusy] = useState(false);
  // Feed ki jo lakeer khol kar dekhi ja rahi hai
  const [entry, setEntry] = useState<any>(null);

  const load = useCallback(() => {
    liveGet('banks-all', '/banks?all=1', setD).catch(() => setErr('Could not load bank accounts.'));
    liveGet('bank-activity', '/banks/activity?limit=100', setFeed).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  if (err) return <div className="err">{err}</div>;
  if (!d) return <Spinner label="Loading accounts…" />;

  const open = (d.accounts ?? []).filter((a: any) => a.active);
  const closed = (d.accounts ?? []).filter((a: any) => !a.active);

  const close = async (a: any) => {
    if (!confirm(`${a.name}\n\nClose this account? It will stop showing up on new bills, expenses and transfers. Everything already recorded stays exactly as it is.`)) return;
    try {
      await api.del(`/banks/${a.id}`);
      notify('Account closed', a.name, 'gold');
      load();
    } catch (e) {
      notify('Could not close', e instanceof ApiError ? e.message : '', 'red');
    }
  };

  /**
   * Is account ki apni poori history. Neeche wali feed sab accounts ki milli
   * hui hai — jab sawal "is account mein kya hua" ho to wo kaam nahi aati.
   */
  const openHistory = async (id: string) => {
    setHistBusy(true);
    try {
      setHistory(await api.get(`/banks/${id}?limit=300`));
    } catch (e) {
      notify('Could not load history', e instanceof ApiError ? e.message : '', 'red');
    } finally {
      setHistBusy(false);
    }
  };

  const Card = ({ a }: { a: any }) => (
    <div
      style={{
        borderRadius: 16, border: '1px solid var(--line)', background: 'var(--surface)',
        boxShadow: 'var(--shadow-sm)', overflow: 'hidden', opacity: a.active ? 1 : 0.62,
        display: 'flex', flexDirection: 'column', minWidth: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '15px 16px 0' }}>
        <BankMark name={a.name} logoUrl={a.logoUrl} media={mediaUrl} size={46} radius={13} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 14.5, fontWeight: 700 }}>{a.name}</span>
            {!a.active && (
              <span style={{ fontSize: 9.5, fontWeight: 700, color: 'var(--text3)', background: 'var(--surface2)', border: '1px solid var(--line2)', borderRadius: 20, padding: '1px 7px' }}>
                Closed
              </span>
            )}
          </div>
          {a.title && <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 2 }}>{a.title}</div>}
        </div>
      </div>

      <div style={{ padding: '13px 16px 14px' }}>
        <div style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '.14em', fontWeight: 700 }}>BALANCE</div>
        <div
          className="agp-num"
          style={{
            fontSize: 27, fontWeight: 700, lineHeight: 1.15, marginTop: 2,
            color: a.balance >= 0 ? 'var(--green-700)' : 'var(--danger)',
          }}
        >
          {money(a.balance)}
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 7, fontSize: 11 }}>
          <span style={{ color: 'var(--text3)' }}>In <b className="agp-num" style={{ color: 'var(--green-600)' }}>{money(a.received)}</b></span>
          <span style={{ color: 'var(--text3)' }}>Out <b className="agp-num" style={{ color: 'var(--danger)' }}>{money(a.sent)}</b></span>
        </div>
      </div>

      <div
        className="agp-num"
        style={{
          padding: '9px 16px', borderTop: '1px solid var(--line2)', background: 'var(--surface2)',
          fontSize: 11, color: 'var(--text3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      >
        {[a.accountNo, a.iban].filter(Boolean).join('  ·  ') || 'No account number saved'}
      </div>

      {/* Band account par bhi History rehti hai — purana hisaab dekhna wahin
          se sab se zyada zaroori hota hai */}
      <div style={{ display: 'flex', gap: 7, padding: '10px 12px', borderTop: '1px solid var(--line2)', marginTop: 'auto' }}>
        <button
          onClick={() => openHistory(a.id)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 11.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}
        >
          <Icon name="list" size={13} />History
        </button>
        {a.active && (
          <button
            onClick={() => setXfer(a)}
            style={{ padding: '6px 12px', borderRadius: 9, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 11.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}
          >
            Transfer
          </button>
        )}
        <div style={{ flex: 1 }} />
        {a.active && (
          <button
            onClick={() => close(a)}
            style={{ padding: '6px 12px', borderRadius: 9, border: '1px solid var(--danger-100)', background: 'var(--surface)', color: 'var(--danger)', fontSize: 11.5, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}
          >
            Close
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, width: '100%' }}>
      <ShopBanner
        icon="bank"
        title="Bank"
        sub="Where the online money actually sits"
        stats={[
          { l: 'Accounts', v: num(d.summary?.count ?? 0) },
          { l: 'Total balance', v: money(d.summary?.balance ?? 0), c: '#7fe6ad' },
        ]}
        right={
          <button
            onClick={() => setAddOpen(true)}
            style={{
              padding: '11px 18px', borderRadius: 13, border: 'none', cursor: 'pointer',
              background: '#fff', color: 'var(--green-700)', fontSize: 13, fontWeight: 700,
              fontFamily: 'inherit', display: 'inline-flex', alignItems: 'center', gap: 7,
            }}
          >
            <Icon name="plus" size={15} />Add Account
          </button>
        }
      />

      {(d.accounts ?? []).length === 0 ? (
        <EmptyState
          icon="bank"
          title="No bank accounts yet"
          body="Add your accounts here. Then every online payment — taken or paid — can be tied to the account it really went through."
        />
      ) : (
        <>
          <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))' }}>
            {open.map((a: any) => <Card key={a.id} a={a} />)}
          </div>
          {closed.length > 0 && (
            <>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.14em', color: 'var(--text3)', marginTop: 8 }}>
                CLOSED ACCOUNTS
              </div>
              <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))' }}>
                {closed.map((a: any) => <Card key={a.id} a={a} />)}
              </div>
            </>
          )}
        </>
      )}

      {/*
        Card har account ka apna hindsa dete hain, magar ye nahi ke paisa kis
        account mein jama hai. Ek jagah bahut zyada para ho to ye wahin nazar
        aa jata hai.
      */}
      {open.length > 1 && (
        <BarsCard
          title="Where the money is sitting"
          sub={`Balance across ${open.length} open accounts`}
          rows={open.map((a: any) => ({ label: a.name, value: a.balance }))}
          empty="Balances show up here once money moves through the accounts."
        />
      )}

      {/* ---- recent transactions ---- */}
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.14em', color: 'var(--text3)', marginTop: 8 }}>
        RECENT TRANSACTIONS
      </div>
      <div style={{ borderRadius: 18, border: '1px solid var(--line)', background: 'var(--surface)', overflow: 'hidden' }}>
        {!feed || (feed.entries ?? []).length === 0 ? (
          <div style={{ padding: 22, textAlign: 'center', fontSize: 12.5, color: 'var(--text3)' }}>
            Nothing yet. Online bills, expenses, refunds and transfers all show up here.
          </div>
        ) : (
          <div style={{ maxHeight: 400, overflowY: 'auto' }} className="agp-scroll">
            {feed.entries.map((e: any) => {
              const inn = e.direction === 'IN';
              return (
                // Lakeer khulti hai — bill ka naam yahan kata hua hota hai
                // ("Sona Urea + 4 more"), aur baqi maal khol kar hi nazar aata
                // hai. Counter wale software par bhi yehi tarteeb hai.
                <button
                  key={e.id}
                  type="button"
                  onClick={() => setEntry(e)}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 12, width: '100%',
                    padding: '11px 16px', borderBottom: '1px solid var(--line2)',
                    border: 'none', borderBottomStyle: 'solid', background: 'transparent',
                    cursor: 'pointer', textAlign: 'left', fontFamily: 'inherit', color: 'inherit',
                  }}
                >
                  <span
                    style={{
                      width: 32, height: 32, flex: 'none', borderRadius: 10,
                      display: 'grid', placeItems: 'center',
                      color: inn ? 'var(--green-600)' : 'var(--danger)',
                      background: inn ? 'var(--green-100)' : 'var(--danger-100)',
                    }}
                  >
                    <Icon name={inn ? 'down' : 'up'} size={14} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {e.note || KIND[e.srcType] || 'Manual entry'}
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 1 }}>
                      {KIND[e.srcType] || 'Manual entry'} · {e.account?.name}
                      {e.otherAccount ? ` ${inn ? '←' : '→'} ${e.otherAccount.name}` : ''}
                      {' · '}{dtfmt(e.date)}
                    </div>
                  </div>
                  <span
                    className="agp-num"
                    style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap', color: inn ? 'var(--green-600)' : 'var(--danger)' }}
                  >
                    {inn ? '+' : '−'} {money(e.amount)}
                  </span>
                  {/* Chhota nishan — warna banda samajhta hi nahi ke ye lakeer
                      khul sakti hai */}
                  <span style={{ color: 'var(--text3)', flex: 'none', display: 'grid', placeItems: 'center' }}>
                    <Icon name="right" size={14} />
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <AddBank open={addOpen} onClose={() => setAddOpen(false)} onSaved={load} />
      <TransferDrawer from={xfer} accounts={open} onClose={() => setXfer(null)} onSaved={load} />
      <HistoryDrawer data={history} busy={histBusy} onClose={() => setHistory(null)} />
      <EntryDrawer entry={entry} onClose={() => setEntry(null)} />
    </div>
  );
}

/* ------------------------- ek harkat ki tafseel ------------------------- */

/**
 * Feed ki ek lakeer, khol kar.
 *
 * Bank ki entry par sirf raqam aur ek chhoti likhaayi hoti hai — bill ka maal
 * us par hota hi nahi. Is liye feed par "Sona Urea + 4 more" likha aata tha
 * aur wo "+ 4 more" ek aisa sawal reh jata tha jis ka jawab kahin nahi tha.
 *
 * Bill ki poori tafseel alag se mangwani parti hai. Ye sirf bill wali entry
 * par hota hai; kharche aur transfer ka apna koi maal nahi hota.
 */
function EntryDrawer({ entry, onClose }: { entry: any | null; onClose: () => void }) {

  if (!entry) return null;
  const inn = entry.direction === 'IN';
  const label = KIND[entry.srcType] || 'Manual entry';

  const Row = ({ l, v }: { l: string; v: React.ReactNode }) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line2)', fontSize: 12.5 }}>
      <span style={{ color: 'var(--text3)' }}>{l}</span>
      <span style={{ fontWeight: 600, textAlign: 'right', minWidth: 0 }}>{v}</span>
    </div>
  );

  return (
    <Drawer open={!!entry} onClose={onClose} title={label} sub={entry.account?.name}>
      <div
        style={{
          padding: '14px 16px', borderRadius: 14, marginBottom: 16,
          background: inn ? 'var(--green-100)' : 'var(--danger-100)',
        }}
      >
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.12em', color: 'var(--text3)' }}>
          {inn ? 'MONEY IN' : 'MONEY OUT'}
        </div>
        <div
          className="agp-num agp-fz"
          style={{
            fontSize: 26, fontWeight: 700, lineHeight: 1.15, marginTop: 2,
            color: inn ? 'var(--green-700)' : 'var(--danger)',
          }}
        >
          {inn ? '+' : '−'} {money(entry.amount)}
        </div>
      </div>

      <Row l="What" v={entry.note || label} />
      <Row l="Type" v={label} />
      <Row l="Account" v={entry.account?.name || '—'} />
      {entry.otherAccount && <Row l={inn ? 'Received from' : 'Sent to'} v={entry.otherAccount.name} />}
      <Row l="When" v={dtfmt(entry.date)} />
      <Row l="By" v={entry.byName || '—'} />
      {entry.source && <Row l="Entered on" v={entry.source} />}
    </Drawer>
  );
}

/* ----------------------------- add account ----------------------------- */

/**
 * Ek hi form — naya account bhi, aur purane ki durustagi bhi.
 *
 * Do alag form rakhne se dono ke aapas mein farq par jane ka rasta khul jata
 * hai: kal ko koi ek khana jorta aur doosri jagah reh jata.
 */
function AddBank({ open, onClose, onSaved, edit }: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Diya ho to durustagi, warna naya account */
  edit?: any | null;
}) {
  const { notify } = useApp();
  const [name, setName] = useState('');
  const [title, setTitle] = useState('');
  const [accountNo, setAccountNo] = useState('');
  const [iban, setIban] = useState('');
  const [opening, setOpening] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(edit?.name ?? '');
    setTitle(edit?.title ?? '');
    setAccountNo(edit?.accountNo ?? '');
    setIban(edit?.iban ?? '');
    setLogoUrl(edit?.logoUrl ?? '');
    /*
     * Opening balance edit mein KHALI aata hai, sifar nahi.
     *
     * Bhar kar dikhane se banda usay chhoo deta hai, aur ye hindsa poore
     * khate ka har balance pehle din se hila deta hai. Khali rehne par wo
     * waisa ka waisa rehta hai jaisa tha.
     */
    setOpening('');
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit]);

  /**
   * Logo chunna. Phone par yehi input gallery aur camera dono deta hai — is
   * liye alag se kuch nahi chahiye. File pehle upload hoti hai aur uska path
   * `logoUrl` mein rakh liya jata hai; account save hone par wohi jata hai.
   */
  const pickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // input ko foran khali karte hain, warna wohi file dobara chunni na jaye
    e.target.value = '';
    if (!file) return;
    setUploading(true); setErr('');
    try {
      const r = await uploadFile('/products/image', file);
      setLogoUrl(r.url);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : 'Could not upload the logo.');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    if (!name.trim()) { setErr('Enter the bank name.'); return; }
    setBusy(true); setErr('');
    const body = {
      name: name.trim(),
      title: title.trim(),
      accountNo: accountNo.trim(),
      iban: iban.trim().toUpperCase(),
      logoUrl,
      /*
       * Khali chhora ho to ye khana bheja hi nahi jata.
       *
       * Bhejne par wo sifar ban jata aur account ka pehla din sifar par chala
       * jata — yani har balance utna hi neeche khisak jata, khamoshi se.
       */
      ...(edit && !opening.trim() ? {} : { openingBalance: nSigned(opening) }),
    };
    try {
      if (edit) {
        await api.patch(`/banks/${edit.id}`, body);
        notify('Account updated', name.trim(), 'green');
      } else {
        await api.post('/banks', body);
        notify('Account added', name.trim(), 'green');
      }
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
      title={edit ? 'Edit Bank Account' : 'Add Bank Account'}
      sub={
        edit
          ? 'Fix the name, title, number or logo — it changes everywhere'
          : 'Name, logo, account number and IBAN'
      }
      footer={
        <Button full onClick={save} disabled={busy} icon="check">
          {busy ? 'Saving…' : edit ? 'Save Changes' : 'Add Account'}
        </Button>
      }
    >
      {err && (
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', borderRadius: 10, padding: '8px 11px', marginBottom: 12 }}>
          {err}
        </div>
      )}
      <div style={{ display: 'flex', gap: 13, alignItems: 'center', marginBottom: 16 }}>
        <BankMark name={name} logoUrl={logoUrl} media={mediaUrl} size={68} radius={14} />
        <div>
          {/* File input button ke UPAR para hai, chhupa hua nahi. Phone par
              chhupe input par JS se click karna bharosemand nahi — kuch
              browser use nazarandaz kar dete hain aur kuch mein WebView phans
              jata hai. Yahan ungli seedhi input par parti hai, is liye picker
              hamesha khulta hai. */}
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <span
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7,
                padding: '9px 14px', borderRadius: 11,
                border: '1px solid var(--line)', background: 'var(--surface2)',
                fontSize: 12.5, fontWeight: 700, color: 'var(--text)',
                opacity: uploading ? 0.6 : 1,
              }}
            >
              <Icon name="package" size={14} />
              {uploading ? 'Uploading…' : logoUrl ? 'Change logo' : 'Bank logo'}
            </span>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={pickLogo}
              disabled={uploading}
              aria-label="Bank logo"
              style={{
                position: 'absolute', inset: 0, width: '100%', height: '100%',
                opacity: 0, cursor: 'pointer', fontSize: 0,
              }}
            />
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 6 }}>
            JPG, PNG or WEBP · up to 4 MB
          </div>
        </div>
      </div>

      <Field label="Bank name *">
        <input style={inputStyle} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Meezan Bank" />
      </Field>
      <Field label="Account title">
        <input style={inputStyle} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Whose name the account is in" />
      </Field>
      <Field label="Account number">
        <input style={inputStyle} value={accountNo} onChange={(e) => setAccountNo(e.target.value)} placeholder="optional" />
      </Field>
      <Field label="IBAN">
        <input style={inputStyle} value={iban} onChange={(e) => setIban(e.target.value)} placeholder="optional" />
      </Field>
      <Field label="Opening balance (Rs)">
        <input style={inputStyle} inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value.replace(/[^0-9.-]/g, '').replace(/(?!^)-/g, ''))} placeholder="0" />
      </Field>
      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: -8, marginBottom: 12, lineHeight: 1.5 }}>What is already in the account today. This cannot be changed later.</div>
    </Drawer>
  );
}

/* ------------------------------ transfer ------------------------------ */

function TransferDrawer({
  from, accounts, onClose, onSaved,
}: {
  from: any | null; accounts: any[]; onClose: () => void; onSaved: () => void;
}) {
  const { notify } = useApp();
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!from) return;
    setToId(''); setAmount(''); setNote(''); setErr('');
  }, [from]);

  if (!from) return null;
  const others = accounts.filter((a) => a.id !== from.id);
  const amt = n(amount);
  const to = others.find((a) => a.id === toId);

  const save = async () => {
    if (!toId) { setErr('Choose the account to send to.'); return; }
    if (amt <= 0) { setErr('Enter an amount.'); return; }
    setBusy(true); setErr('');
    try {
      await api.post(`/banks/${from.id}/transfer`, {
        toAccountId: toId, amount: amt, note: note.trim() || undefined,
      });
      notify('Transfer done', `${money(amt)} · ${from.name} → ${to?.name ?? ''}`, 'green');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Transfer failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open={!!from}
      onClose={onClose}
      title="Transfer"
      sub={`From ${from.name} · ${money(from.balance)} available`}
      footer={
        <Button full onClick={save} disabled={busy || !toId || amt <= 0} icon="check">
          {busy ? 'Sending…' : 'Send'}
        </Button>
      }
    >
      {err && (
        <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--danger)', background: 'var(--danger-100)', borderRadius: 10, padding: '8px 11px', marginBottom: 12 }}>
          {err}
        </div>
      )}
      {others.length === 0 ? (
        <div style={{ padding: '11px 13px', borderRadius: 11, background: 'var(--gold-100)', fontSize: 12, color: 'var(--gold-600)', fontWeight: 600 }}>
          There is no other open account to send to. Add one first.
        </div>
      ) : (
        <>
          <Field label="Send to *">
            <div style={{ display: 'grid', gap: 7 }}>
              {others.map((a) => {
                const on = a.id === toId;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setToId(a.id)}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, width: '100%',
                      padding: '10px 12px', borderRadius: 12, cursor: 'pointer',
                      textAlign: 'left', fontFamily: 'inherit',
                      border: `1px solid ${on ? 'var(--green-500)' : 'var(--line)'}`,
                      background: on ? 'var(--green-100)' : 'var(--surface2)',
                    }}
                  >
                    <Icon name="bank" size={16} />
                    <span style={{ flex: 1, fontSize: 13, fontWeight: on ? 700 : 600 }}>{a.name}</span>
                    <span className="agp-num" style={{ fontSize: 12.5, fontWeight: 700 }}>{money(a.balance)}</span>
                  </button>
                );
              })}
            </div>
          </Field>
          <Field label="Amount (Rs) *">
            <input style={inputStyle} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0" />
          </Field>
          {to && amt > 0 && (
            <div
              style={{
                display: 'flex', justifyContent: 'space-between', gap: 10,
                padding: '11px 13px', borderRadius: 11, marginBottom: 13,
                background: 'var(--surface2)', border: '1px solid var(--line2)', fontSize: 12,
              }}
            >
              <span style={{ color: 'var(--text2)' }}>{from.name} <b className="agp-num">{money(from.balance - amt)}</b></span>
              <span style={{ color: 'var(--text3)' }}>→</span>
              <span style={{ color: 'var(--text2)' }}>{to.name} <b className="agp-num">{money(to.balance + amt)}</b></span>
            </div>
          )}
          <Field label="Note">
            <input style={inputStyle} value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
          </Field>
        </>
      )}
    </Drawer>
  );
}

/* ------------------------------ history ------------------------------- */

/**
 * Ek account ki apni poori aamad-o-raft.
 *
 * Upar account ka haal — kitna aaya, kitna gaya, kitna baqi — aur neeche har
 * entry apne waqt, qism aur likhne wale ke sath. List apne andar khiskti hai
 * taake account ka khulasa hamesha nazar rahe.
 */
function HistoryDrawer({
  data, busy, onClose,
}: {
  data: any | null; busy: boolean; onClose: () => void;
}) {
  if (!data) return null;
  const rows: any[] = data.entries ?? [];

  return (
    <Drawer
      open={!!data}
      onClose={onClose}
      title={data.name}
      sub={[data.title, data.accountNo].filter(Boolean).join(' · ') || 'Transaction history'}
      footer={<PrintButton kind="bank" id={data.id} label="Bank statement (PDF)" />}
    >
      <div
        style={{
          display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1,
          borderRadius: 14, overflow: 'hidden', border: '1px solid var(--line)',
          background: 'var(--line2)', marginBottom: 16,
        }}
      >
        {([
          ['In', data.received, 'var(--green-600)'],
          ['Out', data.sent, 'var(--danger)'],
          ['Balance', data.balance, data.balance >= 0 ? 'var(--green-700)' : 'var(--danger)'],
        ] as const).map(([l, v, c]) => (
          <div key={l} style={{ background: 'var(--surface)', padding: '11px 12px' }}>
            <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: '.12em', color: 'var(--text3)' }}>
              {l.toUpperCase()}
            </div>
            <div className="agp-num" style={{ fontSize: 15, fontWeight: 700, color: c, marginTop: 3 }}>
              {money(v ?? 0)}
            </div>
          </div>
        ))}
      </div>

      {data.openingBalance > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 12, lineHeight: 1.5 }}>
          Opening balance <b className="agp-num" style={{ color: 'var(--text2)' }}>{money(data.openingBalance)}</b> —
          what was already in the account when it was added here.
        </div>
      )}

      {busy ? (
        <Spinner label="Loading…" />
      ) : rows.length === 0 ? (
        <div style={{ padding: '26px 16px', textAlign: 'center', fontSize: 12.5, color: 'var(--text3)' }}>
          Nothing has gone through this account yet.
        </div>
      ) : (
        <div
          className="agp-scroll"
          style={{ maxHeight: 460, overflowY: 'auto', borderRadius: 14, border: '1px solid var(--line)' }}
        >
          {rows.map((e) => {
            const inn = e.direction === 'IN';
            return (
              <div
                key={e.id}
                style={{
                  display: 'flex', alignItems: 'center', gap: 11,
                  padding: '11px 13px', borderBottom: '1px solid var(--line2)',
                  background: 'var(--surface)',
                }}
              >
                <span
                  style={{
                    width: 30, height: 30, flex: 'none', borderRadius: 9,
                    display: 'grid', placeItems: 'center',
                    color: inn ? 'var(--green-600)' : 'var(--danger)',
                    background: inn ? 'var(--green-100)' : 'var(--danger-100)',
                  }}
                >
                  <Icon name={inn ? 'down' : 'up'} size={13} />
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {e.note || KIND[e.srcType] || 'Manual entry'}
                  </div>
                  <div style={{ fontSize: 10.5, color: 'var(--text3)', marginTop: 1 }}>
                    {KIND[e.srcType] || 'Manual entry'} · {dtfmt(e.date)}
                    {e.byName ? ` · by ${e.byName}` : ''}
                  </div>
                </div>
                <span
                  className="agp-num"
                  style={{ fontSize: 13.5, fontWeight: 700, whiteSpace: 'nowrap', color: inn ? 'var(--green-600)' : 'var(--danger)' }}
                >
                  {inn ? '+' : '−'} {money(e.amount)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Drawer>
  );
}
