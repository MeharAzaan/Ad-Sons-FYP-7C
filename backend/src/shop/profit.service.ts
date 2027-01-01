import { BadRequestException, Injectable } from '@nestjs/common';
import { SalePayment } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { RecoveryService } from '../recovery/recovery.service';
import {
  marginOf,
  marginSum,
  salePart,
  saleShare,
} from '../common/cash/sale-money';
import {
  isYmd,
  shopDayEnd,
  shopDayLabel,
  shopDayStart,
  shopToday,
} from '../common/util/shop-day';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Traders ka munafa — pehle ye hisaab POS module mein tha, magar Profit
 * screen website ki hai aur dono businesses ka hisaab yahin se aata hai.
 * POS hatane par ye hisaab Traders (shop) module mein aa gaya hai; formula
 * bilkul wahi hai jo pehle tha, sirf jagah badli hai.
 */
@Injectable()
export class ProfitService {
  constructor(
    private prisma: PrismaService,
    private recovery: RecoveryService,
  ) {}

  /** Diye hue id ke bank naam — khali/dohre id apne aap nikal jate hain. */
  private async bankNamesFor(
    ids: (string | null | undefined)[],
  ): Promise<Map<string, string>> {
    const list = [...new Set(ids.filter(Boolean))] as string[];
    if (!list.length) return new Map<string, string>();
    const rows = await this.prisma.bankAccount.findMany({
      where: { id: { in: list } },
      select: { id: true, name: true },
    });
    return new Map<string, string>(rows.map((b) => [b.id, b.name]));
  }

  async profit(fromStr?: string, toStr?: string) {
    // Din dukaan ke waqt se ginta hai, server ke timezone se nahi — dekhein
    // common/util/shop-day.ts
    const fromDay = isYmd(fromStr) ? fromStr : shopToday();
    const toDay = isYmd(toStr) ? toStr : shopToday();
    if (fromDay > toDay) {
      throw new BadRequestException('The start date cannot be after the end date.');
    }
    const from = shopDayStart(fromDay);
    // `to` us din ki raat tak — yani agle din ki subah 12 baje se pehle tak
    const to = shopDayEnd(toDay);

    const [
      sales,
      expenses,
      payments,
      creditSalesAll,
      chargesAll,
      paymentsAll,
      returns,
      kissan,
    ] = await Promise.all([
        this.prisma.sale.findMany({
          where: { date: { gte: from, lt: to } },
          include: { items: { select: { qty: true, price: true, costPrice: true } } },
        }),
        this.prisma.expense.findMany({
          where: { date: { gte: from, lt: to }, scope: 'SHOP' },
          // `date` graph ke liye — kharcha kis din ka tha
          select: { amount: true, method: true, bankAccountId: true, date: true },
        }),
        this.prisma.shopCustomerPayment.findMany({
          where: { date: { gte: from, lt: to } },
          select: { amount: true, method: true },
        }),
        /*
         * Kul udhaar abhi kitna baqi hai — arse se azad, aaj ki soorat-e-haal.
         *
         * Ye teen `aggregate` hain, `findMany` nahi. Pehle poori qatarein
         * utari jati thin sirf un ka jorh lagane ke liye — teen mahine par wo
         * hazaron rows banti hain, aur ye bojh saal ba saal barhta rehta hai
         * kyunki in par koi arsa lagta hi nahi. Jorh database khud laga deta
         * hai aur ek hindsa wapas bhejta hai.
         */
        /*
         * Bikri se kitna udhaar bana — har bill ka KHATE WALA hissa.
         *
         * Pehle yahan sirf poore udhaar wale bill gine jate the. Ab ek bill
         * ka aadha hissa khate par ja sakta hai, aur wo is jorh se bahar
         * reh jata — yani kul baqaya kam nazar aata.
         *
         * Ghatane se nikalta hai aur is liye har bill par chalta hai: cash
         * wale bill par `total` aur `cashPaid` barabar hain, so wo sifar
         * daalta hai.
         */
        this.prisma.sale.aggregate({
          _sum: { total: true, cashPaid: true, onlinePaid: true },
        }),
        this.prisma.shopCustomerCharge.aggregate({ _sum: { amount: true } }),
        this.prisma.shopCustomerPayment.aggregate({ _sum: { amount: true } }),
        this.prisma.saleReturn.findMany({
          where: { date: { gte: from, lt: to } },
          include: {
            items: { select: { qty: true, price: true, costPrice: true } },
            /*
             * Bill ke hissay — wapasi usi tanasub se ghatti hai.
             *
             * Do khanon ki aur bhi zarurat hai: udhaar ka munafa DO khaton
             * mein baanta jata hai (dukaan ka apna customer, aur commission
             * shop ka grower), aur wapasi bhi usi khate se ghatni chahiye jis
             * par bill chadha tha.
             */
            sale: {
              select: {
                total: true,
                cashPaid: true,
                onlinePaid: true,
                customerId: true,
                shopCustomerId: true,
              },
            },
          },
        }),
        /*
         * Kissan card par kamayi hui fee.
         *
         * Ye MAAL ka munafa nahi: na maal gaya, na koi laagat lagi. Isi liye
         * `grossProfit` mein nahi jurhti — us mein daal dete to maal ka munafa
         * asal se zyada nazar aata aur "kitne per kamaya" ka jawab ghalat ho
         * jata. Apni alag lakeer par rehti hai, aur net mein jurhti hai kyunki
         * kamayi to kamayi hai.
         */
        this.prisma.kissanWithdrawal.aggregate({
          where: { date: { gte: from, lt: to } },
          _sum: { fee: true, amount: true, bankFee: true, payable: true },
          _count: true,
        }),
      ]);

    // Munafa ek hi jagah se — dekhein `marginOf` (riayat us mein shaamil hai)
    const grossOf = (rows: typeof sales) => marginSum(rows);
    const totalOf = (rows: typeof sales) =>
      r2(rows.reduce((a, s) => a + s.total, 0));

    /*
     * Wapasi do alag sawalon ka jawab deti hai, aur dono ka hisaab alag hai:
     *
     *  - Bikri aur munafa kis khaate se ghatein? ASAL BILL ke tareeqe se.
     *    Cash par bika tha to cash ki bikri ghategi, chahe paisa online wapas
     *    kiya gaya ho.
     *  - Golak ya online se paisa kahan se nikla? WAPASI ke tareeqe se.
     *
     * Ye do cheezen mila dene se hi hisaab bigarta hai.
     */
    /*
     * Ab ek bill teenon khaanon mein ho sakta hai.
     *
     * Pehle har bill poora ek khane ka tha, is liye chhanti kaafi thi. Ab
     * 1,000 ka bill jis mein 500 cash aur 500 bank aaya, dono khaanon mein
     * AADHA jata hai — bikri bhi aur munafa bhi. Yehi tanasub hai.
     */
    /**
     * Kisi ek raaste ka hisaab — aur chaho to sirf un billon ka jo chhanni se
     * guzrein.
     *
     * Chhanni is liye chahiye ke UDHAAR ka munafa do khaton mein baanta jata
     * hai: dukaan ka apna customer, aur commission shop ka grower. Dono ka
     * hisaab bilkul alag rehta hai aur "udhaar" ek hindsa dekh kar ye sawal
     * kabhi hal nahi hota ke wo munafa kis taraf se aaya.
     */
    type SaleRow = (typeof sales)[number];
    const legOf = (p: SalePayment, pick?: (s: SaleRow) => boolean) => {
      const keep = pick ?? (() => true);
      /*
       * Wapasi bhi usi chhanni se guzarti hai.
       *
       * Warna dukaan ke customer ka lauta hua maal grower ke khate se bhi
       * ghat-ta, aur dono hindse ghalat nikalte.
       */
      const mine = returns.filter((x) =>
        keep(x.sale as unknown as SaleRow),
      );
      const w = (x: (typeof returns)[number]) => saleShare(x.sale, p);
      const back = {
        total: r2(mine.reduce((a, x) => a + x.total * w(x), 0)),
        profit: r2(mine.reduce((a, x) => a + marginOf(x) * w(x), 0)),
      };
      const rows = sales.filter(keep);
      return {
        sales: r2(rows.reduce((a, s) => a + salePart(s, p), 0) - back.total),
        profit: r2(
          rows.reduce((a, s) => a + marginOf(s) * saleShare(s, p), 0) -
            back.profit,
        ),
        // Bill ki ginti — jis bill ka is raaste se ek rupya bhi aaya ho
        bills: rows.filter((s) => salePart(s, p) > 0).length,
        returned: back.total,
      };
    };
    const leg = (p: SalePayment) => legOf(p);

    const cash = leg(SalePayment.CASH);
    const online = leg(SalePayment.ONLINE);
    const credit = leg(SalePayment.CREDIT);

    /*
     * Udhaar ke DO khate.
     *
     * Dukaan ke apne customer aur commission shop ke grower — dono par udhaar
     * chalta hai, magar un ka hisaab alag jagah rehta hai. Ek hi "Credit
     * Khata" ka hindsa dekh kar ye sawal kabhi hal nahi hota ke wo munafa kis
     * taraf se aaya, aur wohi sawal mahine ke aakhir mein sab se pehle uthta
     * hai.
     *
     * Teesri soorat bhi hai: bina khate wala khareedar. Us par udhaar ho hi
     * nahi sakta, is liye us ka hissa hamesha sifar hai — aur wo yahan gina
     * hi nahi jata.
     */
    const creditBooks = {
      shop: legOf(SalePayment.CREDIT, (s) => !!s.shopCustomerId),
      commission: legOf(SalePayment.CREDIT, (s) => !!s.customerId),
    };

    const grossProfit = r2(cash.profit + online.profit + credit.profit);
    // Kissan card ki kamayi — maal ke munafe se alag, magar kamayi hai
    const cardFees = r2(kissan._sum.fee ?? 0);
    const expense = r2(expenses.reduce((a, e) => a + e.amount, 0));
    // Kharcha kahan se gaya — golak se ya online se
    const expenseBy = (m: SalePayment) =>
      r2(expenses.filter((e) => e.method === m).reduce((a, e) => a + e.amount, 0));
    const net = r2(grossProfit + cardFees - expense);

    /*
     * Arse ka har din alag alag — graph ke liye.
     *
     * Upar wale hindse poore arse ka jorh batate hain. Un se ye pata nahi
     * chalta ke munafa kis din bana aur kis din kharch ho gaya — aur mahine ke
     * aakhir mein sawal aksar yehi hota hai.
     *
     * Wohi qatarein istemal hoti hain jo pehle utar chuki hain; koi nayi query
     * nahi. Wapasi usi din se ghatti hai jis din wapas hui.
     */
    const dayKeys: string[] = [];
    for (
      let t = shopDayStart(fromDay);
      +t <= +shopDayStart(toDay);
      t = new Date(+t + 86_400_000)
    ) {
      dayKeys.push(shopToday(t));
      // Bahut lamba arsa graph mein waise bhi nahi parha jata
      if (dayKeys.length >= 120) break;
    }
    const blank = () => ({ sales: 0, gross: 0, expenses: 0, bills: 0 });
    const dayMap = new Map(dayKeys.map((k) => [k, blank()]));
    for (const s of sales) {
      const b = dayMap.get(shopToday(s.date));
      if (!b) continue;
      b.sales += s.total;
      b.gross += marginOf(s);
      b.bills += 1;
    }
    for (const x of returns) {
      const b = dayMap.get(shopToday(x.date));
      if (!b) continue;
      b.sales -= x.total;
      b.gross -= marginOf(x);
    }
    for (const e of expenses) {
      const b = dayMap.get(shopToday(e.date));
      if (b) b.expenses += e.amount;
    }
    const days = dayKeys.map((k) => {
      const b = dayMap.get(k)!;
      return {
        day: k,
        // Naam tareekh ke hindson se — shuru hone wale LAMHE se nahi. Wajah
        // `shopDayLabel` par likhi hai: wo lamha pichhli UTC tareekh par para
        // hota hai aur har naam ek din peeche chala jata tha.
        label: shopDayLabel(k),
        sales: r2(b.sales),
        gross: r2(b.gross),
        expenses: r2(b.expenses),
        net: r2(b.gross - b.expenses),
        bills: b.bills,
      };
    });

    // Wapasi mein paisa kis raaste se nikla — golak ya online
    const refundBy = (m: SalePayment) =>
      r2(returns.filter((x) => x.refund === m).reduce((a, x) => a + x.total, 0));

    /*
     * WASOOLI — `RecoveryService` se, yahan ginn kar nahi.
     *
     * Purana hisaab yahin likha hua tha aur do tarah se ghalat tha:
     *
     *  - "Online" mein wo raqam bhi aa jati thi jo hamare haath se guzri hi
     *    nahi: khareedar ne hamari taraf se seedha supplier ko bhej di, ya us
     *    ka maal us ke apne denday se kat gaya. Screen us ke bilkul upar likhti
     *    hai "the money that has actually come in" — aur wo lakeer jhoot ban
     *    jati thi. Live record par ye farq saat din mein Rs 4,56,950 ka tha.
     *
     *  - Commission shop ke grower ki wasooli is mein aati hi nahi thi: ye
     *    sirf dukaan ke apne khareedaron ki adaigi ginta tha.
     *
     * Ab wohi hisaab chalta hai jo wasooli ke khane par aur dukaan band karne
     * wale paigham par chalta hai — teen jagah ek hindsa, kyunki wo hai hi EK.
     */
    const recovered = await this.recovery.totalsBetween(from, to);

    // Aaj ki tareekh tak kul udhaar baqi — bikri + baad mein daale gaye
    // charge, manha jo wasool ho chuka
    const outstanding = r2(
      (creditSalesAll._sum.total ?? 0) -
        (creditSalesAll._sum.cashPaid ?? 0) -
        (creditSalesAll._sum.onlinePaid ?? 0) +
        (chargesAll._sum.amount ?? 0) -
        (paymentsAll._sum.amount ?? 0),
    );

    /*
     * Har tareeqe ka apna nafa.
     *
     * Kharcha jahan se gaya wahin se katna chahiye: golak ka kharcha cash ke
     * munafe se, aur bank ka kharcha online ke munafe se. Pehle dono ek hi
     * jagah manha hote the, is liye ye pata nahi chalta tha ke cash apne aap
     * mein faida de raha hai ya nahi.
     *
     * Credit Khata par kharcha nahi lagta — us ka paisa abhi aaya hi nahi,
     * aur jab aata hai to cash ya online mein aata hai.
     */
    /*
     * Kharcha pehle munafa khata hai, phir asal maal ka paisa.
     *
     * Farz karen cash ka munafa 3,000 hai aur cash kharcha 4,000. "Net −1,000"
     * likhna theek to hai magar dukaandar ke kaam ka nahi — us ke liye asal
     * baat ye hai ke aaj ka poora munafa kharch ho gaya AUR 1,000 us paisay
     * mein se bhi gaya jo maal dobara bharne ke liye tha.
     *
     * Is liye do hindse alag rakhe hain: munafe mein se kitna gaya, aur bikri
     * ke asal paisay mein se kitna. Net sifar par ruk jata hai — us se neeche
     * jo hai wo munafa nahi, poonji hai.
     *
     * Ye hisaab chhupata kuch nahi: net + jo bikri se gaya = wohi purana
     * (munafa manha kharcha).
     */
    const withNet = (leg: typeof cash, spent: number) => {
      const fromProfit = r2(Math.min(spent, Math.max(0, leg.profit)));
      const fromSales = r2(Math.max(0, spent - Math.max(0, leg.profit)));
      return {
        ...leg,
        expenses: spent,
        /** Kharche mein se jitna munafe se gaya */
        fromProfit,
        /** Aur jitna bikri ke asal paisay mein se — poonji khaa gayi */
        fromSales,
        net: r2(Math.max(0, leg.profit - spent)),
      };
    };

    // Online kharcha kis kis account se gaya — "online" ek jagah nahi, kai
    // account hain, aur kaam ka sawal yehi hota hai ke kis mein se gaya
    const onlineExpenseBanks = await (async () => {
      const rows = expenses.filter(
        (e) => e.method === SalePayment.ONLINE && e.bankAccountId,
      );
      if (!rows.length) return [] as { name: string; amount: number }[];
      const names = await this.bankNamesFor(rows.map((e) => e.bankAccountId));
      const by = new Map<string, number>();
      for (const e of rows) {
        const key = names.get(e.bankAccountId!) ?? 'Not recorded';
        by.set(key, r2((by.get(key) ?? 0) + e.amount));
      }
      return [...by.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount);
    })();

    return {
      from: fromDay,
      to: toDay,
      ...(() => {
        const c = withNet(cash, expenseBy(SalePayment.CASH));
        const o = withNet(online, expenseBy(SalePayment.ONLINE));
        const k = withNet(credit, 0);
        return {
          cash: c,
          online: o,
          credit: k,
          // Teenon ka jorh — neeche ke bare hindse isi se bante hain
          netKept: r2(c.net + o.net + k.net),
          fromSales: r2(c.fromSales + o.fromSales + k.fromSales),
        };
      })(),
      bills: sales.length,
      days,
      totalSales: r2(cash.sales + online.sales + credit.sales),
      /**
       * Udhaar ka munafa — kis khate se.
       *
       * Dono ka jorh `credit` ke barabar hota hai (bina khate wale khareedar
       * par udhaar ho hi nahi sakta).
       */
      creditBooks,
      grossProfit,
      /**
       * Kissan card — apni alag lakeer.
       *
       * `fee` hamari kamayi hai. `bankFee` bank ne rakha, wo hamare paas se
       * nahi gaya (bank apna kaat kar baqi bhejta hai) magar screen par likha
       * hona chahiye: kissan se kaata gaya poora hindsa wohi banata hai.
       */
      kissan: {
        count: kissan._count,
        amount: r2(kissan._sum.amount ?? 0),
        bankFee: r2(kissan._sum.bankFee ?? 0),
        fee: cardFees,
        /** Kissanon ka kul haq — is arse mein bana hua */
        payable: r2(kissan._sum.payable ?? 0),
      },
      expenses: expense,
      expensesCash: expenseBy(SalePayment.CASH),
      expensesOnline: expenseBy(SalePayment.ONLINE),
      onlineExpenseBanks,
      net,
      // Is arse mein udhaar walon se kitna paisa wapas aaya — dono khaton se
      recovered,
      // Aaj tak ka kul udhaar jo abhi aana hai (arse se azad)
      outstanding,
      // Wapas aaya hua maal — upar wali bikri aur munafa pehle hi is ke baad ke hain
      returns: {
        total: r2(returns.reduce((a, x) => a + x.total, 0)),
        count: returns.length,
        cash: refundBy(SalePayment.CASH),
        online: refundBy(SalePayment.ONLINE),
        khata: refundBy(SalePayment.CREDIT),
      },
    };
  }
}
