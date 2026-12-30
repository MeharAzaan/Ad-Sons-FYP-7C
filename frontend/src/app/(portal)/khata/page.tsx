'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { portalApi, usePortal } from '@/lib/portal';
import { Icon } from '@/lib/icons';
import { dfmt, initialsFor, kshort, money, num, timeAgo } from '@/lib/format';
import { PasswordInput } from '@/components/site/site-ui';
import { Donut } from '@/components/charts';
import { PortalNav } from '@/components/portal-nav';
import { SiteFooter } from '@/components/site/SiteFooter';

/* ---------------- server se aane wali shakl ---------------- */

interface Txn {
  id: string;
  kind: string;
  amount: number;
  date: string;
  desc: string;
  receipt: string;
  collectorName: string;
  collectorRelation: string;
  seasonName: string | null;
  billNo?: string;
  shopItems?: { productName: string; unit: string; qty: number; total: number }[];
}
interface CropRow {
  id: string;
  type: string;
  weightMan: number;
  boree: number;
  rate: number;
  total: number;
  date: string;
  receipt: string;
  seasonName: string | null;
}
interface PayRow {
  id: string;
  amount: number;
  method: string;
  date: string;
  receipt: string;
}
interface Khata {
  id: string;
  code: string;
  name: string;
  father: string;
  village: string;
  phone: string;
  season: string | null;
  joined: string;
  lastActivity: string;
  everActive: boolean;
  given: number;
  cropVal: number;
  paid: number;
  /// Har kism par kitna gaya — CASH, FERT, DIESEL, SPRAY, SHOP, BILL, CHEQUE, MARKUP
  taken: Record<string, number>;
  balance: number;
  transactions: Txn[];
  crops: CropRow[];
  payments: PayRow[];
}
interface Notif {
  id: string;
  title: string;
  body: string;
  tone: string;
  icon: string;
  unread: boolean;
  createdAt: string;
  detail: { l: string; v: string }[];
}

/** Har kism ka apna nishan aur rang — wohi jo dukaan ke khate par lagte hain. */
const KIND: Record<string, { label: string; icon: string; color: string }> = {
  CASH: { label: 'Cash', icon: 'coins', color: 'var(--green-600)' },
  FERT: { label: 'Fertiliser', icon: 'sprout', color: 'var(--gold-500)' },
  DIESEL: { label: 'Diesel', icon: 'fuel', color: '#2a6aa6' },
  BILL: { label: 'Bill Payment', icon: 'receipt', color: '#6b7280' },
  SPRAY: { label: 'Spray', icon: 'spray', color: 'var(--gold-500)' },
  CHEQUE: { label: 'Cheque', icon: 'file', color: '#2a6aa6' },
  FARE: { label: 'Rickshaw Fare', icon: 'fuel', color: '#2a6aa6' },
  MARKUP: { label: 'Mark-up', icon: 'chart', color: 'var(--gold-500)' },
  SHOP: { label: 'Shop Purchase', icon: 'receipt', color: 'var(--green-600)' },
};

type Tab = 'ledger' | 'crops' | 'payments' | 'alerts';

/* ---------------- chhote tukre ---------------- */

function Card({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        background: 'var(--surface)',
        border: '1px solid var(--line)',
        borderRadius: 18,
        boxShadow: 'var(--shadow-sm)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <div style={{ padding: '46px 20px', textAlign: 'center' }}>
      <span
        style={{
          width: 46,
          height: 46,
          borderRadius: 14,
          display: 'inline-grid',
          placeItems: 'center',
          color: 'var(--text3)',
          background: 'var(--surface2)',
          border: '1px solid var(--line2)',
        }}
      >
        <Icon name={icon} size={20} />
      </span>
      <div style={{ fontSize: 13, color: 'var(--text3)', marginTop: 12 }}>
        {text}
      </div>
    </div>
  );
}

/** Har list ke upar: kitni entries aur kul kitna. */
function ListHead({
  label,
  count,
  total,
  totalLabel,
}: {
  label: string;
  count: number;
  total: number;
  totalLabel: string;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'baseline',
        gap: 10,
        flexWrap: 'wrap',
        padding: '14px 17px',
        background: 'var(--surface2)',
      }}
    >
      <div style={{ fontSize: 13.5, fontWeight: 700, flex: 1, minWidth: 0 }}>
        {label}
        <span
          className="agp-num"
          style={{ color: 'var(--text3)', fontWeight: 600, marginLeft: 7 }}
        >
          {count}
        </span>
      </div>
      <div style={{ textAlign: 'right' }}>
        <div style={{ fontSize: 10, color: 'var(--text3)', letterSpacing: '.06em', textTransform: 'uppercase' }}>
          {totalLabel}
        </div>
        <div className="agp-num" style={{ fontSize: 14.5, fontWeight: 700 }}>
          {money(total)}
        </div>
      </div>
    </div>
  );
}

function Row({
  icon,
  color,
  title,
  sub,
  note,
  amount,
  credit,
  date,
  tag,
}: {
  icon: string;
  color: string;
  title: string;
  sub?: string;
  note?: string;
  amount: number;
  credit?: boolean;
  date: string;
  tag?: string | null;
}) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 12,
        alignItems: 'flex-start',
        padding: '14px 17px',
        borderTop: '1px solid var(--line2)',
      }}
    >
      <span
        style={{
          width: 36,
          height: 36,
          borderRadius: 11,
          display: 'grid',
          placeItems: 'center',
          color,
          background: 'var(--surface2)',
          border: '1px solid var(--line2)',
          flex: 'none',
        }}
      >
        <Icon name={icon} size={17} />
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        >
          <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>
          {tag && (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '.05em',
                textTransform: 'uppercase',
                color: 'var(--text3)',
                background: 'var(--surface2)',
                border: '1px solid var(--line2)',
                borderRadius: 20,
                padding: '2px 8px',
              }}
            >
              {tag}
            </span>
          )}
        </div>
        {sub && (
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--text2)',
              marginTop: 3,
              lineHeight: 1.5,
            }}
          >
            {sub}
          </div>
        )}
        {note && (
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 3 }}>
            {note}
          </div>
        )}
        <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 5 }}>
          {dfmt(date)}
        </div>
      </div>

      <div
        className="agp-num"
        style={{
          fontSize: 15,
          fontWeight: 700,
          whiteSpace: 'nowrap',
          color: credit ? 'var(--green-600)' : 'var(--text)',
        }}
      >
        {credit ? '+ ' : ''}
        {money(amount)}
      </div>
    </div>
  );
}


/* ---------------- ek nazar mein ---------------- */

/**
 * Donut ke rang — har kism ka apna, aur aapas mein alag.
 *
 * List wale rang (KIND) yahan kaam nahi aate: wahan har lakeer ke saamne apna
 * naam likha hota hai, is liye do kismon ka rang milta julta ho to koi farq
 * nahi parta. Pehiye par sirf rang hi pehchan hai — do hisse ek jaise rang ke
 * hon to banda unhen ek hi cheez samajh leta hai.
 */
const SLICE: Record<string, { label: string; color: string }> = {
  CASH: { label: 'Cash', color: '#2c9466' },
  FERT: { label: 'Fertiliser', color: '#c9a227' },
  DIESEL: { label: 'Diesel', color: '#2a6aa6' },
  SPRAY: { label: 'Spray', color: '#7a4fae' },
  SHOP: { label: 'Shop', color: '#15643f' },
  BILL: { label: 'Bill', color: '#6b7280' },
  CHEQUE: { label: 'Cheque', color: '#3fa9a0' },
  FARE: { label: 'Fare', color: '#2a6aa6' },
  MARKUP: { label: 'Mark-up', color: '#b0563b' },
};

/**
 * Hindson ki jagah shakal.
 *
 * Khata parhne ke liye ginti aana zaruri hai; dekhne ke liye nahi. Yahan do
 * sawalon ka jawab bina parhe mil jata hai: paisa kis cheez par gaya, aur
 * fasal ne us mein se kitna pura kar diya.
 */
function Glance({ k }: { k: Khata }) {
  const slices = Object.entries(k.taken ?? {})
    .filter(([, v]) => v > 0)
    .map(([kind, v]) => ({
      label: SLICE[kind]?.label ?? kind,
      value: v,
      color: SLICE[kind]?.color ?? '#6b7280',
    }))
    .sort((a, b) => b.value - a.value);

  // Fasal ne kitna hissa pura kiya. Kuch diya hi na gaya ho to sawal hi nahi
  // banta — us soorat mein neeche wala jumla khud batata hai.
  const pct =
    k.given > 0 ? Math.min(100, Math.round((k.cropVal / k.given) * 100)) : 0;
  const over = k.cropVal - k.given;

  return (
    <Card style={{ padding: 18, marginBottom: 14 }}>
      <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 4 }}>
        At a glance
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)', marginBottom: 16 }}>
        Where your account stands
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit,minmax(258px,1fr))',
          gap: 22,
          alignItems: 'start',
        }}
      >
        {/* ---- kis cheez par kitna gaya ---- */}
        <div
          style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <Donut
            slices={slices}
            size={148}
            thickness={22}
            centerLabel="Given"
            centerValue={kshort(k.given)}
          />
          <div style={{ flex: 1, minWidth: 128, display: 'grid', gap: 7 }}>
            {slices.map((s) => (
              <div
                key={s.label}
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    background: s.color,
                    flex: 'none',
                  }}
                />
                <span style={{ fontSize: 12.5, flex: 1, minWidth: 0 }}>
                  {s.label}
                </span>
                <span
                  className="agp-num"
                  style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap' }}
                >
                  {money(s.value)}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* ---- fasal ne kitna pura kiya ---- */}
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              gap: 8,
              marginBottom: 9,
            }}
          >
            <span style={{ fontSize: 12.5, fontWeight: 600, flex: 1 }}>
              Crop against what was given
            </span>
            <span
              className="agp-num"
              style={{ fontSize: 17, fontWeight: 700, color: 'var(--green-600)' }}
            >
              {pct}%
            </span>
          </div>

          <div
            style={{
              height: 14,
              borderRadius: 20,
              background: 'var(--surface2)',
              border: '1px solid var(--line2)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: pct + '%',
                height: '100%',
                borderRadius: 20,
                background:
                  'linear-gradient(90deg,var(--green-600),var(--gold-500))',
              }}
            />
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 10,
              marginTop: 9,
              fontSize: 11.5,
              color: 'var(--text3)',
            }}
          >
            <span>
              Crop{' '}
              <b className="agp-num" style={{ color: 'var(--text2)' }}>
                {money(k.cropVal)}
              </b>
            </span>
            <span>
              Given{' '}
              <b className="agp-num" style={{ color: 'var(--text2)' }}>
                {money(k.given)}
              </b>
            </span>
          </div>

          <p
            style={{
              fontSize: 12,
              color: 'var(--text2)',
              lineHeight: 1.6,
              margin: '14px 0 0',
            }}
          >
            {k.given === 0
              ? 'Nothing has been given on this account yet, so there is nothing for the crop to cover.'
              : over >= 0
                ? 'Your crop has covered everything the shop gave you, with ' +
                  money(over) +
                  ' left over in your favour.'
                : 'Your crop covers ' +
                  pct +
                  '% of what the shop gave you. ' +
                  money(-over) +
                  ' is still outstanding.'}
          </p>

          {k.paid > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginTop: 12,
                paddingTop: 12,
                borderTop: '1px solid var(--line2)',
                fontSize: 12,
                color: 'var(--text2)',
              }}
            >
              <Icon name="wallet" size={14} />
              <span style={{ flex: 1 }}>Paid out to you</span>
              <b className="agp-num">{money(k.paid)}</b>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Bilkul naya khata — chart dikhane ko kuch hai hi nahi. */
function GlanceEmpty() {
  return (
    <Card style={{ padding: '30px 20px', marginBottom: 14, textAlign: 'center' }}>
      <span
        style={{
          width: 52,
          height: 52,
          borderRadius: 16,
          display: 'inline-grid',
          placeItems: 'center',
          color: 'var(--green-600)',
          background: 'var(--green-100)',
        }}
      >
        <Icon name="sprout" size={24} />
      </span>
      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 13 }}>
        Your khata is open
      </div>
      {/*
        Khali khata dekhne wale ka pehla khayal yehi hota hai ke shayad kuch
        kharab hai. Saaf likh dena ke abhi kuch hua hi nahi, us shak ko khatam
        kar deta hai.
      */}
      <p
        style={{
          fontSize: 12.5,
          color: 'var(--text2)',
          lineHeight: 1.65,
          margin: '8px auto 0',
          maxWidth: 380,
        }}
      >
        Nothing has been recorded yet. As soon as the shop gives you anything —
        cash, fertiliser, diesel — or takes in your crop, it will show up here
        and you will get an alert.
      </p>
    </Card>
  );
}

/* ---------------- safha ---------------- */

export default function KhataPage() {
  const router = useRouter();
  const { grower, loading, logout } = usePortal();

  const [k, setK] = useState<Khata | null>(null);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);
  const [tab, setTab] = useState<Tab>('ledger');
  const [err, setErr] = useState('');
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    if (!loading && !grower) router.replace('/khata/login');
  }, [grower, loading, router]);

  const load = useCallback(async () => {
    try {
      const [khata, n] = await Promise.all([
        portalApi.get<Khata>('/khata'),
        portalApi.get<{ unread: number; items: Notif[] }>('/notifications'),
      ]);
      setK(khata);
      setNotifs(n.items);
      setUnread(n.unread);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not load your khata.');
    }
  }, []);

  useEffect(() => {
    if (grower) void load();
  }, [grower, load]);

  const tabs = useMemo(
    () => [
      { k: 'ledger' as Tab, label: 'Given', icon: 'receipt', n: k?.transactions.length ?? 0 },
      { k: 'crops' as Tab, label: 'Crop', icon: 'wheat', n: k?.crops.length ?? 0 },
      { k: 'payments' as Tab, label: 'Payments', icon: 'wallet', n: k?.payments.length ?? 0 },
      { k: 'alerts' as Tab, label: 'Alerts', icon: 'bell', n: unread },
    ],
    [k, unread],
  );

  // Alerts khulte hi parhi hui — ginti wahin gir jati hai, refresh ka intezar
  // nahi karna parta.
  const openTab = (next: Tab) => {
    setTab(next);
    if (next === 'alerts' && unread > 0) {
      setUnread(0);
      setNotifs((rows) => rows.map((r) => ({ ...r, unread: false })));
      void portalApi.post('/notifications/read');
    }
  };

  if (loading || !grower) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          fontSize: 13,
          color: 'var(--text3)',
        }}
      >
        Loading…
      </div>
    );
  }

  const bal = k?.balance ?? 0;

  return (
    <div
      style={{
        minHeight: '100dvh',
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <PortalNav
        name={grower.name}
        code={grower.code}
        email={grower.email}
        onChangePassword={() => setPwOpen(true)}
        onSignOut={logout}
      />

      <main style={{ flex: 1 }}>
        {/* ================= balance ================= */}
        <section
          className="site-hero-bg"
          style={{
            position: 'relative',
            overflow: 'hidden',
            color: '#eaf6ee',
            padding: '26px 16px 34px',
          }}
        >
          <span
            className="site-blob"
            style={{
              width: 300,
              height: 300,
              top: -140,
              right: -70,
              background: 'radial-gradient(circle,#3fd6a0,transparent 70%)',
            }}
          />
          <div style={{ position: 'relative', maxWidth: 940, margin: '0 auto' }}>
            {/*
              Naam safhe par bara likha hona chahiye, sirf upar ke chhote chip
              mein nahi — wo chip phone par sirf do harf dikhata hai (AT), aur
              banda ye tasdeeq nahi kar pata ke khata us ka apna hi khula hai.
              Kisi ka khata dekhte waqt pehla sawal yehi hota hai: "ye mera
              hai na?"
            */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 13,
                marginBottom: 22,
              }}
            >
              <span
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 14,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 16,
                  fontWeight: 700,
                  color: 'var(--green-900)',
                  background:
                    'linear-gradient(150deg,var(--gold-300),var(--gold-500))',
                  flex: 'none',
                }}
              >
                {initialsFor(grower.name)}
              </span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, color: '#c9e4d3' }}>
                  Welcome back
                </div>
                <div
                  className="agp-fz"
                  style={{
                    fontSize: 'clamp(21px,5.4vw,27px)',
                    fontWeight: 700,
                    color: '#fff',
                    lineHeight: 1.15,
                    marginTop: 1,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {grower.name}
                </div>
                <div
                  className="agp-num"
                  style={{ fontSize: 11.5, color: '#9fd3b6', marginTop: 3 }}
                >
                  {k?.code ?? grower.code}
                  {k?.village ? ' · ' + k.village : ''}
                </div>
              </div>
            </div>

            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '.12em',
                textTransform: 'uppercase',
                color: 'var(--gold-300)',
              }}
            >
              {k?.season ? `${k.season} · ` : ''}
              {bal > 0 ? 'Balance Due' : bal < 0 ? 'In Your Favour' : 'Net Balance'}
            </div>
            {/*
              Hindsa hamesha bila-nishan — "−Rs 620,500" ke sath "aap ke haq
              mein hai" likha ho to banda ulta samajhta hai: minus dekh kar
              use lagta hai ke us par baqaya hai. Kis ke haq mein hai, ye
              upar ka unwan aur neeche ka jumla batate hain.
            */}
            <div
              className="agp-fz agp-num"
              style={{
                fontSize: 'clamp(34px,9vw,46px)',
                fontWeight: 700,
                color: '#fff',
                lineHeight: 1.05,
                marginTop: 6,
              }}
            >
              {money(Math.abs(bal))}
            </div>
            {/*
              Number ke sath us ka matlab — warna grower ko ye nahi pata chalta
              ke ye raqam us ke haq mein hai ya us ke zimme.
            */}
            <div
              style={{
                fontSize: 13,
                color: '#c9e4d3',
                marginTop: 9,
                lineHeight: 1.6,
                maxWidth: 560,
              }}
            >
              {bal > 0
                ? 'This much stands against your account — what the shop has given you, less the crop received.'
                : bal < 0
                  ? 'Your crop has covered more than what was given. This much stands in your favour.'
                  : 'Your account is square — nothing outstanding on either side.'}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(148px,1fr))',
                gap: 10,
                marginTop: 20,
              }}
            >
              {[
                { l: 'Total Given', v: k?.given ?? 0, i: 'receipt' },
                { l: 'Crop Value', v: k?.cropVal ?? 0, i: 'wheat' },
                { l: 'Payments', v: k?.paid ?? 0, i: 'wallet' },
              ].map((s) => (
                <div
                  key={s.l}
                  className="site-glass"
                  style={{
                    background: 'rgba(255,255,255,.1)',
                    border: '1px solid rgba(255,255,255,.16)',
                    borderRadius: 15,
                    padding: '13px 15px',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: 10.5,
                      fontWeight: 700,
                      letterSpacing: '.08em',
                      textTransform: 'uppercase',
                      color: '#9fd3b6',
                    }}
                  >
                    <Icon name={s.i} size={13} /> {s.l}
                  </div>
                  <div
                    className="agp-num"
                    style={{
                      fontSize: 18,
                      fontWeight: 700,
                      color: 'var(--gold-300)',
                      marginTop: 5,
                    }}
                  >
                    {money(s.v)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ================= tafseel ================= */}
        <div style={{ maxWidth: 940, margin: '0 auto', padding: '18px 14px 34px' }}>
          {err && (
            <div
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--danger)',
                background: 'var(--danger-100)',
                border: '1px solid var(--danger)',
                borderRadius: 12,
                padding: '11px 14px',
                marginBottom: 14,
              }}
            >
              {err}
            </div>
          )}

          {/* ---- grower ki apni tafseel ---- */}
          <Card style={{ padding: '15px 17px', marginBottom: 14 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))',
                gap: '13px 20px',
              }}
            >
              {[
                { l: 'Customer ID', v: k?.code ?? grower.code, i: 'hash' },
                { l: 'Father', v: k?.father || '—', i: 'user' },
                { l: 'Village', v: k?.village || '—', i: 'pin' },
                { l: 'Phone', v: k?.phone || '—', i: 'phone' },
                { l: 'Joined', v: k ? dfmt(k.joined) : '—', i: 'calendar' },
                {
                  l: 'Last activity',
                  v: k ? (k.everActive ? timeAgo(k.lastActivity) : 'Nothing yet') : '—',
                  i: 'clock',
                },
              ].map((f) => (
                <div key={f.l} style={{ display: 'flex', gap: 9, minWidth: 0 }}>
                  <span style={{ color: 'var(--text3)', flex: 'none', marginTop: 2 }}>
                    <Icon name={f.i} size={14} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        letterSpacing: '.07em',
                        textTransform: 'uppercase',
                        color: 'var(--text3)',
                      }}
                    >
                      {f.l}
                    </div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        marginTop: 2,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {f.v}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* ---- ek nazar mein ---- */}
          {k &&
            (k.given > 0 || k.cropVal > 0 || k.paid > 0 ? (
              <Glance k={k} />
            ) : (
              <GlanceEmpty />
            ))}

          {/* ---- tabs ---- */}
          <div
            /*
              Grid, flex nahi: phone par chaaron tab ek qatar mein nahi
              samatte the aur "Alerts" scroll ke peeche chhup jata tha —
              banda us ko dhoondta hi nahi. Ab tang screen par do-do ho kar
              do qataron mein aate hain aur chaaron nazar rehte hain; chauri
              screen par chaaron ek hi qatar mein.
            */
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit,minmax(132px,1fr))',
              gap: 5,
              padding: 5,
              borderRadius: 15,
              background: 'var(--surface2)',
              border: '1px solid var(--line)',
              marginBottom: 14,
            }}
          >
            {tabs.map((t) => {
              const on = tab === t.k;
              return (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => openTab(t.k)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 7,
                    padding: '10px 13px',
                    borderRadius: 11,
                    border: 'none',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                    fontSize: 13,
                    fontWeight: on ? 700 : 500,
                    whiteSpace: 'nowrap',
                    background: on
                      ? 'linear-gradient(100deg,var(--green-600),var(--green-700))'
                      : 'transparent',
                    color: on ? '#fff' : 'var(--text2)',
                    boxShadow: on ? 'var(--shadow-sm)' : 'none',
                  }}
                >
                  <Icon name={t.icon} size={15} />
                  {t.label}
                  {t.n > 0 && (
                    <span
                      className="agp-num"
                      style={{
                        fontSize: 10.5,
                        fontWeight: 800,
                        borderRadius: 20,
                        padding: '1px 6px',
                        color: on ? 'var(--green-700)' : 'var(--text3)',
                        background: on ? 'rgba(255,255,255,.9)' : 'var(--surface)',
                      }}
                    >
                      {t.n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ---- list ---- */}
          <Card style={{ overflow: 'hidden' }}>
            {tab === 'ledger' &&
              (k?.transactions.length ? (
                <>
                  <ListHead
                    label="What the shop gave you"
                    count={k.transactions.length}
                    total={k.given}
                    totalLabel="Total"
                  />
                  {k.transactions.map((t) => {
                    const kind = KIND[t.kind] ?? {
                      label: t.kind,
                      icon: 'receipt',
                      color: 'var(--text2)',
                    };
                    return (
                      <Row
                        key={t.id}
                        icon={kind.icon}
                        color={kind.color}
                        title={kind.label}
                        tag={t.receipt || t.billNo || null}
                        sub={
                          t.shopItems?.length
                            ? t.shopItems
                                .map(
                                  (i) =>
                                    `${i.productName} × ${num(i.qty)}${i.unit ? ' ' + i.unit : ''}`,
                                )
                                .join(', ')
                            : t.desc || undefined
                        }
                        note={
                          t.collectorName
                            ? `Taken by ${t.collectorName}${t.collectorRelation ? ` (${t.collectorRelation})` : ''}`
                            : undefined
                        }
                        amount={t.amount}
                        date={t.date}
                      />
                    );
                  })}
                </>
              ) : (
                <Empty icon="receipt" text="Nothing has been given on this account yet." />
              ))}

            {tab === 'crops' &&
              (k?.crops.length ? (
                <>
                  <ListHead
                    label="Crop received from you"
                    count={k.crops.length}
                    total={k.cropVal}
                    totalLabel="Total"
                  />
                  {k.crops.map((c) => (
                    <Row
                      key={c.id}
                      icon="wheat"
                      color="var(--gold-500)"
                      title={c.type}
                      tag={c.receipt || null}
                      sub={`${num(c.weightMan)} man × ${money(c.rate)}${c.boree ? ` · ${num(c.boree)} boree` : ''}`}
                      amount={c.total}
                      credit
                      date={c.date}
                    />
                  ))}
                </>
              ) : (
                <Empty icon="wheat" text="No crop has been received yet." />
              ))}

            {tab === 'payments' &&
              (k?.payments.length ? (
                <>
                  <ListHead
                    label="Payments made to you"
                    count={k.payments.length}
                    total={k.paid}
                    totalLabel="Total"
                  />
                  {k.payments.map((p) => (
                    <Row
                      key={p.id}
                      icon="wallet"
                      color="var(--green-600)"
                      title="Payment"
                      tag={p.receipt || null}
                      sub={p.method}
                      amount={p.amount}
                      credit
                      date={p.date}
                    />
                  ))}
                </>
              ) : (
                <Empty icon="wallet" text="No payments recorded yet." />
              ))}

            {tab === 'alerts' &&
              (notifs.length ? (
                notifs.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      display: 'flex',
                      gap: 12,
                      padding: '14px 17px',
                      borderTop: '1px solid var(--line2)',
                    }}
                  >
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 11,
                        display: 'grid',
                        placeItems: 'center',
                        color: 'var(--green-600)',
                        background: 'var(--green-100)',
                        flex: 'none',
                      }}
                    >
                      <Icon name={n.icon || 'bell'} size={16} />
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 14, fontWeight: 600 }}>{n.title}</div>
                      {n.body && (
                        <div
                          style={{
                            fontSize: 12.5,
                            color: 'var(--text2)',
                            marginTop: 3,
                          }}
                        >
                          {n.body}
                        </div>
                      )}
                      <div
                        style={{
                          fontSize: 11.5,
                          color: 'var(--text3)',
                          marginTop: 5,
                        }}
                      >
                        {dfmt(n.createdAt)}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <Empty
                  icon="bell"
                  text="No alerts yet. New entries on your khata will show up here."
                />
              ))}
          </Card>

          <div
            style={{
              textAlign: 'center',
              fontSize: 11.5,
              color: 'var(--text3)',
              marginTop: 18,
              lineHeight: 1.6,
            }}
          >
            This is a view of your own account only, and it cannot be edited
            here. If anything does not look right, please contact the shop.
          </div>
        </div>
      </main>

      {/*
        Password badalne ka khana ab safhe ke aakhir mein parha nahi rehta —
        upar apne naam se khulta hai. Modal is liye ke ye rozana ka kaam nahi:
        safhe par jagah ghere to har dafa aankh ke saamne aata hai, halanke
        zarurat mahine mein ek dafa bhi nahi parti.
      */}
      {pwOpen && (
        <div
          onClick={() => setPwOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 80,
            background: 'rgba(6,30,20,.55)',
            backdropFilter: 'blur(3px)',
            display: 'grid',
            placeItems: 'center',
            padding: 18,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 400,
              background: 'var(--surface)',
              border: '1px solid var(--line)',
              borderRadius: 20,
              boxShadow: 'var(--shadow)',
              padding: 20,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
              <span
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 12,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'var(--green-600)',
                  background: 'var(--green-100)',
                  flex: 'none',
                }}
              >
                <Icon name="shield" size={18} />
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                  Change password
                </div>
                <div
                  style={{
                    fontSize: 12,
                    color: 'var(--text3)',
                    marginTop: 2,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {grower.email}
                </div>
              </div>
            </div>
            <p
              style={{
                fontSize: 11.5,
                color: 'var(--text3)',
                lineHeight: 1.6,
                margin: '12px 0 0',
              }}
            >
              The shop gives everyone the same password to start with. Please
              change it to one only you know.
            </p>
            <ChangePassword onDone={() => setPwOpen(false)} />
          </div>
        </div>
      )}

      {/* Wohi footer jo poori website par hai — is mein dukaan ke number bhi
          hain, aur upar likha hai ke masla ho to dukaan se raabta karen. */}
      <SiteFooter />
    </div>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setMsg('');
    try {
      await portalApi.post('/password', { current, password: next });
      setMsg('Password changed. Please sign in again.');
      // Password badalte hi server purane token bekaar kar deta hai, is liye
      // yahin se login par bhej dena hi saaf hai.
      setTimeout(() => {
        window.location.href = '/khata/login';
      }, 1200);
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : 'Could not change the password.');
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 14 }}>
      <div style={{ marginBottom: 11 }}>
        <PasswordInput
          value={current}
          onChange={setCurrent}
          placeholder="Current password"
          autoComplete="current-password"
        />
      </div>
      <div style={{ marginBottom: 12 }}>
        <PasswordInput
          value={next}
          onChange={setNext}
          placeholder="New password — at least 6 characters"
          autoComplete="new-password"
        />
      </div>
      {err && (
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--danger)',
            marginBottom: 11,
          }}
        >
          {err}
        </div>
      )}
      {msg && (
        <div
          style={{
            fontSize: 12.5,
            fontWeight: 600,
            color: 'var(--green-700)',
            marginBottom: 11,
          }}
        >
          {msg}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="submit"
          disabled={busy}
          style={{
            padding: '10px 16px',
            borderRadius: 11,
            border: 'none',
            background: 'linear-gradient(150deg,var(--brand-a),var(--brand-b))',
            color: '#fff',
            fontWeight: 700,
            fontSize: 13,
            fontFamily: 'inherit',
            cursor: busy ? 'default' : 'pointer',
            opacity: busy ? 0.7 : 1,
          }}
        >
          {busy ? 'Saving…' : 'Save password'}
        </button>
        <button
          type="button"
          onClick={onDone}
          style={{
            padding: '10px 16px',
            borderRadius: 11,
            border: '1px solid var(--line)',
            background: 'var(--surface2)',
            color: 'var(--text2)',
            fontWeight: 600,
            fontSize: 13,
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
