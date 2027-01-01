import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  BankDirection,
  KissanPayoutKind,
  Prisma,
  SalePayment,
  TxKind,
} from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { RecycleBinService } from '../recycle-bin/recycle-bin.service';
import { BanksService } from '../banks/banks.service';
import { money } from '../common/util/format';
import {
  isYmd,
  shopDayEnd,
  shopDayStart,
  shopTimeText,
  shopToday,
} from '../common/util/shop-day';
import { CustomersService } from '../customers/customers.service';
import { CounterService } from '../common/counter/counter.service';
import { TillService } from '../common/cash/till.service';
import { CreateWithdrawalDto, PayoutDto, UpdateCardDto } from './dto/kissan.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Kissan card — card se paisa nikaal kar ada karna.
 *
 * Counter par soorat ye hoti hai: kissan apna card le kar aata hai aur kehta
 * hai "is mein se paise nikaal do". Hum apni machine se nikaalte hain, us par
 * apni fee rakhte hain, aur baqi us ka haq ban jata hai.
 *
 * ------------------------------------------------------------------
 * DO FEE LAGTI HAIN, AUR DONO KISSAN HI BHUGATTA HAI
 *
 *   10,000 card se — bank ka 2%, hamara 2.5%
 *
 *     bank ne apna rakha           −  200   ← ye paisa hamein milta hi nahi
 *     hamare account mein aaye       9,800
 *     hum ne apna rakha            −  250
 *     ───────────────────────────────────
 *     KISSAN KA HAQ                  9,550
 *     hamara munafa                    250
 *
 * Bank ki fee ki koi entry nahi banti, aur ye jaan boojh kar hai: wo paisa
 * hamare paas se nahi jata — bank apna kaat kar BAQI bhejta hai. Us ki entry
 * banate to pehle 10,000 andar likhne parte aur phir 200 bahar, halanke 200
 * kabhi hamare account mein aaye hi nahi.
 *
 * ------------------------------------------------------------------
 * HAQ EK HAI, ADAIGIYAN KAI
 *
 * Zaroori nahi ke poora haq usi waqt ada ho. Har adaigi apni qatar banati hai
 * (`KissanPayout`), aur wo chaar shakloon mein ho sakti hai:
 *
 *   CASH     daraz se
 *   ONLINE   hamare kisi account se
 *   ACCOUNT  dukaan ke apne customer ke KHATE mein jama — paisa kahin nahi
 *            jata, us ka udhaar utna kam ho jata hai
 *   GOODS    maal ke badle — bill aam CASH ka banta hai aur usi waqt utni hi
 *            raqam card se ada ho jati hai; daraz par asar sifar
 *
 * Jo bacha wo HAMARE ZIMME hai. Wohi hindsa screen par nazar aata hai, aur
 * wohi is poore kaam ka sab se ahem hindsa hai: bhool jane par kissan ka paisa
 * hamare paas para reh jata hai aur kisi ko yaad nahi rehta.
 *
 * ------------------------------------------------------------------
 * YE BIKRI NAHI HAI
 *
 * Na maal jata hai, na kisi ka khata chalta hai (ACCOUNT wali adaigi ke siwa,
 * aur wahan bhi paisa hamare paas se nahi jata). Isi liye ye Sale ke saath
 * nahi rakha gaya — us mein rakhne se bikri, munafa aur maal ka hisaab teenon
 * is se bigarte, halanke dukaan se ek bori bhi nahi gayi.
 *
 * Munafa phir bhi munafa hai, aur Profit wale safhe par apni alag lakeer par
 * nazar aata hai — maal ke munafe mein mila kar nahi, warna maal ka munafa
 * asal se zyada nazar aane lagta.
 */
@Injectable()
export class KissanService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private bin: RecycleBinService,
    private banks: BanksService,
    private customers: CustomersService,
    private counter: CounterService,
    private till: TillService,
  ) {}

  /**
   * Wohi card dhoondo, warna naya bana do.
   *
   * "Same card aaye to nayi qatar na bane" — isi liye pehchan naam AUR aakhri
   * chaar hindson se hoti hai. Sirf hindse kaafi nahi: do banday ke card ke
   * aakhri chaar hindse ek jaise ho sakte hain aur dono ka record aapas mein
   * mil jata.
   *
   * Naam mein chhoti bari haruf ka farq nazarandaz hai — "Akram" aur "akram"
   * ek hi banda hai, aur do qatarein banane se poora maqsad hi khatam ho jata.
   */
  private async cardFor(actor: Actor, holder: string, last4: string, phone?: string) {
    const name = holder.trim();
    const found = await this.prisma.kissanCard.findFirst({
      where: { last4, holder: { equals: name, mode: 'insensitive' } },
    });
    if (found) {
      // Number pehle na diya gaya ho aur ab mil jaye to likh lo — magar jo
      // pehle se likha hai usay badalna is jagah ka kaam nahi
      if (phone && !found.phone) {
        return this.prisma.kissanCard.update({
          where: { id: found.id },
          data: { phone: phone.trim() },
        });
      }
      return found;
    }
    return this.prisma.kissanCard.create({
      data: {
        holder: name,
        last4,
        phone: phone?.trim() ?? '',
        byUserId: actor.id,
        byName: actor.name,
        source: actor.source ?? '',
      },
    });
  }

  /** Sab card — jin ka paisa hamare zimme hai wo sab se upar. */
  async cards(search?: string) {
    const s = search?.trim();
    const rows = await this.prisma.kissanCard.findMany({
      where: s
        ? {
            OR: [
              { holder: { contains: s, mode: 'insensitive' } },
              { last4: { contains: s } },
              { phone: { contains: s } },
            ],
          }
        : {},
      include: {
        withdrawals: {
          select: {
            amount: true,
            fee: true,
            payable: true,
            date: true,
            payouts: { select: { amount: true } },
          },
          orderBy: { date: 'desc' },
        },
      },
    });

    const cards = rows
      .map((c) => {
        const { withdrawals, ...card } = c;
        const paid = withdrawals.reduce(
          (a, w) => a + w.payouts.reduce((x, p) => x + p.amount, 0),
          0,
        );
        const payable = withdrawals.reduce((a, w) => a + w.payable, 0);
        return {
          ...card,
          count: withdrawals.length,
          taken: r2(withdrawals.reduce((a, w) => a + w.amount, 0)),
          // Is card par hum ne kitna kamaya — bank ki fee is mein nahi
          earned: r2(withdrawals.reduce((a, w) => a + w.fee, 0)),
          /** Is card walay ka kitna hamare zimme hai */
          pending: r2(Math.max(0, payable - paid)),
          lastAt: withdrawals[0]?.date ?? c.createdAt,
        };
      })
      /*
       * Jin ka paisa hamare zimme hai wo sab se upar.
       *
       * Sab se bara hindsa upar rakhna aam qaida hai, magar yahan asal sawal wo
       * nahi. Sab se ahem baat ye hai ke kis ka paisa dena reh gaya — wo neeche
       * kahin dab jaye to bhool jane ka poora mauqa ban jata hai.
       */
      .sort((a, b) => b.pending - a.pending || b.taken - a.taken);

    return {
      cards,
      summary: {
        count: cards.length,
        taken: r2(cards.reduce((a, c) => a + c.taken, 0)),
        earned: r2(cards.reduce((a, c) => a + c.earned, 0)),
        pending: r2(cards.reduce((a, c) => a + c.pending, 0)),
      },
    };
  }

  /** Ek withdrawal ka wo roop jo screen par jata hai. */
  private shape(
    w: {
      id: string;
      amount: number;
      bankFeePercent: number;
      bankFee: number;
      feePercent: number;
      fee: number;
      payable: number;
      inAccountId: string;
      note: string;
      date: Date;
      byName: string;
      source: string;
      card: { id: string; holder: string; last4: string; phone: string };
      payouts: {
        id: string;
        kind: KissanPayoutKind;
        amount: number;
        bankAccountId: string | null;
        shopCustomerId: string | null;
        customerId: string | null;
        billNo: string;
        note: string;
        date: Date;
        byName: string;
      }[];
    },
    banks: Map<string, string>,
    custs: Map<string, string>,
    growers: Map<string, string>,
  ) {
    const paid = r2(w.payouts.reduce((a, p) => a + p.amount, 0));
    return {
      id: w.id,
      card: w.card,
      amount: w.amount,
      bankFeePercent: w.bankFeePercent,
      bankFee: w.bankFee,
      feePercent: w.feePercent,
      fee: w.fee,
      /** Hamare account mein waqai kitna aaya — bank ki fee kat kar */
      received: r2(w.amount - w.bankFee),
      /** Kissan ka haq */
      payable: w.payable,
      paid,
      /** Jo abhi hamare zimme hai */
      pending: r2(Math.max(0, w.payable - paid)),
      inAccountId: w.inAccountId,
      inAccount: banks.get(w.inAccountId) ?? '',
      payouts: w.payouts.map((p) => ({
        id: p.id,
        kind: p.kind,
        amount: p.amount,
        bankName: p.bankAccountId ? (banks.get(p.bankAccountId) ?? '') : '',
        shopCustomerId: p.shopCustomerId,
        shopCustomerName: p.shopCustomerId ? (custs.get(p.shopCustomerId) ?? '') : '',
        customerId: p.customerId,
        customerName: p.customerId ? (growers.get(p.customerId) ?? '') : '',
        billNo: p.billNo,
        note: p.note,
        date: p.date,
        byName: p.byName,
      })),
      note: w.note,
      date: w.date,
      byName: w.byName,
      source: w.source,
    };
  }

  private readonly withRows = {
    card: { select: { id: true, holder: true, last4: true, phone: true } },
    payouts: { orderBy: { date: 'asc' as const } },
  };

  /**
   * Nikaali gayi raqmein — arse ke sath.
   *
   * `from`/`to` na diye jayen to aaj ka din. Dukaan ka sawal aksar aaj ka hota
   * hai, aur poora record utarna har dafa bhaari parta hai.
   */
  async list(opts: { from?: string; to?: string; limit?: string } = {}) {
    const fromDay = isYmd(opts.from) ? opts.from : shopToday();
    const toDay = isYmd(opts.to) ? opts.to : shopToday();
    if (fromDay > toDay) {
      throw new BadRequestException('The start date cannot be after the end date.');
    }

    const rows = await this.prisma.kissanWithdrawal.findMany({
      where: { date: { gte: shopDayStart(fromDay), lt: shopDayEnd(toDay) } },
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(Math.max(Number(opts.limit) || 200, 1), 500),
      include: this.withRows,
    });

    /*
     * Jin par ab bhi kuch hamare zimme hai — CHAHE KISI BHI DIN KE HON.
     *
     * Ye arse ki hadd se bahar hai, aur jaan boojh kar. Pichle hafte ka bacha
     * hua paisa aaj ki list mein na aaye to wo bhool jane ke liye chhor diya
     * jata hai — aur wohi is kaam ki sab se buri soorat hai.
     */
    const openRows = await this.prisma.kissanWithdrawal.findMany({
      orderBy: [{ date: 'desc' }],
      take: 300,
      include: this.withRows,
    });

    const all = [...rows, ...openRows];
    const bankIds = [
      ...new Set(
        all
          .flatMap((r) => [r.inAccountId, ...r.payouts.map((p) => p.bankAccountId)])
          .filter(Boolean) as string[],
      ),
    ];
    const custIds = [
      ...new Set(
        all
          .flatMap((r) => r.payouts.map((p) => p.shopCustomerId))
          .filter(Boolean) as string[],
      ),
    ];
    // Commission shop ke customer ke naam alag se — wo doosri fehrist par hain
    const growerIds = [
      ...new Set(
        all
          .flatMap((r) => r.payouts.map((p) => p.customerId))
          .filter(Boolean) as string[],
      ),
    ];
    const [accounts, custs, growers] = await Promise.all([
      this.prisma.bankAccount.findMany({
        where: { id: { in: bankIds } },
        select: { id: true, name: true },
      }),
      this.prisma.shopCustomer.findMany({
        where: { id: { in: custIds } },
        select: { id: true, name: true },
      }),
      this.prisma.customer.findMany({
        where: { id: { in: growerIds } },
        select: { id: true, name: true },
      }),
    ]);
    const bankBy = new Map<string, string>();
    for (const a of accounts) bankBy.set(a.id, a.name);
    const custBy = new Map<string, string>();
    for (const c of custs) custBy.set(c.id, c.name);
    const growerBy = new Map<string, string>();
    for (const g of growers) growerBy.set(g.id, g.name);

    const shaped = rows.map((r) => this.shape(r, bankBy, custBy, growerBy));
    const pending = openRows
      .map((r) => this.shape(r, bankBy, custBy, growerBy))
      .filter((r) => r.pending > 0.009);

    const sum = (k: 'amount' | 'bankFee' | 'fee' | 'payable' | 'paid') =>
      r2(shaped.reduce((a, r) => a + r[k], 0));

    /*
     * Daraz se kitna gaya.
     *
     * CASH aur GOODS dono. Maal wale par bill alag se CASH ka banta hai, is
     * liye daraz par asar wohi hai jo cash dene par hota — utna aaya, utna
     * gaya. Hisaab ke lihaz se dono bilkul ek hi cheez hain; farq sirf naam ka
     * hai, taake baad mein pata chal sake ke gaya kis shakl mein tha.
     */
    const outCash = r2(
      shaped.reduce(
        (a, r) =>
          a +
          r.payouts
            .filter((p) => p.kind === 'CASH' || p.kind === 'GOODS')
            .reduce((x, p) => x + p.amount, 0),
        0,
      ),
    );

    return {
      from: fromDay,
      to: toDay,
      rows: shaped,
      /** Jin par ab bhi kuch hamare zimme hai — har din ka, arse se azad */
      pending,
      summary: {
        count: shaped.length,
        amount: sum('amount'),
        bankFee: sum('bankFee'),
        /** Hamara munafa — Profit wale safhe par bhi yehi hindsa jata hai */
        fee: sum('fee'),
        received: r2(sum('amount') - sum('bankFee')),
        payable: sum('payable'),
        paid: sum('paid'),
        cashOut: outCash,
        /** Sab dinon ka jorh — jitna is waqt hamare zimme hai */
        pending: r2(pending.reduce((a, r) => a + r.pending, 0)),
      },
    };
  }

  async create(actor: Actor, dto: CreateWithdrawalDto) {
    // Offline hui entry dobara upload ho gayi — wahi paisa do dafa na hile
    if (dto.id) {
      const already = await this.prisma.kissanWithdrawal.findUnique({
        where: { id: dto.id },
      });
      if (already) return this.list();
    }

    const amount = r2(dto.amount);
    if (amount <= 0) throw new BadRequestException('Amount must be more than zero.');

    /*
     * Dono tanasub har entry ke sath mehfooz hote hain, kahin jama nahi.
     *
     * Bank ka 2% muqarrar hai magar bank kal ise badal sakta hai; hamara har
     * dafa alag hota hai — kabhi 1.5, kabhi 2.5. Ek jagah jama kar dete to do
     * kharabiyan aatin: har dafa Settings mein ja kar badalna parta (aur
     * counter par wo kabhi nahi hota — banda purana hindsa laga kar guzar
     * jata), aur tanasub badalne par PURANI entries ka hisaab bhi naye hindse
     * se dobara ginne lagta.
     */
    const pc = (v: number | undefined, name: string) => {
      const x = v == null ? 2 : r2(v);
      if (x < 0 || x > 100) {
        throw new BadRequestException(`The ${name} must be between 0% and 100%.`);
      }
      return x;
    };
    const bankFeePercent = pc(dto.bankFeePercent, 'bank fee');
    const feePercent = pc(dto.feePercent, 'fee');

    // Bank apna kaat kar baqi bhejta hai — yani hamare account mein utna hi
    // aata hai jitna neeche `received` hai
    const bankFee = r2((amount * bankFeePercent) / 100);
    const fee = r2((amount * feePercent) / 100);
    const received = r2(amount - bankFee);
    const payable = r2(received - fee);
    if (payable < 0) {
      throw new BadRequestException(
        'The two fees together are more than the amount — the farmer would get nothing.',
      );
    }

    const inAccount = await this.prisma.bankAccount.findUnique({
      where: { id: dto.inAccountId },
    });
    if (!inAccount) throw new NotFoundException('Bank account not found');
    await this.banks.requireOpen(inAccount.id);

    const settle = dto.settle ?? [];
    const settled = r2(settle.reduce((a, p) => a + r2(p.amount), 0));
    if (settled > payable + 0.009) {
      throw new BadRequestException(
        `That is more than the farmer is owed (${money(payable)}).`,
      );
    }
    for (const p of settle) await this.checkPayout(p);

    const card = await this.cardFor(actor, dto.holder, dto.last4, dto.phone);
    const when = dto.date ? new Date(dto.date) : new Date();
    const who = `${card.holder} · ****${card.last4}`;

    const row = await this.prisma.$transaction(async (tx) => {
      const w = await tx.kissanWithdrawal.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          cardId: card.id,
          amount,
          bankFeePercent,
          bankFee,
          feePercent,
          fee,
          payable,
          inAccountId: inAccount.id,
          note: dto.note?.trim() ?? '',
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });

      /*
       * Bank ne apni fee kaat kar JO BHEJA, wohi hamare account mein aaya.
       *
       * `amount` nahi — wo card se nikli hui raqam hai, aur us ka 2% kabhi
       * hamare account tak pohncha hi nahi. Poora likh kar phir 200 bahar
       * nikalne se account mein do jhooti qatarein banti aur bank ki apni
       * statement se milna band ho jata.
       */
      await this.banks.record(tx, {
        accountId: inAccount.id,
        direction: BankDirection.IN,
        amount: received,
        note: `Kissan card — ${who}`,
        srcType: 'kissanWithdrawal',
        srcId: w.id,
        date: when,
        actor,
      });

      for (const p of settle) await this.addPayout(tx, actor, w.id, who, p, when);
      return w;
    });

    const left = r2(payable - settled);
    await this.events.log(actor, {
      verb: 'took money out on a kissan card',
      icon: 'card',
      tone: left > 0 ? 'gold' : 'green',
      amount,
      action: AuditAction.CREATE,
      entity: `Kissan card · ${who}`,
      field: 'Amount',
      newValue: `${money(amount)} · we kept ${money(fee)} (${feePercent}%)`,
      srcType: 'kissanWithdrawal',
      srcId: row.id,
      notify: {
        title: 'Kissan card withdrawal',
        body:
          `${who} · ${money(amount)} · we kept ${money(fee)}` +
          (left > 0 ? ` · ${money(left)} still owed` : ''),
        icon: 'card',
        tone: left > 0 ? 'gold' : 'green',
        navScreen: 'kissan',
        detail: [
          { l: 'Card holder', v: card.holder },
          { l: 'Card', v: `****${card.last4}` },
          { l: 'Taken from card', v: money(amount) },
          { l: 'Bank fee', v: `${money(bankFee)} · ${bankFeePercent}%` },
          { l: 'Received in', v: `${inAccount.name} · ${money(received)}` },
          { l: 'Our fee', v: `${money(fee)} · ${feePercent}%` },
          { l: 'Farmer is owed', v: money(payable) },
          { l: 'Paid now', v: money(settled) },
          { l: 'Still owed', v: money(left) },
          { l: 'By', v: actor.name },
        ],
      },
    });

    return this.list();
  }

  /** Adaigi ki shakl par jo shartein hain — ek hi jagah. */
  private async checkPayout(p: PayoutDto) {
    if (r2(p.amount) <= 0) throw new BadRequestException('Amount must be more than zero.');

    /*
     * CASH aur GOODS, dono daraz se jate hain.
     *
     * Maal wale par bill alag se cash ka banta hai, is liye daraz par asar
     * wohi hai jo cash dene par hota — utna aaya, utna gaya.
     */
    if (p.kind === KissanPayoutKind.CASH || p.kind === KissanPayoutKind.GOODS) {
      await this.till.requireOpenAt(
        p.date ? new Date(p.date) : new Date(),
        'record the payout',
      );
    }
    if (p.kind === KissanPayoutKind.ONLINE) {
      if (!p.bankAccountId) {
        throw new BadRequestException('Choose the account the money is paid from.');
      }
      await this.banks.requireOpen(p.bankAccountId);
    }
    if (p.kind === KissanPayoutKind.ACCOUNT) {
      /*
       * Ek hi raqam ek hi khate par ja sakti hai.
       *
       * Dono naam aa jayen to ye poochhne ki baat hai, andaza lagane ki
       * nahi — aur andaza yahan sab se mehnga parta hai: paisa us khate
       * par charh jata jis ka zikr hi nahi tha.
       */
      if (p.shopCustomerId && p.customerId) {
        throw new BadRequestException(
          'Choose one account — either a shop customer or a commission shop customer.',
        );
      }
      if (!p.shopCustomerId && !p.customerId) {
        throw new BadRequestException('Choose whose account the money goes into.');
      }
      if (p.shopCustomerId) {
        const c = await this.prisma.shopCustomer.findUnique({
          where: { id: p.shopCustomerId },
          select: { active: true },
        });
        if (!c) throw new NotFoundException('Shop customer not found');
        if (!c.active) throw new BadRequestException('This customer is not active.');
      } else {
        const g = await this.prisma.customer.findUnique({
          where: { id: p.customerId },
          select: { status: true },
        });
        if (!g) throw new NotFoundException('Commission shop customer not found');
        if (g.status !== 'ACTIVE') {
          throw new BadRequestException('This customer is not active.');
        }
      }
    }
  }

  /**
   * Ek adaigi likhna — aur us ka asar jahan jahan parta hai.
   *
   * `tx` bahar se aata hai taake ye kaam withdrawal banne ke sath ek hi lamhe
   * mein ho: aadha ho kar ruk jane se paisa kahin ka kahin reh jata hai.
   */
  private async addPayout(
    tx: Prisma.TransactionClient,
    actor: Actor,
    withdrawalId: string,
    who: string,
    p: PayoutDto,
    when: Date,
  ) {
    const amount = r2(p.amount);
    const at = p.date ? new Date(p.date) : when;

    /*
     * KHATE MEIN JAMA — paisa kahin nahi jata.
     *
     * "Is mein se 200,000 mere khaty mein daal do." Customer ka udhaar utna kam
     * ho jata hai (aur us se zyada ho to jama ban jata hai). Wasooli ki qatar
     * seedha yahan banti hai, `ShopCustomersService` se nahi: wo raasta bank ki
     * apni entry bhi banata hai, aur wo entry pehle hi is withdrawal par ban
     * chuki hai — do dafa likhne se account mein wo paisa do dafa charh jata.
     *
     * `method` ONLINE hai kyunki paisa waqai hamare BANK mein aaya tha, daraz
     * mein nahi. CASH likhne se golak ka hisaab utna barh jata jitna daraz mein
     * kabhi aaya hi nahi.
     */
    let paymentId: string | null = null;
    if (p.kind === KissanPayoutKind.ACCOUNT && p.shopCustomerId) {
      const pay = await tx.shopCustomerPayment.create({
        data: {
          customerId: p.shopCustomerId,
          amount,
          method: SalePayment.ONLINE,
          note: `Kissan card — ${who}`,
          date: at,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      paymentId = pay.id;
    }

    /*
     * GROWER KE KHATE MEIN JAMA — manfi lakeer se.
     *
     * Grower ka baqaya `Transaction` aur `Crop` se banta hai
     * (`CustomersService.balanceOf`); `Payment` us hisaab mein aata hi nahi.
     * Is liye wahan wasooli ki qatar likhne se khata hilta hi nahi — lakeer
     * nazar aati aur hindsa wohi ka wohi rehta.
     *
     * Credit Khata par is ki koi qatar NAHI banti, aur ye theek hai: wo
     * dukaan ka khata hai aur dukaan ne yahan kuch diya hi nahi. Ye kissan
     * ka apna paisa hai jo us ke udhaar ke saamne laga diya gaya.
     */
    let txnId: string | null = null;
    if (p.kind === KissanPayoutKind.ACCOUNT && p.customerId) {
      const t = await tx.transaction.create({
        data: {
          customerId: p.customerId,
          seasonId: await this.customers.activeSeasonId(),
          kind: TxKind.CASH,
          amount: -amount,
          desc: `Kissan card — ${who}`,
          date: at,
          receipt: await this.counter.txnReceipt(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
          collectorName: '',
          collectorRelation: '',
        },
      });
      txnId = t.id;
    }

    const row = await tx.kissanPayout.create({
      data: {
        withdrawalId,
        kind: p.kind,
        amount,
        bankAccountId:
          p.kind === KissanPayoutKind.ONLINE ? (p.bankAccountId ?? null) : null,
        shopCustomerId:
          p.kind === KissanPayoutKind.ACCOUNT ? (p.shopCustomerId ?? null) : null,
        shopCustomerPaymentId: paymentId,
        customerId:
          p.kind === KissanPayoutKind.ACCOUNT ? (p.customerId ?? null) : null,
        customerTxnId: txnId,
        billNo: p.kind === KissanPayoutKind.GOODS ? (p.billNo?.trim() ?? '') : '',
        note: p.note?.trim() ?? '',
        date: at,
        byUserId: actor.id,
        byName: actor.name,
        source: actor.source ?? '',
      },
    });

    // Bank se di gayi raqam — usi account se nikli
    if (p.kind === KissanPayoutKind.ONLINE) {
      await this.banks.record(tx, {
        accountId: p.bankAccountId ?? null,
        direction: BankDirection.OUT,
        amount,
        note: `Kissan card payout — ${who}`,
        srcType: 'kissanPayout',
        srcId: row.id,
        date: at,
        actor,
      });
    }

    /*
     * CASH aur GOODS par yahan kuch nahi likha jata.
     *
     * Golak ka hisaab ek hi jagah banta hai (`common/cash/till.service.ts`) aur
     * wo in qatarein ko khud parhta hai. Yahan dobara likhne se do maalik ban
     * jate aur waqt ke sath dono alag ho jate.
     */
    return row;
  }

  /** Baqaya haq baad mein ada karna. */
  async pay(actor: Actor, withdrawalId: string, dto: PayoutDto) {
    const w = await this.prisma.kissanWithdrawal.findUnique({
      where: { id: withdrawalId },
      include: { card: true, payouts: true },
    });
    if (!w) throw new NotFoundException('Entry not found');

    const paid = r2(w.payouts.reduce((a, p) => a + p.amount, 0));
    const left = r2(w.payable - paid);
    if (left <= 0.009) {
      throw new BadRequestException('This one is already paid in full.');
    }
    if (r2(dto.amount) > left + 0.009) {
      throw new BadRequestException(`Only ${money(left)} is still owed on this one.`);
    }
    await this.checkPayout(dto);

    const who = `${w.card.holder} · ****${w.card.last4}`;
    const when = dto.date ? new Date(dto.date) : new Date();
    await this.prisma.$transaction(async (tx) => {
      await this.addPayout(tx, actor, w.id, who, dto, when);
    });

    const now = r2(left - r2(dto.amount));
    await this.events.log(actor, {
      verb: 'paid a kissan card balance',
      icon: 'coins',
      tone: now > 0 ? 'gold' : 'green',
      amount: r2(dto.amount),
      action: AuditAction.CREATE,
      entity: `Kissan card · ${who}`,
      field: 'Paid',
      newValue:
        money(r2(dto.amount)) + (now > 0 ? ` · ${money(now)} still owed` : ' · cleared'),
      srcType: 'kissanWithdrawal',
      srcId: w.id,
      notify: {
        title: now > 0 ? 'Kissan card — part paid' : 'Kissan card — cleared',
        body: `${who} · ${money(r2(dto.amount))}` + (now > 0 ? ` · ${money(now)} left` : ''),
        icon: 'coins',
        tone: now > 0 ? 'gold' : 'green',
        navScreen: 'kissan',
      },
    });

    return this.list();
  }

  /** Adaigi ki shakl ek lafz mein — record par parhne ke liye. */
  private static readonly PAYOUT_LABEL: Record<string, string> = {
    CASH: 'Cash',
    ONLINE: 'Online',
    GOODS: 'Goods',
    ACCOUNT: 'On account',
  };

  /**
   * EK ADAIGI WAPAS LENA — AUR US KA POORA RECORD RAKHNA.
   *
   * Card se paisa nikalna aur kissan ko adaigi karna DO ALAG baatein hain.
   * Pehli ho chuki hoti hai — card se paisa waqai nikla aur bank mein waqai
   * aaya. Doosri kabhi kabhi ghalti se likh di jati hai: 7 November ko ek
   * entry par poori raqam cash mein "di gayi" likhi gayi jabke kissan ko wo
   * abhi mili hi nahi thi. Daraz se Rs 67,900 nikal gaye jo asal mein wahin
   * paray the.
   *
   * Is liye SIRF ADAIGI wapas li jati hai. Card wali entry apni jagah rehti
   * hai aur raqam dobara "hamare zimme" mein aa jati hai — jaisi pehle thi.
   *
   * WAPAS LENA CHUPKE SE NAHI HOTA. Teen nishan peeche rehte hain:
   *
   *   1. Asal adaigi ka khata — wo mitaya NAHI jata. Record par donon
   *      lakeerein saath parhi jati hain: "paid" phir "reversed".
   *   2. Nayi lakeer — kis ne wapas liya, kab, kitna, kis shakl mein, aur
   *      KYUN (wajah likhna lazmi hai).
   *   3. Recycle Bin mein poora snapshot — adaigi, us ki bank wali qatar,
   *      khate wali wasooli, grower ki lakeer — sab. Yani ghalti se wapas
   *      li gayi adaigi bhi dobara laayi ja sakti hai.
   */
  async reversePayout(actor: Actor, id: string, reason: string) {
    const why = reason.trim();
    if (why.length < 3) {
      throw new BadRequestException(
        'Write why this payment is being reversed — it stays on the record.',
      );
    }

    const p = await this.prisma.kissanPayout.findUnique({
      where: { id },
      include: { withdrawal: { include: { card: true } } },
    });
    if (!p) throw new NotFoundException('Entry not found');

    const who = `${p.withdrawal.card.holder} · ****${p.withdrawal.card.last4}`;
    const how = KissanService.PAYOUT_LABEL[p.kind] ?? p.kind;

    /*
     * Jo kuch is adaigi ke saath bana tha, wo sab snapshot mein jata hai.
     *
     * Sirf adaigi rakhne se wapas laane par aadha kaam hota: online adaigi ki
     * bank wali qatar na banti, aur khate par di gayi raqam us khate par wapas
     * na charhti. Snapshot poora hai, is liye restore bhi poora hai.
     */
    const [bankRows, shopPay, txn] = await Promise.all([
      this.prisma.bankEntry.findMany({
        where: { srcType: 'kissanPayout', srcId: id },
      }),
      p.shopCustomerPaymentId
        ? this.prisma.shopCustomerPayment.findUnique({
            where: { id: p.shopCustomerPaymentId },
          })
        : null,
      p.customerTxnId
        ? this.prisma.transaction.findUnique({ where: { id: p.customerTxnId } })
        : null,
    ]);

    const { withdrawal: _w, ...row } = p;
    await this.bin.stash(actor, {
      kind: 'kissanPayout',
      title: `Kissan card payment · ${money(p.amount)}`,
      sub: `${who} · ${how} · ${why}`,
      amount: p.amount,
      main: row,
      mirrors: {
        ...(bankRows.length ? { bankEntry: bankRows } : {}),
        ...(shopPay ? { shopCustomerPayment: [shopPay] } : {}),
        ...(txn ? { transaction: [txn] } : {}),
      },
    });

    await this.prisma.$transaction(async (tx) => {
      // Bank ki entry aur khate wali wasooli — dono saath jayen, warna paisa
      // ek taraf para reh jata hai jis ka koi maalik nahi
      await this.banks.forget(tx, 'kissanPayout', id);
      if (p.shopCustomerPaymentId) {
        await tx.shopCustomerPayment
          .delete({ where: { id: p.shopCustomerPaymentId } })
          .catch(() => undefined);
      }
      // Grower ke khate wali manfi lakeer bhi saath jaye
      if (p.customerTxnId) {
        await tx.transaction
          .delete({ where: { id: p.customerTxnId } })
          .catch(() => undefined);
      }
      await tx.kissanPayout.delete({ where: { id } });
    });

    /*
     * Asal adaigi ka khata JAAN BOOJH KAR nahi mitaya jata.
     *
     * Us ki jagah ek nayi lakeer likhi jati hai. Record par donon saath parhi
     * jati hain, aur sawal uthne se pehle hi jawab saamne hota hai: ye paisa
     * diya gaya tha, phir is wajah se wapas liya gaya. Purani lakeer mita dene
     * se hindsa to theek ho jata, magar kahani gayab ho jati — aur mahine baad
     * koi ye samajh hi na pata ke hua kya tha.
     */
    const left = r2(
      p.withdrawal.payable -
        (await this.prisma.kissanPayout
          .aggregate({
            where: { withdrawalId: p.withdrawalId },
            _sum: { amount: true },
          })
          .then((a) => r2(a._sum.amount ?? 0))),
    );

    await this.events.log(actor, {
      verb: 'reversed a kissan card payment',
      icon: 'aleft',
      tone: 'danger',
      amount: p.amount,
      action: AuditAction.DELETE,
      entity: `Kissan card · ${who}`,
      field: `Reversed · ${how}`,
      oldValue: `${money(p.amount)} paid on ${shopTimeText(p.date)}`,
      newValue: `Reversed — ${why} · ${money(left)} now owed`,
      srcType: 'kissanWithdrawal',
      srcId: p.withdrawalId,
      notify: {
        title: 'Kissan card payment reversed',
        body: `${who} · ${money(p.amount)} · ${why}`,
        icon: 'aleft',
        tone: 'danger',
        navScreen: 'kissan',
      },
    });

    return this.list();
  }

  /**
   * Poori entry mitana — har taraf ka paisa wapas.
   *
   * Card khud nahi mit-ta: us par aur bhi entries ho sakti hain, aur record
   * rakhna hi is ka poora maqsad hai.
   */
  async remove(actor: Actor, id: string) {
    const w = await this.prisma.kissanWithdrawal.findUnique({
      where: { id },
      include: { card: true, payouts: true },
    });
    if (!w) throw new NotFoundException('Entry not found');

    const who = `${w.card.holder} · ****${w.card.last4}`;
    const { card: _c, payouts, ...row } = w;
    await this.bin.stash(actor, {
      kind: 'kissanWithdrawal',
      title: `Kissan card · ${money(w.amount)}`,
      sub: who,
      amount: w.amount,
      main: row,
      mirrors: payouts.length ? { kissanPayout: payouts } : {},
    });

    await this.prisma.$transaction(async (tx) => {
      await this.banks.forget(tx, 'kissanWithdrawal', id);
      for (const p of payouts) {
        await this.banks.forget(tx, 'kissanPayout', p.id);
        if (p.shopCustomerPaymentId) {
          await tx.shopCustomerPayment
            .delete({ where: { id: p.shopCustomerPaymentId } })
            .catch(() => undefined);
        }
      }
      // Adaigiyan cascade se khud jati hain
      await tx.kissanWithdrawal.delete({ where: { id } });
    });

    await this.events.purge('kissanWithdrawal', id, {
      at: w.createdAt,
      amount: w.amount,
    });

    await this.events.log(actor, {
      verb: 'deleted a kissan card withdrawal',
      icon: 'trash',
      tone: 'danger',
      amount: w.amount,
      action: AuditAction.DELETE,
      entity: `Kissan card · ${who}`,
      field: 'Amount',
      oldValue: money(w.amount),
      notify: {
        title: 'Kissan card entry deleted',
        body: `${who} · ${money(w.amount)}`,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'kissan',
      },
    });

    return this.list();
  }

  /** Card ki apni tafseel — naam theek karna, number ya note likhna. */
  async updateCard(actor: Actor, id: string, dto: UpdateCardDto) {
    const c = await this.prisma.kissanCard.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Card not found');

    /*
     * Naam badalte waqt wohi rok jo naya card banate waqt hai.
     *
     * Do qatarein ek hi naam aur hindson par aa jayen to unique index rok deta
     * hai — magar us ka paigham database ki zaban mein hota hai. Yahan pehle
     * dekh kar saaf jumle mein bata dena behtar hai.
     */
    if (dto.holder && dto.holder.trim().toLowerCase() !== c.holder.toLowerCase()) {
      const clash = await this.prisma.kissanCard.findFirst({
        where: {
          id: { not: id },
          last4: c.last4,
          holder: { equals: dto.holder.trim(), mode: 'insensitive' },
        },
      });
      if (clash) {
        throw new BadRequestException(
          'Another card is already saved under that name with the same last 4 digits.',
        );
      }
    }

    const updated = await this.prisma.kissanCard.update({
      where: { id },
      data: {
        ...(dto.holder ? { holder: dto.holder.trim() } : {}),
        ...(dto.phone != null ? { phone: dto.phone.trim() } : {}),
        ...(dto.note != null ? { note: dto.note.trim() } : {}),
      },
    });

    await this.events.log(actor, {
      verb: 'edited a kissan card',
      icon: 'edit',
      tone: 'info',
      action: AuditAction.UPDATE,
      entity: `Kissan card · ****${c.last4}`,
      field: 'Details',
      oldValue: c.holder,
      newValue: updated.holder,
      srcType: 'kissanCard',
      srcId: id,
    });

    return this.cards();
  }
}
