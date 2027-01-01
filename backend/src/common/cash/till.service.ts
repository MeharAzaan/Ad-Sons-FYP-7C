import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KHATA_MONEY_OUT } from '../khata/kinds';

// Paise do hindson tak — wohi qaida jo baqi hisaab mein hai.
const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Do raqmein ek hi hain ya nahi.
 *
 * Seedha `===` yahan kaam nahi deta: ye hindse jorh kar bante hain aur
 * computer ke ginne mein paisay ka hazarwan hissa idhar udhar reh jata hai.
 * Us farq par qatar "theek" karte rehna bekaar ka kaam hai.
 */
const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

/**
 * Band ho chuke kitne dinon ka golak dobara ginn kar dekha jaye.
 *
 * Do hafte kaafi hain: ghalat entry usi hafte pakri jati hai jab hisaab
 * milaya jata hai. Is se purani cheez badalni ho to wo haath se theek karni
 * paregi — aur honi bhi chahiye, kyunki itna purana hindsa badalna koi aam
 * baat nahi.
 */
const RECHAIN_DAYS = 14;

/** Dobara ginne ke darmiyan kam se kam itna waqfa. */
const SETTLE_GAP_MS = 10_000;

/**
 * Is se barhi durusti khud nahi hoti — likh kar chhor di jati hai.
 *
 * Ghalat entry mitne par farq utna hi hota hai jitni wo entry thi. Paanch
 * laakh se upar ka farq kisi aur kharabi ka pata deta hai, aur us par khud
 * faisla karna theek nahi.
 */
const BIG_FIX = 500_000;

/**
 * Golak — ek hi jagah, ek hi hisaab.
 *
 * Pehle ye formula chaar jagah alag alag likha hua tha (POS ka session, POS ki
 * sales screen, Expenses, aur Overview). Har jagah usi tarah shuru hua tha,
 * aur waqt ke sath alag ho gaya: Overview mein wapasi ka cash ghatana reh
 * gaya, aur chaaron mein khareed ka cash — jo dukaan ki daraz se hi nikalta
 * hai. Nateeja ye tha ke maal cash mein khareedne par golak ka hindsa waisa
 * ka waisa rehta tha, halanke paisa daraz se ja chuka hota tha.
 *
 * Ek hi jagah rakhne ki asal wajah yehi hai: agli dafa koi nayi kism ka lenden
 * bane, to usay yahan jorhna parega — aur wo khud ba khud chaaron safhon par
 * theek ho jayega. Alag alag likhe hue formule dobara alag ho jate hain.
 */

/** Golak par asar dalne wali har raqam — sab musbat hindse. */
export interface TillParts {
  /** Cash mein bikri — daraz mein aayi */
  cashSales: number;
  /**
   * Shop customer ne cash mein jo wasooli di — daraz mein aayi.
   *
   * Ye khana yahan pehle THA HI NAHI, aur us ki wajah se paisa ginti se bahar
   * reh jata tha. Customer counter par cash de kar chala jata, daraz bhari
   * hoti, magar screen par golak ka hindsa waisa ka waisa rehta.
   *
   * Sab se bura hissa ye tha ke Daily Sales Report ka chalta hua khata is
   * wasooli ko GINTA hai. Yani do hindse chal rahe the: report kuch aur
   * kehti thi aur POS kuch aur — aur donon apni jagah bharpoor lagte the.
   * Farq utna hi tha jitni cash wasooli hui ho.
   *
   * Aur ye sirf dekhne ka masla nahi tha: dukaan band karte waqt jo hindsa
   * mehfooz hota hai wo bhi isi formule se banta hai, aur wohi agli subah ka
   * opening ban jata hai. Yani har raat wo paisa hisaab se nikal jata aur
   * dobara kabhi wapas na aata.
   */
  shopCustomerCash: number;
  /**
   * CEO ne Credit Khata ki adaigi mein jo cash diya — daraz mein aaya.
   *
   * Commission Shop ke customers udhaar par maal Traders se lete hain. Un ka
   * paisa customer khud Traders ko nahi deta: CEO sab se wasool karta hai aur
   * phir dukaan ko cash deta hai. Wo cash daraz mein aata hai.
   *
   * `ShopPayment` sirf CEO hi bana sakta hai (controller par Role.CEO ki rok
   * hai), is liye har qatar wohi adaigi hai — koi aur soorat nahi.
   *
   * Ye khana pehle tha hi nahi: CEO paisa deta tha, daraz bharti thi, magar
   * ginti wahin khari rehti. Aur raat ko band karte waqt wohi kam hindsa
   * mehfooz ho kar agli subah ka opening ban jata tha.
   */
  shopPaymentCash: number;
  /**
   * Grower se naqdi mein aayi adaigi — daraz mein aayi.
   *
   * Commission shop ka customer counter par paisa de kar jata hai, aur wo
   * paisa usi daraz mein jata hai jahan dukaan ka cash. Fasal is se alag
   * cheez hai: wahan maal aata hai, paisa nahi.
   *
   * Naqdi ke ilawa us ki adaigi yahan nahi aati — wo kisi account mein girti
   * hai aur us ki apni `BankEntry` banti hai.
   */
  growerCash: number;
  /**
   * Paisa badalne par jo cash daraz mein AAYA.
   *
   * Customer cash de kar jata hai aur hum us ke account mein bhej dete hain.
   * Cash daraz mein aata hai, aur utna hi paisa hamare bank se nikalta hai.
   */
  exchangeCashIn: number;
  /**
   * Paisa badalne par jo cash daraz se GAYA.
   *
   * Customer hamare account mein bhejta hai aur hum usay cash de dete hain.
   * Bank bharta hai, daraz se cash nikalta hai.
   */
  exchangeCashOut: number;
  /**
   * Shop customer ke liye jo cash dukaan ne KHARCH kiya — daraz se gaya.
   *
   * Aam soorat rickshaw ka karaya hai: maal customer tak pohnchane ka kiraya
   * dukaan deti hai, aur wo us ke khate par bhi charhta hai. Do baatein ek
   * saath hoti hain — customer ka baqaya barhta hai, AUR daraz se paisa
   * nikalta hai.
   *
   * Sirf wo charge jin par `paidOut` likha hai. Purana baqaya (software se
   * pehle ka hisaab) yahan nahi aata: us par paisa aaj nikla hi nahi, aur
   * usay ginne se purana hisaab aaj ke golak se kat jata.
   */
  shopCustomerSpend: number;
  /**
   * Kissan ke card par jo cash daraz se diya gaya.
   *
   * Kissan card le kar aata hai, hum machine se paisa nikaal kar usay cash
   * de dete hain. Wo cash DARAZ se jata hai — aur us ke badle raqam hamare
   * bank account mein aati hai, daraz mein nahi.
   *
   * Yani daraz par ye ek tarfa hai: sirf nikasi. Bank ki taraf wali aamdani
   * `BankEntry` mein apni jagah hai aur golak se us ka koi taluq nahi.
   */
  kissanCashOut: number;
  /** Cash mein wapasi — daraz se gayi */
  cashRefunds: number;
  /** Cash mein kharche */
  expensesCash: number;
  /** Credit Khata se cash mein diya gaya */
  khataCashOut: number;
  /** Maal khareedne par cash mein di gayi raqam */
  purchasesCash: number;
  /** Supplier ko cash mein di gayi adaigi */
  supplierCash: number;
}

const ZERO: TillParts = {
  cashSales: 0,
  shopCustomerCash: 0,
  shopPaymentCash: 0,
  growerCash: 0,
  exchangeCashIn: 0,
  exchangeCashOut: 0,
  shopCustomerSpend: 0,
  kissanCashOut: 0,
  cashRefunds: 0,
  expensesCash: 0,
  khataCashOut: 0,
  purchasesCash: 0,
  supplierCash: 0,
};

/**
 * Daraz mein kitna hona chahiye.
 *
 * Subah ka cash, jama jo cash aaya, manha jo cash gaya. Bas.
 */
export function tillCash(openingCash: number, p: Partial<TillParts>): number {
  const x = { ...ZERO, ...p };
  return r2(
    openingCash +
      x.cashSales +
      x.shopCustomerCash +
      x.shopPaymentCash +
      x.growerCash +
      x.exchangeCashIn -
      x.exchangeCashOut -
      x.shopCustomerSpend -
      x.kissanCashOut -
      x.cashRefunds -
      x.expensesCash -
      x.khataCashOut -
      x.purchasesCash -
      x.supplierCash,
  );
}

@Injectable()
export class TillService {
  private readonly log = new Logger('Till');

  /** Pichli dafa kab dobara gina — do ginti ke beech waqfa rakhne ke liye. */
  private lastSettle = 0;
  /**
   * Pichli dafa is arse ka jorh kya nikla tha.
   *
   * `null` yani abhi kuch pata nahi (server abhi chala hai, ya pichli dafa
   * masla hua tha) — us soorat mein agli dafa poora hisaab chalta hai.
   */
  private lastNet: number | null = null;

  constructor(private prisma: PrismaService) {}

  /**
   * DARAZ SE PAISA SIRF KHULI DUKAAN PAR HIL SAKTA HAI.
   *
   * Band karte waqt golak ka hindsa EK DAFA likh diya jata hai
   * (`ShopSession.closingCash`), aur agli subah wohi utha liya jata hai. Band
   * dukaan par likhi gayi cash entry us mehfooz hindse tak pohanchti hi nahi:
   * report mein nazar aati rehti hai aur golak us se hilta nahi.
   *
   * Do dafa yehi hua — 2 October ko 550 (Food aur Labour), 3 October ko 900
   * (Food aur Shapar). Dono dafa dukaan band hone ke baad kharcha likha gaya.
   * Hindsa dono taraf bharpoor lagta hai, bas aapas mein nahi milta, aur farq
   * agle din ke opening ke zariye aage barhta chala jata hai.
   *
   * WAQT SE POOCHHA JATA HAI, "ABHI" SE NAHI. Offline bani hui entry us waqt
   * likhi gayi thi jab dukaan khuli thi; upload baad mein hota hai aur tab
   * tak dukaan band ho chuki hoti hai. "Abhi khuli hai?" poochhne se wo jaiz
   * kaam rad ho jata.
   *
   * Ye yahan hai, kisi ek module mein nahi: golak ka hisaab bhi yahin banta
   * hai. Jo cheez us hisaab mein jurhti hai, us ki rok bhi isi jagah honi
   * chahiye — warna nayi kism ka lenden bante waqt rok lagana bhool jana
   * aasan hai, aur wo bhoolna chup chaap guzar jata hai.
   */
  async requireOpenAt(when: Date, what = 'add this') {
    /*
     * DO BUSINESSES WALI WEB MEIN SESSION KHOLNE WALA POS NAHI HAI.
     *
     * Pehle ye rok is liye thi ke band dukaan par likhi cash entry golak ke
     * mehfooz hindse tak nahi pohanchti thi. Ab dukaan kholne/band karne
     * wala nizam hi nahi raha — website hi dukaan hai, aur har cash entry
     * yahin se hoti hai. Rok rakhi jati to kharcha, Kissan adaigi, khata
     * entry — sab hamesha ke liye band ho jate, kyunki khula session kabhi
     * banta hi nahi. Is liye ye jaanch ab kuch nahi rokti; golak ka hisaab
     * (`parts`/`tillCash`) waisa hi chalta hai.
     */
    void when;
    void what;
    return null;
  }

  /**
   * Khareed par jo cash daraz se nikla — maal ki khareed aur supplier ki
   * adaigi, dono.
   *
   * `StockEntry.paidNow` liya jata hai, `totalCost` nahi: udhaar par maal
   * lete waqt us waqt sirf utna paisa nikalta hai jitna diya gaya, baqi
   * supplier ke khate par chala jata hai.
   *
   * `viaShopCustomerId` wali adaigi jaan boojh kar bahar hai — wo paisa kisi
   * shop customer ne hamari taraf se apne paas se di hoti hai. Supplier ka
   * denda utna hi kam hota hai, magar hamari daraz se ek rupya nahi jata.
   * (Aisi adaigi hamesha ONLINE likhi jati hai, is liye `method` wali shart
   * pehle hi usay nikal deti hai — magar shart yahan saaf likhi hai, taake kal
   * koi cash wali soorat bane to hisaab khud ba khud theek rahe.)
   */
  async parts(window: { gte: Date; lt?: Date; lte?: Date }): Promise<{
    purchasesCash: number;
    supplierCash: number;
    shopCustomerCash: number;
    shopPaymentCash: number;
    growerCash: number;
    exchangeCashIn: number;
    exchangeCashOut: number;
    shopCustomerSpend: number;
    kissanCashOut: number;
  }> {
    const [stock, supplier, received, ceo, grower, swap, spend, kissan] = await Promise.all([
      this.prisma.stockEntry.findMany({
        where: { date: window, payment: 'CASH' },
        select: { paidNow: true },
      }),
      this.prisma.supplierPayment.findMany({
        where: { date: window, method: 'CASH', viaShopCustomerId: null },
        select: { amount: true },
      }),
      /*
       * Shop customer se cash mein aayi wasooli — daraz mein aayi.
       *
       * Ye poore hisaab se GHAYAB thi. Customer counter par cash de kar chala
       * jata, daraz bhari hoti, magar golak ka hindsa waisa ka waisa rehta.
       * Aur raat ko band karte waqt wohi kam hindsa mehfooz ho kar agli subah
       * ka opening ban jata — yani wo paisa hamesha ke liye hisaab se nikal
       * jata tha.
       */
      this.prisma.shopCustomerPayment.findMany({
        where: { date: window, method: 'CASH' },
        select: { amount: true },
      }),
      /*
       * CEO ki Credit Khata wali adaigi — sab cash.
       *
       * Is par `method` ka khana hai hi nahi, aur zarurat bhi nahi: Commission
       * Shop ka koi bank account nahi hai. Wahan fasal aati hai, CEO ke paas
       * jati hai, aur CEO cash mein deta hai.
       */
      this.prisma.shopPayment.findMany({
        where: { date: window },
        select: { amount: true },
      }),
      /*
       * Grower se naqdi mein aayi adaigi — daraz mein aayi.
       *
       * Commission shop ka customer counter par paisa de kar jata hai, aur wo
       * paisa usi daraz mein jata hai jahan dukaan ka cash. Fasal is se alag
       * cheez hai: wahan maal aata hai, paisa nahi (`Crop`).
       *
       * Naqdi ke ilawa yahan kuch nahi: wo paisa kisi account mein girta hai
       * aur us ki apni `BankEntry` banti hai — daraz se us ka koi taluq nahi.
       */
      this.prisma.payment.findMany({
        where: { date: window, method: 'CASH' },
        select: { amount: true },
      }),
      /*
       * Paisa badalna — dono rukh ek hi query mein.
       *
       * Do alag query likhne se ek kism ka chhoot jana aasan ho jata, aur us
       * ka farq seedha golak par parta — aur wahan wo aisa nazar aata jaise
       * paisa kahin gum ho gaya ho.
       */
      this.prisma.moneyExchange.findMany({
        where: { date: window },
        select: { kind: true, amount: true },
      }),
      /*
       * Shop customer ke liye cash mein kiya gaya kharcha — jaise karaya.
       *
       * `paidOut` sirf un qatarein par likha hota hai jin par dukaan ne waqai
       * paisa nikala. Purana baqaya us se bahar rehta hai.
       */
      this.prisma.shopCustomerCharge.findMany({
        where: { date: window, paidOut: { gt: 0 }, method: 'CASH' },
        select: { paidOut: true },
      }),
      /*
       * Kissan ke card par jo DARAZ se gaya.
       *
       * CASH aur GOODS dono. Maal wale par bill alag se cash ka banta hai,
       * is liye daraz par asar wohi hai jo cash dene par hota — utna aaya,
       * utna gaya. Hisaab ke lihaz se dono bilkul ek cheez hain; farq sirf
       * naam ka hai.
       *
       * ONLINE apni `BankEntry` rakhti hai aur daraz se us ka koi taluq
       * nahi. ACCOUNT par paisa kahin jata hi nahi — sirf khata halka hota
       * hai.
       *
       * Waqt adaigi ka liya jata hai, withdrawal ka nahi: kal ka bacha hua
       * paisa aaj diya jaye to wo AAJ daraz se nikalta hai.
       */
      this.prisma.kissanPayout.findMany({
        where: { date: window, kind: { in: ['CASH', 'GOODS'] } },
        select: { amount: true },
      }),
    ]);
    return {
      purchasesCash: r2(stock.reduce((a, x) => a + x.paidNow, 0)),
      supplierCash: r2(supplier.reduce((a, x) => a + x.amount, 0)),
      shopCustomerCash: r2(received.reduce((a, x) => a + x.amount, 0)),
      shopPaymentCash: r2(ceo.reduce((a, x) => a + x.amount, 0)),
      growerCash: r2(grower.reduce((a, x) => a + x.amount, 0)),
      exchangeCashIn: r2(swap.filter((x) => x.kind === 'CASH_IN').reduce((a, x) => a + x.amount, 0)),
      shopCustomerSpend: r2(spend.reduce((a, x) => a + x.paidOut, 0)),
      kissanCashOut: r2(kissan.reduce((a, x) => a + x.amount, 0)),
      exchangeCashOut: r2(swap.filter((x) => x.kind === 'CASH_OUT').reduce((a, x) => a + x.amount, 0)),
    };
  }

  /* ------------------------- zanjeer dobara ginna ------------------------- */

  /**
   * Ek session ke arse ka POORA golak — har wo hindsa jo daraz hilata hai.
   *
   * `parts()` un qataron ka hisaab deti hai jin par sirf tareekh hoti hai.
   * Yahan us ke saath wo chaar aur jurhte hain jo bikri se bandhe hain:
   * cash bikri, cash wapasi, cash kharcha, aur Credit Khata se nikla cash.
   *
   * Bikri `sessionId` se li jati hai, tareekh se nahi — bill usi session ka
   * hota hai jis mein wo bana, chahe uska waqt kuch bhi ho.
   */
  async fullParts(
    s: { id: string; openedAt: Date },
    until: Date,
  ): Promise<TillParts> {
    const window = { gte: s.openedAt, lte: until };

    const [dated, sales, refunds, spent, khata] = await Promise.all([
      this.parts(window),
      // `cashPaid` hi wo paisa hai jo bill par daraz mein aaya — aadhe cash
      // aadhe online wale bill par bhi sirf yehi hissa
      this.prisma.sale.aggregate({
        where: { sessionId: s.id },
        _sum: { cashPaid: true },
      }),
      this.prisma.saleReturn.aggregate({
        where: { date: window, refund: 'CASH' },
        _sum: { total: true },
      }),
      this.prisma.expense.aggregate({
        where: { date: window, scope: 'SHOP', method: 'CASH' },
        _sum: { amount: true },
      }),
      this.prisma.shopPurchase.aggregate({
        where: { date: window, itemK: { in: [...KHATA_MONEY_OUT] }, method: 'CASH' },
        _sum: { amount: true },
      }),
    ]);

    return {
      ...dated,
      cashSales: r2(sales._sum.cashPaid ?? 0),
      cashRefunds: r2(refunds._sum.total ?? 0),
      expensesCash: r2(spent._sum.amount ?? 0),
      khataCashOut: r2(khata._sum.amount ?? 0),
    };
  }

  /**
   * BAND HO CHUKE DIN KA GOLAK DOBARA GINNA — AUR ZANJEER AAGE THEEK KARNA.
   *
   * Band karte waqt bacha hua cash EK DAFA likh diya jata hai
   * (`ShopSession.closingCash`) aur agli subah wohi utha liya jata hai. Ye
   * soch samajh kar rakha gaya tha: us din ka record us din ka sach rehna
   * chahiye.
   *
   * Magar us mein ek surakh tha. Band ho chuke din ki koi GHALAT entry mitai
   * jaye — jaise wo Kissan card wali paanch qatarein jo 28 October ko ghalti
   * se ban gayi thin — to data to theek ho jata tha, magar jama shuda hindsa
   * waisa ka waisa rehta. Paisa daraz mein wapas aata hi nahi tha, aur wo
   * farq agle din ke opening ke zariye aage chalta chala jata.
   *
   * Ab aisa nahi. Jab bhi kisi band din ka hisaab badle, us din ka bacha hua
   * cash dobara ginn liya jata hai, aur us ke baad ka har din apni jagah
   * sarak jata hai — aaj ke khule hue session samet.
   *
   * PURANA HISAAB KHUD NAHI BADLA JATA. Bikri, munafa, kharcha — sab wahi
   * rehte hain jo band karte waqt likhe gaye the. Sirf GOLAK dobara ginta
   * hai, kyunki wohi ek hindsa hai jo aage ki har subah tak jata hai.
   */
  async rechain(days = RECHAIN_DAYS): Promise<{ fixed: number; delta: number }> {
    const from = new Date(Date.now() - days * 864e5);
    const sessions = await this.prisma.shopSession.findMany({
      where: { OR: [{ closedAt: { gte: from } }, { closedAt: null }] },
      orderBy: { openedAt: 'asc' },
      select: {
        id: true, openedAt: true, closedAt: true,
        openingCash: true, openingCarried: true, closingCash: true,
      },
    });

    let fixed = 0;
    let delta = 0;
    /*
     * Pehle session ka opening jaisa hai waisa maana jata hai — wo is arse se
     * BAHAR ke kisi din se aaya hai, aur us din ko yahan chhera nahi ja raha.
     * `null` ka matlab hai "abhi koi bharosay wala hindsa haath mein nahi".
     */
    let carry: number | null = null;

    for (const s of sessions) {
      /*
       * JIS DIN KA GOLAK KABHI LIKHA HI NAHI GAYA, USAY CHHORA JATA HAI.
       *
       * Shuru ke kuch din aise hain jin par dono hindse sifar paray hain —
       * dukaan khuli aur band hui, magar us waqt ye hisaab rakha hi nahi ja
       * raha tha. Un par "dobara ginna" durusti nahi, andaza hai: 3 September
       * ka din dobara ginne par Rs 33 lakh ka hindsa de deta hai, kyunki us
       * arse ki har qatar us ke daayre mein aa jati hai.
       *
       * Aisi jagah zanjeer TOOT jati hai — aage ka din apne apna mehfooz
       * hindsa rakhta hai, kisi andaze par nahi chalta.
       */
      if (!s.openingCash && !s.closingCash && s.closedAt) {
        carry = null;
        continue;
      }

      let opening = s.openingCash;

      // Subah ka cash = pichli raat ka bacha hua. Sirf un dinon par jinhone
      // wo hindsa waqai uthaya tha — pehla din sifar se shuru hua tha.
      if (carry !== null && s.openingCarried && !same(opening, carry)) {
        delta += r2(carry - opening);
        opening = carry;
        await this.prisma.shopSession.update({
          where: { id: s.id },
          data: { openingCash: opening },
        });
        fixed += 1;
      }

      if (!s.closedAt) {
        // Khula hua din — us ka bacha hua cash abhi bana hi nahi, aur zanjeer
        // yahin khatam ho jati hai
        carry = null;
        continue;
      }

      const closing = tillCash(opening, await this.fullParts(s, s.closedAt));

      /*
       * BOHAT BARI DURUSTI CHUP CHAAP NAHI HOTI.
       *
       * Ek ghalat entry mitne par farq utna hi hota hai jitni wo entry thi —
       * hazaron mein, kabhi laakh do laakh. Us se barha hua farq kisi aur
       * cheez ki taraf ishara karta hai: koi aisa din jis ka hisaab shuru se
       * hi toota hua hai, ya koi session jo hafton khula reh gaya.
       *
       * Aise hindse par khud faisla karna theek nahi. Likh kar chhor diya
       * jata hai taake koi dekh kar faisla kare, aur zanjeer wahin rok di
       * jati hai — warna wo andaza aage har din par charh jata.
       */
      if (Math.abs(closing - s.closingCash) > BIG_FIX) {
        this.log.warn(
          `${s.openedAt.toISOString().slice(0, 10)} ka golak bohat alag nikla ` +
            `(mehfooz ${s.closingCash.toFixed(0)}, dobara gina ${closing.toFixed(0)}) — ` +
            'chhor diya, koi dekh kar theek kare',
        );
        carry = null;
        continue;
      }

      if (!same(closing, s.closingCash)) {
        await this.prisma.shopSession.update({
          where: { id: s.id },
          data: { closingCash: closing },
        });
        fixed += 1;
      }
      carry = closing;
    }

    if (fixed > 0) {
      this.log.log(
        `Golak dobara gina: ${fixed} qatar theek ki, farq ${delta.toFixed(2)}`,
      );
    }
    return { fixed, delta: r2(delta) };
  }

  /**
   * Zarurat par hi dobara ginna — har poll par nahi.
   *
   * Golak ka hindsa har chand second baad poochha jata hai (POS ki screen par
   * wo saamne likha rehta hai). Har dafa poora hisaab dobara ginna faltu bojh
   * hai: aam dinon mein kuch badla hi nahi hota.
   *
   * Is liye pehle ek SASTA sawal: is arse mein daraz se kul kitna paisa hila?
   * Wo jawab pichli dafa jaisa hi ho to kuch nahi badla, aur poora hisaab
   * chhora ja sakta hai. Badla ho — koi entry miti ho, koi nayi bani ho — to
   * hi zanjeer dobara chalti hai.
   */
  async settle(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.lastSettle < SETTLE_GAP_MS) return;
    this.lastSettle = now;

    try {
      const net = await this.windowNet(RECHAIN_DAYS);
      if (!force && this.lastNet !== null && same(net, this.lastNet)) return;
      await this.rechain();
      this.lastNet = net;
    } catch (e) {
      // Golak ka hindsa dikhana is par nahi ruk sakta — is liye sirf likh kar
      // aage. Agli dafa dobara koshish hogi.
      this.log.warn(`Golak dobara ginte waqt masla: ${String(e)}`);
      this.lastNet = null;
    }
  }

  /**
   * Is arse ke BAND HO CHUKE dinon mein daraz se kul kitna paisa hila.
   *
   * Ye sirf PEHCHAN ke liye hai, hisaab ke liye nahi: do dafa ek jaisa aaye
   * to beech mein kuch nahi badla.
   *
   * AAJ KA KHULA HUA DIN JAAN BOOJH KAR BAHAR HAI. Us mein to har bill par
   * hindsa badalta hai, aur usay ginne se ye sawal din bhar "haan badla hai"
   * kehta rehta — yani har das second baad poora hisaab dobara chalta, bina
   * kisi wajah ke. Jo cheez yahan dhoondi ja rahi hai wo ye hai: kya kisi
   * BAND ho chuke din mein haath laga?
   */
  private async windowNet(days: number): Promise<number> {
    const from = new Date(Date.now() - days * 864e5);
    const sessions = await this.prisma.shopSession.findMany({
      where: { closedAt: { gte: from } },
      orderBy: { openedAt: 'asc' },
      select: { id: true, openedAt: true, closedAt: true },
    });
    if (!sessions.length) return 0;

    // Sab se aakhir mein band hone wala — tarteeb khulne ke waqt se hai, aur
    // zaroori nahi ke jo baad mein khula wo baad mein band bhi hua ho
    const last = sessions.reduce(
      (a, s) => (s.closedAt && s.closedAt > a ? s.closedAt : a),
      sessions[0].openedAt,
    );
    const window = { gte: sessions[0].openedAt, lte: last };
    const [dated, sales, refunds, spent, khata] = await Promise.all([
      this.parts(window),
      this.prisma.sale.aggregate({
        where: { sessionId: { in: sessions.map((s) => s.id) } },
        _sum: { cashPaid: true },
      }),
      this.prisma.saleReturn.aggregate({
        where: { date: window, refund: 'CASH' },
        _sum: { total: true },
      }),
      this.prisma.expense.aggregate({
        where: { date: window, scope: 'SHOP', method: 'CASH' },
        _sum: { amount: true },
      }),
      this.prisma.shopPurchase.aggregate({
        where: { date: window, itemK: { in: [...KHATA_MONEY_OUT] }, method: 'CASH' },
        _sum: { amount: true },
      }),
    ]);

    return tillCash(0, {
      ...dated,
      cashSales: r2(sales._sum.cashPaid ?? 0),
      cashRefunds: r2(refunds._sum.total ?? 0),
      expensesCash: r2(spent._sum.amount ?? 0),
      khataCashOut: r2(khata._sum.amount ?? 0),
    });
  }
}
