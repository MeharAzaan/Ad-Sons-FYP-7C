import { Injectable } from '@nestjs/common';
import { SalePayment, TxKind } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import {
  shopDayStart,
  shopToday,
  shopTodayStart,
} from '../common/util/shop-day';

const r2 = (n: number) => Math.round((n || 0) * 100) / 100;
const MS_DAY = 86_400_000;

/** Paisa kahan se aaya — screen par yehi lafz likhe jate hain. */
export type RecoverySource = 'CASH' | 'BANK' | 'KISSAN' | 'ADJUSTED';

/** Kis khate ki wasooli — dukaan ke apne khareedar, ya commission shop ke grower. */
export type RecoverySide = 'TRADERS' | 'SHOP';

export type RecoveryRow = {
  id: string;
  side: RecoverySide;
  source: RecoverySource;
  customerId: string | null;
  customerName: string;
  code: string;
  amount: number;
  /** BANK par account ka naam, KISSAN par card wale ka naam */
  via: string;
  note: string;
  date: Date;
  byName: string;
};

/**
 * Paisa kis raaste se aaya — aur BANK par kis account mein.
 *
 * "Bank Rs 13,23,950" se ye sawal hal nahi hota ke kaun se account mein aaya.
 * Wo sawal aksar mahine baad uthta hai, jab bank ka hisaab milaya jata hai,
 * aur us waqt jawab kahin nahi hota.
 */
export type RecoveryWay = {
  source: RecoverySource;
  /** BANK par account ka naam, KISSAN par card wale ka naam */
  via: string;
  amount: number;
  count: number;
};

export type RecoveryTotals = {
  total: number;
  /** Dukaan ke apne khareedaron se */
  traders: number;
  /** Commission shop ke growers se */
  shop: number;
  /** Jo paisa WAQAI haath mein aaya */
  cash: number;
  bank: number;
  kissan: number;
  /** Khata utra, magar paisa hamare haath se guzra hi nahi */
  adjusted: number;
  count: number;
  /** Har raasta alag — aur BANK par har account alag */
  ways: RecoveryWay[];
};

/**
 * WASOOLI — udhaar wapas aaya kitna.
 *
 * Dukaan har roz maal udhaar par bhejti hai, aur us ka wapas aana apne aap
 * mein ek alag kaam hai. Pehle us ka koi hindsa kahin nahi tha: bikri nazar
 * aati thi, kharche nazar aate the, golak nazar aata tha — magar "aaj kitna
 * wapas aaya" ka jawab sirf khaton mein qatar dar qatar utar kar nikalta tha.
 *
 * ------------------------------------------------------------------
 * DO KHATE, ALAG ALAG
 *
 * Wasooli do taraf se hoti hai aur dono ka hisaab alag rehna chahiye:
 *
 *   TRADERS   dukaan ke apne khareedar — `ShopCustomerPayment`
 *   SHOP      commission shop ke grower — un ki ledger ki MANFI lakeer
 *
 * Grower ka baqaya `Transaction` aur `Crop` se banta hai
 * (`CustomersService.balanceOf`), is liye wasooli wahan manfi lakeer ki shakl
 * mein likhi jati hai. `Payment` ka khana us hisaab mein aata hi nahi, is
 * liye yahan bhi nahi ginaa jata — warna screen par wo raqam nazar aati jo
 * kisi ka khata kam karti hi nahi.
 *
 * Credit Khata ki adaigi (`ShopPayment`) TRADERS ki taraf ginti hai, aur ye
 * jaan boojh kar hai: commission shop khud is dukaan ka khareedar hai aur
 * customer ki list mein ek qatar ki shakl mein pehle se maujood hai
 * (dekhein `ShopCustomersService.findAll`). Us ki adaigi dukaan ko wasool
 * hui hai, aur usi naam se nazar aati hai.
 *
 * ------------------------------------------------------------------
 * PAISA KAHAN SE AAYA
 *
 * Chaar raaste hain, aur in mein farq karna zaroori hai:
 *
 *   CASH      daraz mein aaya
 *   BANK      hamare kisi account mein aaya — kis mein, wo bhi likha jata hai
 *   KISSAN    kissan card se — paisa pehle hi bank mein aa chuka tha
 *   ADJUSTED  khata utra, magar paisa hamare haath se guzra hi nahi
 *
 * Aakhri sab se ahem hai. Khareedar ne hamari taraf se seedha supplier ko
 * paisa bhej diya, ya us ka maal us ke apne denday se kaat liya gaya — un
 * soorton mein us ka udhaar utna kam ho jata hai magar daraz aur account
 * dono waise ke waise rehte hain. Dono ko ek hindse mein mila dene se "aaj
 * 15 lakh wasool hue" parh kar banda daraz dekhne jata hai aur wahan kuch
 * nahi hota.
 */
@Injectable()
export class RecoveryService {
  constructor(private prisma: PrismaService) {}

  /**
   * Teen arse ek saath, aur chune hue arse ki poori tafseel.
   *
   * Teenon hindse ek hi call mein is liye ke screen par wo saath saath lage
   * hain, aur teen alag call bhejne se wo teen alag lamhon ke ban jate: aaj
   * ka hindsa 7 din ke hindse se bara nazar aa sakta hai.
   */
  async summary(days = 1) {
    const span = days === 30 ? 30 : days === 7 ? 7 : 1;
    const now = new Date();

    const [today, week, month] = await Promise.all([
      this.between(shopTodayStart(now), now),
      this.between(this.daysAgo(7, now), now),
      this.between(this.daysAgo(30, now), now),
    ]);

    const chosen = span === 30 ? month : span === 7 ? week : today;

    return {
      days: span,
      spans: {
        1: this.totalsOf(today),
        7: this.totalsOf(week),
        30: this.totalsOf(month),
      },
      summary: this.totalsOf(chosen),
      /** Har qatar, naye se purane — screen par wohi tarteeb chahiye */
      rows: [...chosen].sort((a, b) => +b.date - +a.date),
      byCustomer: this.byCustomer(chosen),
    };
  }

  /**
   * Ek arse ki wasooli — sirf hindse.
   *
   * Dukaan band karne wala paigham yahan se uthata hai, taake screen aur
   * WhatsApp par likha hua hindsa EK hi hisaab se bane. Do jagah ginne se
   * waqt ke saath dono alag ho jate, aur us farq ka pata us waqt chalta hai
   * jab paigham ja chuka hota hai.
   */
  async totalsBetween(gte: Date, lte: Date) {
    return this.totalsOf(await this.between(gte, lte));
  }

  /** Aaj se gintay hue itne din peeche ka aghaz — dukaan ke waqt se. */
  private daysAgo(n: number, now: Date) {
    return shopDayStart(shopToday(new Date(+now - (n - 1) * MS_DAY)));
  }

  /**
   * Raaste alag alag — aur BANK par har account apni lakeer par.
   *
   * `source` ke saath `via` bhi chhanni mein shaamil hai, warna do alag
   * account ek hi hindse mein mil jate hain aur ye pata nahi chalta ke paisa
   * kis mein gira. Naqdi par `via` khali rehta hai, is liye wo sab ek hi
   * lakeer par rehti hai — aur wohi theek hai, daraz ek hi hai.
   */
  private waysOf(rows: RecoveryRow[]): RecoveryWay[] {
    const map = new Map<string, RecoveryWay>();
    for (const r of rows) {
      const key = r.source + '|' + r.via;
      const at = map.get(key);
      if (at) {
        at.amount = r2(at.amount + r.amount);
        at.count += 1;
      } else {
        map.set(key, { source: r.source, via: r.via, amount: r.amount, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }

  private totalsOf(rows: RecoveryRow[]): RecoveryTotals {
    const sum = (f: (r: RecoveryRow) => boolean) =>
      r2(rows.filter(f).reduce((a, r) => a + r.amount, 0));
    return {
      total: r2(rows.reduce((a, r) => a + r.amount, 0)),
      traders: sum((r) => r.side === 'TRADERS'),
      shop: sum((r) => r.side === 'SHOP'),
      cash: sum((r) => r.source === 'CASH'),
      bank: sum((r) => r.source === 'BANK'),
      kissan: sum((r) => r.source === 'KISSAN'),
      adjusted: sum((r) => r.source === 'ADJUSTED'),
      count: rows.length,
      ways: this.waysOf(rows),
    };
  }

  /**
   * Kis ne kitna diya — bara dene wala sab se upar.
   *
   * Qatarein apni jagah zaroori hain, magar asal sawal yehi hota hai: "kis
   * kis se aaya". Ek banda ek hi din mein teen dafa paisa de sakta hai, aur
   * teen alag lakeerein us ka jawab nahi detin.
   */
  private byCustomer(rows: RecoveryRow[]) {
    const map = new Map<
      string,
      {
        side: RecoverySide;
        customerId: string | null;
        name: string;
        code: string;
        amount: number;
        count: number;
        /*
         * Us banday ka paisa kis raaste se aaya.
         *
         * Sirf "3 payments" likh dene se wo sawal reh jata hai jo asal mein
         * poochha jata hai: naqdi mein aaya ya kisi account mein, aur account
         * mein to KIS account mein. Us ke liye doosri nazar par jana parta
         * tha, halanke jawab yahin likha ja sakta hai.
         */
        ways: RecoveryWay[];
      }
    >();
    const lines = new Map<string, RecoveryRow[]>();
    for (const r of rows) {
      const key = r.side + '|' + (r.customerId ?? r.customerName);
      const at = map.get(key);
      if (at) {
        at.amount = r2(at.amount + r.amount);
        at.count += 1;
        lines.get(key)!.push(r);
      } else {
        map.set(key, {
          side: r.side,
          customerId: r.customerId,
          name: r.customerName,
          code: r.code,
          amount: r.amount,
          count: 1,
          ways: [],
        });
        lines.set(key, [r]);
      }
    }
    for (const [key, c] of map) c.ways = this.waysOf(lines.get(key) ?? []);
    return [...map.values()].sort((a, b) => b.amount - a.amount);
  }

  /** Ek arse ki saari qatarein — dono khaton se, ek hi fehrist mein. */
  private async between(gte: Date, lte: Date): Promise<RecoveryRow[]> {
    const window = { gte, lte };

    const [traderPays, khataPays, growerTxns, kissanLinks, growerPays, banks] =
      await Promise.all([
        this.prisma.shopCustomerPayment.findMany({
          where: { date: window },
          include: { customer: { select: { id: true, name: true, code: true } } },
        }),
        // Commission shop khud is dukaan ka khareedar hai — wajah upar likhi hai
        this.prisma.shopPayment.findMany({ where: { date: window } }),
        /*
         * Grower ki MANFI lakeer — yehi us ki wasooli hai.
         *
         * Do kism ki manfi lakeerein wasooli NAHI hotin, aur dono chhanni se
         * bahar hain:
         *
         *   `reverseOfId`   kisi ghalat entry ko ULAT rahi hai. Ginne se us
         *                   din ki wasooli utni barh jati jitni ghalti durust
         *                   ki gayi thi.
         *
         *   kind SHOP       maal WAPAS aaya hai, paisa nahi (dekhein
         *                   `PosService.createReturn`). Khata utarta hai magar
         *                   wasooli ka us se koi taluq nahi: bori wapas aa
         *                   gayi, aur us ki qeemat khate se hat gayi. Ginne se
         *                   "aaj 5,150 wasool hue" nazar aata, jabke us din
         *                   kisi ne ek rupya bhi nahi diya.
         *
         * Dono pehchan STRUCTURE se hoti hai, qatar par likhe hue matn se
         * nahi: "Return R-1006 · bill S-1276" dekh kar chhant dena aasan lagta
         * hai, magar wo likhaayi hai — koi bhi apna note aise likh sakta hai,
         * aur asli wapasi ka matn kal badal bhi sakta hai.
         *
         * Dukaan ke apne khareedaron par ye sawal uthta hi nahi: wahan wapasi
         * manfi `ShopCustomerCharge` banti hai, aur wasooli sirf
         * `ShopCustomerPayment` se gini jati hai.
         */
        this.prisma.transaction.findMany({
          where: {
            date: window,
            amount: { lt: 0 },
            reverseOfId: null,
            NOT: { kind: TxKind.SHOP },
          },
          include: { customer: { select: { id: true, name: true, code: true } } },
        }),
        /*
         * Kissan card se aayi hui wasooli — naam se nahi, JORH se pehchani
         * jati hai.
         *
         * Qatar par likha hua "Kissan card — ..." dekh kar pehchanna aasan
         * lagta hai, magar wo likhaayi hai: koi bhi apna note aise likh sakta
         * hai aur wo qatar jhoot moot card wali ban jati. Jorh pakka hai.
         */
        this.prisma.kissanPayout.findMany({
          where: { date: window, kind: 'ACCOUNT' },
          select: {
            shopCustomerPaymentId: true,
            customerTxnId: true,
            withdrawal: {
              select: { card: { select: { holder: true, last4: true } } },
            },
          },
        }),
        /*
         * Grower ki apni adaigi — tareeqa YAHAN likha hota hai.
         *
         * Us ki ledger ki manfi lakeer par tareeqa ka khana hai hi nahi; wo
         * adaigi ki qatar par likha hai (naqdi, bank transfer, JazzCash...).
         * Dono ko `txnId` jorhta hai (dekhein `CustomersService.addPayment`),
         * aur us jorh ke baghair har grower ki wasooli "Adjusted" ban jati —
         * yani wo raqam jo haath mein aayi hi nahi, jabke naqdi daraz mein aayi
         * thi.
         */
        this.prisma.payment.findMany({
          where: { date: window, txnId: { not: null } },
          select: { txnId: true, method: true, bankAccountId: true, receipt: true },
        }),
        this.prisma.bankAccount.findMany({ select: { id: true, name: true } }),
      ]);

    const bankName = new Map(banks.map((b) => [b.id, b.name]));
    const payOfTxn = new Map(
      growerPays
        .filter((x) => x.txnId)
        .map((x) => [x.txnId as string, x]),
    );
    const cardOfPayment = new Map<string, string>();
    const cardOfTxn = new Map<string, string>();
    for (const k of kissanLinks) {
      const c = k.withdrawal.card;
      const who = `${c.holder} · ${c.last4}`;
      if (k.shopCustomerPaymentId) cardOfPayment.set(k.shopCustomerPaymentId, who);
      if (k.customerTxnId) cardOfTxn.set(k.customerTxnId, who);
    }

    const rows: RecoveryRow[] = [];

    for (const p of traderPays) {
      const card = cardOfPayment.get(p.id);
      /*
       * Tarteeb maani rakhti hai.
       *
       * Card wali wasooli par `method` ONLINE likha hota hai (paisa waqai
       * bank mein aaya tha), is liye pehle card dekha jata hai — warna wo
       * BANK ki fehrist mein chali jati aur card ka hindsa kabhi nazar na
       * aata.
       *
       * `viaSupplierId` wali qatar par paisa hamare haath se guzra hi nahi:
       * ya khareedar ne seedha supplier ko bheja, ya us ka maal us ke apne
       * denday se kat gaya.
       */
      const source: RecoverySource = card
        ? 'KISSAN'
        : p.viaSupplierId
          ? 'ADJUSTED'
          : p.method === SalePayment.CASH
            ? 'CASH'
            : 'BANK';
      rows.push({
        id: p.id,
        side: 'TRADERS',
        source,
        customerId: p.customer.id,
        customerName: p.customer.name,
        code: p.customer.code,
        amount: r2(p.amount),
        via: card ?? (p.bankAccountId ? (bankName.get(p.bankAccountId) ?? '') : ''),
        note: p.note,
        date: p.date,
        byName: p.byName,
      });
    }

    for (const p of khataPays) {
      rows.push({
        id: p.id,
        side: 'TRADERS',
        // Credit Khata ki adaigi hamesha naqdi hai — us par `method` ka khana
        // hi nahi (dekhein `ShopService.addPayment`)
        source: 'CASH',
        customerId: 'credit-khata',
        customerName: 'AD & Sons Commission Shop',
        code: 'KHATA',
        amount: r2(p.amount),
        via: '',
        note: p.detail,
        date: p.date,
        byName: '',
      });
    }

    for (const t of growerTxns) {
      const card = cardOfTxn.get(t.id);
      const pay = payOfTxn.get(t.id);
      /*
       * Teen soorton mein se ek.
       *
       *   card    kissan card se — paisa pehle hi bank mein aa chuka tha
       *   pay     us ne apni jeb se diya — tareeqa adaigi ki qatar par likha
       *           hai, aur naqdi daraz mein aayi thi
       *   warna   khata haath se utara gaya. Us par tareeqa likha hi nahi
       *           hota, aur andaza lagana is jagah sab se mehnga parta hai:
       *           "CASH" likh dene se daraz ka hisaab us raqam ka muntazir
       *           reh jata jo wahan kabhi aayi hi nahi.
       */
      const source: RecoverySource = card
        ? 'KISSAN'
        : pay
          ? pay.method === 'CASH'
            ? 'CASH'
            : 'BANK'
          : 'ADJUSTED';
      rows.push({
        id: t.id,
        side: 'SHOP',
        source,
        customerId: t.customer.id,
        customerName: t.customer.name,
        code: t.customer.code,
        amount: r2(Math.abs(t.amount)),
        via:
          card ??
          (pay?.bankAccountId ? (bankName.get(pay.bankAccountId) ?? '') : ''),
        note: t.desc,
        date: t.date,
        byName: t.byName,
      });
    }

    return rows;
  }
}
