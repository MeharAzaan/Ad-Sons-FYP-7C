// Formatting helpers mirroring the design (PKR money, en-GB dates, time-ago).

const GRADIENTS = [
  'linear-gradient(150deg,#1c7a4f,#0b3623)',
  'linear-gradient(150deg,#2c9466,#15643f)',
  'linear-gradient(150deg,#a9831f,#6e5210)',
  'linear-gradient(150deg,#2a6aa6,#173f63)',
  'linear-gradient(150deg,#7a4fae,#3f2a63)',
  'linear-gradient(150deg,#b0563b,#6e2e1f)',
];

export function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < (seed || '').length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

export function initialsFor(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function money(n: number | null | undefined): string {
  return 'Rs ' + Math.round(n || 0).toLocaleString('en-US');
}

export function compact(n: number | null | undefined): string {
  const v = n || 0;
  return (v < 0 ? '−' : '') + 'Rs ' + Math.abs(Math.round(v)).toLocaleString('en-US');
}

export function num(n: number | null | undefined): string {
  return Math.round(n || 0).toLocaleString('en-US');
}

// Short money for compact pills, e.g. 85000 -> "85k", 1250000 -> "1.25m"
export function kshort(n: number | null | undefined): string {
  const v = Math.abs(Math.round(n || 0));
  if (v >= 1_000_000) return (v / 1_000_000).toFixed(v % 1_000_000 ? 2 : 0).replace(/\.0+$/, '') + 'm';
  if (v >= 1_000) return (v / 1_000).toFixed(v % 1_000 && v < 100_000 ? 1 : 0).replace(/\.0$/, '') + 'k';
  return String(v);
}

/**
 * DUKAAN KA WAQT — dekhne wale ki ghari ka nahi.
 *
 * Pehle yahan timezone likha hi nahi jata tha, is liye browser wo waqt
 * dikhata tha jo us machine mein laga hota hai. Jis phone ya computer ka
 * timezone Pakistan par na ho, us par website aur mobile app ka HAR waqt
 * khisak jata tha — jabke POS par wohi waqt theek dikhta hai, kyunki wahan
 * `Asia/Karachi` pehle se pakka hai.
 *
 * Nateeja ye tha ke ek hi entry do jagah do waqt par likhi nazar aati, aur
 * banda samajhta ke hisaab mein kharabi hai — jabke sirf ghari ka farq tha.
 *
 * Dukaan ka waqt dukaan ka hai. Karachi se dekhein ya Dubai se, entry usi
 * waqt par hui jis waqt counter par hui thi.
 */
const SHOP_TZ = 'Asia/Karachi';

export function dfmt(iso: string | Date): string {
  const d = new Date(iso);
  if (isNaN(+d)) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: SHOP_TZ,
  });
}

export function dtfmt(iso: string | Date): string {
  const d = new Date(iso);
  if (isNaN(+d)) return '—';
  const day = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: SHOP_TZ,
  });
  const time = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: SHOP_TZ,
  });
  return `${day}, ${time}`;
}

export function timeAgo(iso: string | Date): string {
  const d = new Date(iso);
  const m = Math.max(0, Math.floor((Date.now() - +d) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  if (m < 1440) return Math.floor(m / 60) + 'h ago';
  return Math.floor(m / 1440) + 'd ago';
}

/**
 * Bill par kya bika — ek satar mein.
 *
 * Ek ya do cheezen hon to naam, us se zyada par pehla naam aur baqi ki
 * ginti. Poori list waise bhi bill khol kar dikhti hai; upar sab naam
 * likhne se satar lambi hoti hai aur padhi kuch nahi jati.
 */
export function itemSummary(items: { productName?: string }[] | undefined): string {
  const names = (items ?? []).map((i) => i.productName).filter(Boolean) as string[];
  if (names.length === 0) return 'No items';
  if (names.length <= 2) return names.join(', ');
  return `${names[0]} + ${names.length - 1} more`;
}

/**
 * Wahi khulasa, magar ginti ke sath — "DAP × 2 bag".
 *
 * Sirf naam se ye pata nahi chalta ke ek boree gayi ya bees. Bill ki qatar
 * par yehi sab se pehla sawal hota hai, is liye ginti naam ke sath hi
 * likhi jati hai.
 */
export function itemSummaryQty(
  items: { productName?: string; qty?: number; unit?: string }[] | undefined,
): string {
  const list = (items ?? []).filter((i) => i.productName);
  if (list.length === 0) return 'No items';
  const one = (i: { productName?: string; qty?: number; unit?: string }) =>
    i.qty != null ? `${i.productName} × ${num(i.qty)}${i.unit ? ' ' + i.unit : ''}` : String(i.productName);
  if (list.length <= 2) return list.map(one).join(', ');
  return `${one(list[0])} + ${list.length - 1} more`;
}
