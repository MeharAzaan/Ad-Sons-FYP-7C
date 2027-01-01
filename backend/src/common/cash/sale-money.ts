import { SalePayment } from '@prisma/client';
import { money as fmt } from '../util/format';

// Paise do hindson tak — wohi qaida jo baqi hisaab mein hai.
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Bill ka paisa kis raaste se aaya — ek hi jagah, ek hi hisaab.
 *
 * Pehle har safha ye khud gin raha tha, aur sab ne ek hi tareeqa istemal kiya
 * tha: `sales.filter(s => s.payment === 'CASH')`. Wo us waqt tak theek tha jab
 * ek bill par ek hi tareeqa ho sakta tha.
 *
 * Ab nahi. Ek hi bill par 500 cash aur 500 bank ho sakte hain, aur us soorat
 * mein purana sawal ("ye bill cash ka hai ya online ka?") ka koi sahi jawab hai
 * hi nahi. Sahi sawal ab ye hai: "is bill mein se CASH kitna aaya?"
 *
 * Isi liye hisaab `payment` se nahi, DO KHANON se banta hai jo har bill par
 * bhare hote hain — cash wale bill par bhi, online wale par bhi. `payment` ab
 * sirf naam hai: screen par kya likha jaye. Paisa in khanon mein hai.
 */
export interface SaleParts {
  total: number;
  cashPaid: number;
  onlinePaid: number;
}

/** Is bill mein se daraz mein kitna aaya. */
export const saleCash = (s: SaleParts) => r2(s.cashPaid);

/** Is bill mein se bank mein kitna aaya. */
export const saleOnline = (s: SaleParts) => r2(s.onlinePaid);

/**
 * Is bill mein se kitna khate par charha.
 *
 * Ghatane se nikalta hai, alag khane se nahi — do jagah likha hua hindsa waqt
 * ke sath alag ho jata hai, aur wo farq kisi ko nazar nahi aata.
 */
export const saleCredit = (s: SaleParts) =>
  r2(Math.max(0, r2(s.total - s.cashPaid - s.onlinePaid)));

/** Kisi bhi tareeqe ka hissa — ek hi jagah se, taake teenon hamesha milte rahen. */
export function salePart(s: SaleParts, p: SalePayment): number {
  if (p === SalePayment.CASH) return saleCash(s);
  if (p === SalePayment.ONLINE) return saleOnline(s);
  if (p === SalePayment.CREDIT) return saleCredit(s);
  return 0;
}

/**
 * Bill ka kitna hissa is tareeqe ka hai — 0 se 1 tak.
 *
 * Munafa aur wapasi baantne ke liye. Aadha bill cash ka ho to us bill ka aadha
 * munafa cash ke khaate mein jata hai — yehi wo tanasub hai.
 */
export function saleShare(s: SaleParts, p: SalePayment): number {
  if (s.total <= 0) return 0;
  return salePart(s, p) / s.total;
}

/** Kai billon ka jorh, teenon raaston mein bata hua. */
export function splitSales(rows: SaleParts[]) {
  return {
    cash: r2(rows.reduce((a, s) => a + saleCash(s), 0)),
    online: r2(rows.reduce((a, s) => a + saleOnline(s), 0)),
    credit: r2(rows.reduce((a, s) => a + saleCredit(s), 0)),
    total: r2(rows.reduce((a, s) => a + s.total, 0)),
  };
}

/**
 * Bill par kya likha jaye.
 *
 * Ek hi tareeqa ho to wohi, warna SPLIT. Ye qeemat hisaab mein kabhi istemal
 * nahi hoti — sirf naam hai.
 */
export function paymentLabelOf(s: SaleParts): SalePayment {
  const cash = saleCash(s);
  const online = saleOnline(s);
  const credit = saleCredit(s);
  const used = [cash > 0, online > 0, credit > 0].filter(Boolean).length;
  if (used > 1) return SalePayment.SPLIT;
  if (online > 0) return SalePayment.ONLINE;
  if (credit > 0) return SalePayment.CREDIT;
  return SalePayment.CASH;
}

/**
 * Khate ki lakeer par paisa kis raaste se aaya — ek jumla.
 *
 * Aam soorat mein ek lafz hai. Magar ek bill par ek se zyada raaste ho sakte
 * hain, aur wahan sirf "Split" likhna parhne wale ko bill kholne bhej deta
 * hai; hindse saath likhe hon to sawal wahin khatam ho jata hai.
 */
export function payText(r: {
  payment?: string;
  bankName?: string;
  cashPaid?: number;
  onlinePaid?: number;
  credit?: number;
}): string {
  if (r.payment !== SalePayment.SPLIT) {
    if (r.payment === SalePayment.CREDIT) return 'Credit';
    if (r.payment === SalePayment.ONLINE) return r.bankName || 'Online';
    return 'Cash';
  }
  return [
    (r.cashPaid ?? 0) > 0 ? `Cash ${fmt(r.cashPaid ?? 0)}` : '',
    (r.onlinePaid ?? 0) > 0
      ? `${r.bankName || 'Online'} ${fmt(r.onlinePaid ?? 0)}`
      : '',
    (r.credit ?? 0) > 0 ? `Credit ${fmt(r.credit ?? 0)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/* ------------------------------ munafa ------------------------------ */

/**
 * Munafa ginne ke liye jitna chahiye — na us se zyada.
 *
 * `price` jaan boojh kar nahi hai. Bill ki lakeer par bhao likha hota hai,
 * magar munafa us se nahi banta (neeche dekhein), aur yahan maang lene se
 * har jagah wohi purana formula dobara likhne ka raasta khula reh jata.
 */
export interface MarginRow {
  /** Jo paisa WAQAI chala — bill ka `total`, ya wapasi ka `total`. */
  total: number;
  items: { qty: number; costPrice: number }[];
}

/**
 * EK BILL (YA EK WAPASI) KA MUNAFA — RIAYAT SAMET.
 *
 *     jo paisa chala   manha   jo maal chala, us ki lagat
 *
 * Pehle ye `Σ (bhao − lagat) × ginti` se nikalta tha, aur us formule mein
 * RIAYAT KA ZIKAR HI NAHI THA. Wajah ye hai ke riayat lakeer par nahi lagti:
 *
 *     lakeeron par    poora bhao likha hota hai
 *     riayat          neeche KUL par lagti hai
 *
 * Nateeja ye nikla ke har riayat wale bill par munafa theek UTNA zyada nazar
 * aata jitni riayat di gayi thi. Aur ye ghalti pakri nahi jati: hindsa
 * bharpoor aur maqool lagta hai, bas bara hota hai. Jahan riayat maal ke
 * munafe se barh jaye, wahan nuqsan ka bill bhi munafa dikhata raha.
 *
 * `total` khud `subtotal manha riayat` hai — yani wo paisa jo waqai aaya. Is
 * liye riayat ko alag se ghatane ki zarurat nahi; wo is hindse mein pehle se
 * shaamil hai.
 *
 * WAPASI PAR BHI YEHI FORMULA — aur yehi is ka asal faida.
 *
 * `SaleReturn.total` bhi riayat ke tanasub se banta hai (dekhein
 * `PosService.createReturn` — `share = total / subtotal`). Is liye poora bill
 * wapas aane par bikri aur wapasi ka munafa BARABAR nikalta hai aur jorh theek
 * sifar ho jata hai. Agar bikri par riayat ghatti aur wapasi par na ghatti, to
 * har poori wapasi dukaan ko riayat ke barabar munafa de jati — mufat mein.
 *
 * Ye hindsa MANFI bhi ho sakta hai. Wo chhupane ki cheez nahi: us bill par
 * waqai nuqsan hua tha.
 */
export const marginOf = (r: MarginRow) =>
  r2(r.total - r.items.reduce((a, i) => a + i.costPrice * i.qty, 0));

/** Kai billon (ya wapasiyon) ka munafa ek saath. */
export const marginSum = (rows: MarginRow[]) =>
  r2(rows.reduce((a, r) => a + marginOf(r), 0));
