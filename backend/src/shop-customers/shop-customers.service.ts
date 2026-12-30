import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Prisma, SalePayment, BankDirection } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { saleCredit } from '../common/cash/sale-money';
import { BanksService } from '../banks/banks.service';
import { TillService } from '../common/cash/till.service';
import { SidesService } from '../common/sides/sides.service';
import { Actor, EventsService } from '../common/events/events.service';
import { RecycleBinService } from '../recycle-bin/recycle-bin.service';
import { SaleLinkService } from '../common/sale-link/sale-link.service';
import { CounterService } from '../common/counter/counter.service';
import { money } from '../common/util/format';
import {
  CreateShopChargeDto,
  CreateShopCustomerDto,
  CreateShopPaymentDto,
  PayToSupplierDto,
  UpdateShopCustomerDto,
} from './dto/shop-customer.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Dukaan ke apne customers — bahar ke khareedar.
 *
 * Commission shop ke growers se alag rakhe gaye hain: un ka hisaab fasal aur
 * season se juda hai, in ka sirf "kitna maal liya, kitna paisa diya".
 *
 * Baqaya khud se ginta hai — udhaar wali sales jama, wasooli manha. Kahin koi
 * chalta hua total store nahi hota, is liye bill delete hone par baqaya khud
 * theek ho jata hai.
 */
/**
 * Har naye login ka pehla password — dukaan ka faisla.
 *
 * Sab ka ek hi hone ka matlab ye hai ke jis ko ye lafz maloom ho jaye, wo
 * kisi bhi customer ki email daal kar us ka khata khol sakta hai. Isi liye
 * portal har us customer ko yaad dilata rehta hai jis ne apna password
 * abhi tak nahi banaya (`passwordSet`).
 */
const FIRST_PASSWORD = 'CHANGE_ME';

@Injectable()
export class ShopCustomersService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private bin: RecycleBinService,
    private saleLink: SaleLinkService,
    private counter: CounterService,
    private banks: BanksService,
    private till: TillService,
    private sides: SidesService,
  ) {}

  private nextCode() {
    return this.counter.shopCustomerCode();
  }

  async findAll(query: { search?: string; includeInactive?: string } = {}) {
    const s = query.search?.trim();
    const where: Prisma.ShopCustomerWhereInput = {
      ...(query.includeInactive === 'true' ? {} : { active: true }),
      ...(s
        ? {
            OR: [
              { name: { contains: s, mode: 'insensitive' as const } },
              { code: { contains: s, mode: 'insensitive' as const } },
              { phone: { contains: s, mode: 'insensitive' as const } },
              { address: { contains: s, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const customers = await this.prisma.shopCustomer.findMany({
      where,
      orderBy: { name: 'asc' },
      include: {
        /*
         * `date` bhi — aakhri activity isi se nikalti hai.
         *
         * Dukaan par khamoshi nazar nahi aati: jo aana chhor de wo kisi
         * list se gayab nahi hota, bas kabhi upar nahi aata. Aur udhaar us
         * ke naam para rehta hai.
         */
        sales: {
          select: {
            total: true,
            cashPaid: true,
            onlinePaid: true,
            date: true,
          },
        },
        payments: { select: { amount: true, date: true } },
        charges: { select: { amount: true, date: true } },
      },
    });

    /*
     * Jo khata daar hamara SUPPLIER bhi hai, us ki doosri taraf bhi.
     *
     * Bina is ke screen sirf "un ka dena" dikhati hai, aur wo ulta samajh
     * mein aata hai: Abid Ali par Rs 2,66,200 ka taqaza likha nazar aata
     * hai jabke asal mein ham un ke qarzdaar hain. Asal hisaab dono khaton
     * ka farq hai.
     */
    const weOwe = await this.sides.weOwe(
      customers.map((c) => c.linkedSupplierId).filter(Boolean) as string[],
    );
    const supNames = new Map(
      weOwe.size
        ? (
            await this.prisma.supplier.findMany({
              where: { id: { in: [...weOwe.keys()] } },
              select: { id: true, name: true },
            })
          ).map((x) => [x.id, x.name])
        : [],
    );

    const rows = customers.map((c) => {
      const { sales, payments, charges, ...row } = c;
      // Udhaar do tarah se barhta hai: udhaar wali sale se, aur bina bill ke
      // daali gayi raqam se (purana baqaya waghera)
      /*
       * Har bill ka wo hissa jo khate par charha.
       *
       * Pehle sirf poore udhaar wale bill gine jate the. Ab 1,000 ka bill
       * jis mein 500 cash mila aur 500 khate par gaya, us ke 500 bhi is
       * mein aate hain — warna wo baqaya kahin ginta hi nahi.
       */
      const owed = r2(
        sales.reduce((a, x) => a + saleCredit(x), 0) +
          charges.reduce((a, x) => a + x.amount, 0),
      );
      const paid = r2(payments.reduce((a, x) => a + x.amount, 0));
      const balance = r2(owed - paid);

      /*
       * Aakhri baar kab kuch hua.
       *
       * Bill, adaigi ya khate par charha kharcha — jo bhi sab se baad
       * mein hua. Khata khulne ki tareekh bhi ginti hai, warna naya
       * customer pehle hi din se khamosh keh diya jata.
       *
       * `everActive` batata hai ke khata khulne ke baad kabhi kuch hua bhi
       * ya nahi — "20 din se khamosh" aur "kabhi kuch hua hi nahi" do alag
       * baatein hain, aur unhein ek jaisa dikhana gumraah karta hai.
       */
      const dates = [
        c.createdAt,
        ...sales.map((x) => x.date),
        ...payments.map((x) => x.date),
        ...charges.map((x) => x.date),
      ].filter(Boolean) as Date[];
      const last = dates.reduce((a, d) => (d > a ? d : a), dates[0]);

      return {
        ...row,
        purchased: r2(sales.reduce((a, x) => a + x.total, 0)),
        owed,
        paid,
        balance,
        billCount: sales.length,
        lastActivity: last,
        everActive: dates.length > 1,
        idleDays: Math.floor((Date.now() - +last) / 86_400_000),
        /**
         * Hadd paar ho chuki hai ya nahi.
         *
         * Screen par ye faisla dobara lagane se do jagah do qaide bante
         * hain, aur waqt ke sath wo alag ho jate hain.
         */
        overLimit: c.creditLimit > 0 && balance > c.creditLimit,
        /*
         * Wohi banda doosri taraf.
         *
         * `net` yahin bana kar jata hai, screen par nahi: dono hindse aur
         * un ka farq ek saath dikhte hain, aur agar farq kahin aur ginaa
         * jaye to teenon ka jorh ek din milna chhorh deta hai.
         *
         * `net` ka ishaara wohi hai jo `balance` ka: upar wala hindsa un
         * ka dena hai, manfi ka matlab hamara dena.
         */
        alsoSupplier: c.linkedSupplierId
          ? {
              id: c.linkedSupplierId,
              name: supNames.get(c.linkedSupplierId) ?? '',
              weOwe: weOwe.get(c.linkedSupplierId) ?? 0,
              net: r2(balance - (weOwe.get(c.linkedSupplierId) ?? 0)),
            }
          : null,
      };
    });

    /*
     * Commission Shop bhi is dukaan ka khareedar hai.
     *
     * Us ke customers maal yahin se le kar jate hain — udhaar par maal, aur
     * cash/diesel/bill bhi isi daraz se. Us ka poora hisaab Credit Khata mein
     * chalta hai, aur wahan ka baqaya wohi cheez hai jo yahan "balance" hai.
     *
     * IS KI ENTRIES YAHAN NAQAL NAHI HOTIN, aur ye sab se ahem baat hai.
     * Naqal karne se wohi qarza DO jagah likha jata: ek Credit Khata mein aur
     * ek yahan. Do jagah likhi hui baat waqt ke sath alag ho jati hai, aur
     * phir ye pata nahi chalta ke kaun sa hindsa sahi hai.
     *
     * Is liye ye qatar apna hisaab rakhti hi nahi — wo seedha Credit Khata se
     * uthati hai. Dono jagah hamesha ek hindsa rahega, kyunki wo hai hi EK.
     */
    const [taken, back] = await Promise.all([
      this.prisma.shopPurchase.aggregate({ _sum: { amount: true }, _count: true }),
      this.prisma.shopPayment.aggregate({ _sum: { amount: true } }),
    ]);
    const khataOwed = r2(taken._sum.amount ?? 0);
    const khataPaid = r2(back._sum.amount ?? 0);

    const linked = {
      id: 'credit-khata',
      code: 'KHATA',
      name: 'AD & Sons Commission Shop',
      phone: '',
      address: '',
      note: '',
      active: true,
      owed: khataOwed,
      paid: khataPaid,
      balance: r2(khataOwed - khataPaid),
      billCount: taken._count,
      purchased: khataOwed,
      /**
       * Ye qatar asli `ShopCustomer` nahi hai.
       *
       * Screen isay dekh kar us par edit/delete nahi dikhati aur dabane par
       * Credit Khata khol deti hai — kyunki us ka poora khata wahin hai.
       */
      linkedTo: 'credit-khata' as const,
      /** Commission Shop khud supplier nahi — ye khana har qatar par ek jaisa rahe */
      alsoSupplier: null,
    };

    /*
     * Jorh mein ye bhi ginti hai — wo bhi asli baqaya hai.
     *
     * Chhorne se upar ka hindsa un sab qatarein se kam nikalta jo neeche
     * likhi hain, aur wo farq kisi ko samajh na aata.
     */
    const all = [linked, ...rows];

    return {
      customers: all,
      summary: {
        count: all.length,
        owed: r2(all.reduce((a, c) => a + c.owed, 0)),
        paid: r2(all.reduce((a, c) => a + c.paid, 0)),
        balance: r2(all.reduce((a, c) => a + c.balance, 0)),
      },
    };
  }

  /**
   * Commission Shop ka poora khata — Credit Khata se bana kar.
   *
   * Ye qatar asli `ShopCustomer` nahi hai, is liye `findUnique` us par kabhi
   * kuch nahi degi. Pehle wahi hota tha: screen ledger maangti aur server
   * "customer not found" keh deta.
   *
   * Us ka ilaj sirf screen par button chhupana NAHI hai. Purani POS, website
   * aur mobile app — sab yehi sawal poochh sakti hain, aur un sab ko alag
   * alag theek karte rehna wo raasta hai jis par koi na koi hamesha chhoot
   * jata hai. Jawab ek hi jagah hona chahiye: yahan.
   *
   * Entries Credit Khata se banti hain, naqal nahi hotin. Balance wahi
   * nikalta hai jo Credit Khata par likha hai.
   */
  /**
   * Commission Shop ki qatar par likhne wala koi kaam nahi ho sakta.
   *
   * Us ka poora hisaab Credit Khata mein chalta hai. Yahan se us par wasooli
   * ya charge likhne se wohi baat DO jagah likhi jati — aur do jagah likhi
   * hui baat waqt ke sath alag ho jati hai.
   *
   * Nayi POS par ye buttons dikhte hi nahi, magar purani POS, website aur
   * mobile app par dikh sakte hain. Un sab ko alag alag theek karte rehna wo
   * raasta hai jis par koi na koi hamesha chhoot jata hai — is liye rok yahan
   * hai, aur wajah bhi saath hai.
   */
  private noWriteOnKhata(id: string) {
    if (id !== 'credit-khata') return;
    throw new BadRequestException(
      'This account is kept in Credit Khata. Record it there instead.',
    );
  }

  private async khataAsCustomer() {
    const [taken, back] = await Promise.all([
      this.prisma.shopPurchase.findMany({ orderBy: { date: 'desc' } }),
      this.prisma.shopPayment.findMany({ orderBy: { date: 'desc' } }),
    ]);
    const owed = r2(taken.reduce((a, x) => a + x.amount, 0));
    const paid = r2(back.reduce((a, x) => a + x.amount, 0));

    const ledger = [
      ...taken.map((x) => ({
        id: x.id,
        row: 'charge' as const,
        billNo: null,
        payment: x.method as string,
        amount: x.amount,
        date: x.date,
        byName: x.collectorName
          ? `${x.collectorName}${x.collectorRelation ? ` (${x.collectorRelation})` : ''}`
          : '',
        source: x.source,
        detail: [x.item, x.detail].filter(Boolean).join(' · '),
      })),
      ...back.map((x) => ({
        id: x.id,
        row: 'payment' as const,
        billNo: null,
        payment: 'CASH',
        amount: x.amount,
        date: x.date,
        byName: '',
        source: x.source,
        detail: x.detail || 'Payment received',
      })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));

    return {
      customer: {
        id: 'credit-khata',
        code: 'KHATA',
        name: 'AD & Sons Commission Shop',
        phone: '',
        address: '',
        note: 'Sab kuch Credit Khata mein — ye us ka aks hai',
        active: true,
        linkedTo: 'credit-khata' as const,
      },
      ledger,
      summary: {
        purchased: owed,
        owed,
        paid,
        balance: r2(owed - paid),
        billCount: taken.length,
      },
      /** Commission Shop khud supplier nahi — magar khana wohi rahe */
      alsoSupplier: null,
    };
  }

  /** Ek customer ka poora khata — har bill aur har wasooli, waqt ke hisab se. */
  async findOne(id: string) {
    if (id === 'credit-khata') return this.khataAsCustomer();
    const c = await this.prisma.shopCustomer.findUnique({
      where: { id },
      include: {
        sales: {
          orderBy: { date: 'desc' },
          include: { items: { select: { productName: true, qty: true, unit: true } } },
        },
        payments: { orderBy: { date: 'desc' } },
        charges: { orderBy: { date: 'desc' } },
      },
    });
    if (!c) throw new NotFoundException('Customer not found');

    const owed = r2(
      c.sales.reduce((a, s) => a + saleCredit(s), 0) +
        c.charges.reduce((a, x) => a + x.amount, 0),
    );
    const paid = r2(c.payments.reduce((a, p) => a + p.amount, 0));

    /*
     * Jin supplieron ko is customer ne seedha paisa bheja, un ke naam.
     *
     * Ek hi query mein — har wasooli par alag query karna N+1 bana deta,
     * aur zyada tar wasooliyan aam hoti hain jin par supplier hota hi nahi.
     */
    const supIds = [
      ...new Set(c.payments.map((p) => p.viaSupplierId).filter(Boolean)),
    ] as string[];
    const supplierNames = new Map(
      supIds.length
        ? (
            await this.prisma.supplier.findMany({
              where: { id: { in: supIds } },
              select: { id: true, name: true },
            })
          ).map((x) => [x.id, x.name])
        : [],
    );

    /*
     * Online wasooli HAMARE kis account mein aayi.
     *
     * Khate par sirf "Online" likha hota tha, aur us se ye sawal hal nahi
     * hota tha ke paisa kahan gaya. Wo sawal aksar mahine baad uthta hai —
     * jab bank ka hisaab milaya jata hai — aur us waqt jawab kahin nahi
     * hota.
     *
     * `fromBankName` is se alag hai: wo customer ka apna bank hai (jahan se
     * us ne bheja), aur ye hamara (jahan aaya). Dono ka saath hona hi poori
     * baat banata hai.
     */
    const bankIds = [
      ...new Set(c.payments.map((p) => p.bankAccountId).filter(Boolean)),
    ] as string[];
    const bankNames = new Map(
      bankIds.length
        ? (
            await this.prisma.bankAccount.findMany({
              where: { id: { in: bankIds } },
              select: { id: true, name: true },
            })
          ).map((b) => [b.id, b.name])
        : [],
    );

    const ledger = [
      ...c.sales.map((s) => ({
        id: s.id,
        row: 'sale' as const,
        billNo: s.billNo,
        payment: s.payment,
        amount: s.total,
        /*
         * Is bill ka kitna hissa KHATE par chadha.
         *
         * Pehle ye screen khud tay karti thi: "payment CREDIT hai to poora
         * bill, warna sifar". Ab ek bill ka aadha hissa khate par ja sakta
         * hai, aur us sawal ka jawab sirf server ke paas hai.
         */
        credit: saleCredit(s),
        // Bill par cash aur bank mein kitna mila — khate par nazar aane ke liye
        cashPaid: s.cashPaid,
        onlinePaid: s.onlinePaid,
        date: s.date,
        byName: s.byName,
        source: s.source,
        detail: s.items
          .map((i) => `${i.productName} × ${i.qty} ${i.unit}`)
          .join(', '),
      })),
      ...c.payments.map((p) => ({
        id: p.id,
        row: 'payment' as const,
        billNo: null,
        payment: p.method as string,
        amount: p.amount,
        date: p.date,
        byName: p.byName,
        source: p.source,
        detail: p.note,
        /*
         * Ye wasooli hamare paas nahi aayi — customer ne seedha supplier
         * ko bhej di, hamari taraf se. Khate par sirf raqam dekh kar ye
         * pata nahi chalta, is liye supplier ka naam aur us ka apna
         * hawala saath jate hain.
         */
        viaSupplierId: p.viaSupplierId,
        viaSupplierName: p.viaSupplierId
          ? (supplierNames.get(p.viaSupplierId) ?? '')
          : '',
        /** Hamara account jis mein ye paisa aaya — sirf online par */
        bankAccountId: p.bankAccountId,
        bankName: p.bankAccountId ? (bankNames.get(p.bankAccountId) ?? '') : '',
        fromBankName: p.fromBankName,
        fromAccountTitle: p.fromAccountTitle,
        reference: p.reference,
      })),
      ...c.charges.map((x) => ({
        id: x.id,
        row: 'charge' as const,
        billNo: null,
        payment: 'CREDIT',
        amount: x.amount,
        date: x.date,
        byName: x.byName,
        source: x.source,
        detail: x.note,
        /*
         * Dukaan ne is par paisa nikala ya nahi — aur nikala to kahan se.
         *
         * Khate ka hindsa dono soorat mein ek jaisa barhta hai, is liye
         * lakeer dekh kar farq bilkul nazar nahi aata: purana baqaya aur
         * aaj diya gaya karaya ek jaise lagte hain. Farq likha hona chahiye,
         * warna mahine baad ye sawal ka jawab kahin nahi milta ke ye paisa
         * daraz se gaya tha ya sirf hisaab mein charha tha.
         */
        paidOut: x.paidOut,
        method: x.method,
        bankAccountId: x.bankAccountId,
      })),
    ].sort((a, b) => +new Date(b.date) - +new Date(a.date));

    /*
     * Ye banda hamara supplier bhi hai — to us taraf ka hindsa bhi saath.
     *
     * Ledger khulne par sawal hamesha ek hi hota hai: "is se wasooli karni
     * hai ya is ko dena hai?" Sirf ek taraf dikha kar us sawal ka ghalat
     * jawab milta hai.
     */
    const balance = r2(owed - paid);
    const weOwe = c.linkedSupplierId
      ? ((await this.sides.weOwe([c.linkedSupplierId])).get(c.linkedSupplierId) ?? 0)
      : 0;
    const sup = c.linkedSupplierId
      ? await this.prisma.supplier.findUnique({
          where: { id: c.linkedSupplierId },
          select: { id: true, name: true },
        })
      : null;

    const { sales: _s, payments: _p, charges: _c, ...row } = c;
    return {
      customer: row,
      ledger,
      summary: {
        purchased: r2(c.sales.reduce((a, s) => a + s.total, 0)),
        owed,
        paid,
        balance,
        billCount: c.sales.length,
      },
      /** Wohi shakl jo list par hai — screen ko do soorat na sambhalni paren */
      alsoSupplier: sup
        ? { id: sup.id, name: sup.name, weOwe, net: r2(balance - weOwe) }
        : null,
    };
  }

  async create(actor: Actor, dto: CreateShopCustomerDto) {
    // Offline bana hua record apna id saath laata hai — dobara upload par
    // naya customer na bane
    if (dto.id) {
      const already = await this.prisma.shopCustomer.findUnique({ where: { id: dto.id } });
      if (already) return this.findAll();
    }
    const c = await this.prisma.shopCustomer.create({
      data: {
        ...(dto.id ? { id: dto.id } : {}),
        code: await this.nextCode(),
        name: dto.name,
        phone: dto.phone ?? '',
        address: dto.address ?? '',
        note: dto.note ?? '',
        byUserId: actor.id,
        byName: actor.name,
        source: actor.source ?? '',
      },
    });
    await this.events.log(actor, {
      verb: 'added a shop customer',
      icon: 'users',
      tone: 'green',
      action: AuditAction.CREATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Record',
      newValue: `${c.name} · ${c.code}`,
      srcType: 'shopCustomer',
      srcId: c.id,
      notify: null,
    });

    // Purana baqaya bhi usi entry ki shakl mein jata hai jo baad mein haath se
    // daali jati hai — do alag raaste rakhne ka koi faida nahi tha
    if (dto.openingBalance && dto.openingBalance > 0) {
      await this.addCharge(actor, c.id, {
        amount: dto.openingBalance,
        note: 'Opening balance (from register)',
      });
    }
    return this.findAll();
  }

  /** Bina bill ke khate mein udhaar jorna — purana baqaya ya baad ka izafa. */
  /**
   * Is waqt kitna baqaya hai.
   *
   * Wohi hisaab jo fehrist mein hai: udhaar wali sale, jama khate par
   * charhi raqam, manha jo wasool ho chuka. Yahan alag likhne ke bajaye
   * teen jorh liye jate hain, taake dono hindse kabhi alag na ho sakein.
   */
  async balanceFor(id: string) {
    return this.balanceOf(id);
  }

  private async balanceOf(id: string) {
    const [credit, charges, paid] = await Promise.all([
      /*
       * Har bill ka wo hissa jo KHATE par chadha.
       *
       * Pehle sirf poore udhaar wale bill gine jate the (`payment: 'CREDIT'`).
       * Ab ek bill ka aadha hissa khate par ja sakta hai — 1,000 ka bill jis
       * mein 500 cash mila aur 500 khata — aur wo 500 is ginti se bahar reh
       * jate: customer ka baqaya kam nazar aata, aur wo farq kabhi kisi hindse
       * mein nazar na aata.
       *
       * Ghatane se nikalta hai, is liye shart ki zarurat hi nahi rahi: cash
       * wale bill par `total` aur `cashPaid` barabar hain, so wo sifar daalta
       * hai.
       */
      this.prisma.sale.aggregate({
        where: { shopCustomerId: id },
        _sum: { total: true, cashPaid: true, onlinePaid: true },
      }),
      this.prisma.shopCustomerCharge.aggregate({
        where: { customerId: id },
        _sum: { amount: true },
      }),
      this.prisma.shopCustomerPayment.aggregate({
        where: { customerId: id },
        _sum: { amount: true },
      }),
    ]);
    return r2(
      (credit._sum.total ?? 0) -
        (credit._sum.cashPaid ?? 0) -
        (credit._sum.onlinePaid ?? 0) +
        (charges._sum.amount ?? 0) -
        (paid._sum.amount ?? 0),
    );
  }

  /**
   * Udhaar ki hadd paar ho gayi to khabar bhejo.
   *
   * ROK NAHI. Counter par maal us waqt diya ja raha hota hai jab banda
   * saamne khara hota hai; wahan software ka "nahi" dukaan ka faisla
   * chheen leta hai. Faisla dukaan ka rehta hai — software sirf waqt par
   * bata deta hai.
   *
   * Khabar sirf HADD PAAR HOTE WAQT jati hai, har dafa nahi. Warna paar
   * hone ke baad har entry par ek khabar aati, aur do din mein wo itni aam
   * ho jati ke koi parhta hi na.
   */
  async checkLimit(actor: Actor, id: string, before: number) {
    const c = await this.prisma.shopCustomer.findUnique({
      where: { id },
      select: { name: true, code: true, creditLimit: true },
    });
    // Sifar yani koi hadd nahi — zyadatar customers par yehi hota hai
    if (!c || c.creditLimit <= 0) return;

    const after = await this.balanceOf(id);
    // Pehle hi paar thi, ya abhi bhi andar hai — dono soorton mein chup
    if (before > c.creditLimit || after <= c.creditLimit) return;

    await this.events.log(actor, {
      verb: 'crossed the credit limit',
      icon: 'shield',
      tone: 'danger',
      amount: after,
      action: AuditAction.UPDATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Credit limit',
      oldValue: money(c.creditLimit),
      newValue: money(after),
      notify: {
        title: 'Credit limit crossed',
        body: `${c.name} is at ${money(after)} — the limit is ${money(c.creditLimit)}`,
        icon: 'shield',
        tone: 'danger',
        navScreen: 'shop-customers',
        detail: [
          { l: 'Customer', v: `${c.name} (${c.code})` },
          { l: 'Limit', v: money(c.creditLimit) },
          { l: 'Now owed', v: money(after) },
          { l: 'Over by', v: money(after - c.creditLimit) },
        ],
      },
    });
  }

  /**
   * Hadd likhna — Admin aur CEO dono.
   *
   * Customer ki baqi tafseel ka ikhtiyar alag hai; hadd rozana ka faisla
   * hai aur counter par hota hai. Har dafa CEO ka intezaar karna us faisle
   * ko be-waqt kar deta hai.
   */
  /* ------------------------ customer ka apna login ------------------------ */

  /**
   * Login ka haal — bana hua hai ya nahi.
   *
   * `passwordHash` kabhi bahar nahi jata, chahe CEO hi poochh raha ho.
   * Us ko bhejne ki koi wajah hai hi nahi, aur jo cheez bheji hi na jaye
   * wo kisi log se, kisi naqal se, kisi screenshot se nikal bhi nahi
   * sakti.
   */
  async getLogin(id: string) {
    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { customerId: id },
      select: {
        email: true,
        active: true,
        passwordSet: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    return { login };
  }

  /**
   * Login banana — pehla password dukaan ka tay kiya hua.
   *
   * Customer usay baad mein khud badal sakta hai, aur jab tak nahi badalta
   * `passwordSet` jhoota rehta hai — screen us par yaad dilati rehti hai.
   *
   * Email teenon jagah dekhi jati hai (staff, grower, shop customer). Ek
   * hi email do jagah hone se ye tay hi na hota ke login kis ka hai.
   */
  async createLogin(actor: Actor, id: string, email: string) {
    const c = await this.prisma.shopCustomer.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Customer not found');

    const e = email.toLowerCase().trim();
    const [staff, grower, shop] = await Promise.all([
      this.prisma.user.findUnique({ where: { email: e } }),
      this.prisma.customerLogin.findUnique({ where: { email: e } }),
      this.prisma.shopCustomerLogin.findUnique({ where: { email: e } }),
    ]);
    if (staff || grower || (shop && shop.customerId !== id)) {
      throw new BadRequestException(
        'This email is already used by another login.',
      );
    }

    const hash = bcrypt.hashSync(FIRST_PASSWORD, 10);
    /*
     * Upar wali jaanch se email ka pehra lagta hai, magar EK SAATH do
     * darkhwastein aane par dono us se guzar jati hain aur database ka pehra
     * (`email @unique`) chalta hai. Wo inkaar kacha 500 ban kar bahar jata, is
     * liye usay wohi lafz bana diya jata hai jo aaram wali soorat mein jate
     * hain — grower ke login par bhi yehi tareeqa hai.
     */
    try {
    await this.prisma.shopCustomerLogin.upsert({
      where: { customerId: id },
      create: { customerId: id, email: e, passwordHash: hash },
      /*
       * Dobara banane par password bhi naya.
       *
       * Ye raasta us waqt chalta hai jab customer apna password bhool
       * jaye. Sirf email badal dena us ka masla hal nahi karta.
       */
      update: {
        email: e,
        passwordHash: hash,
        passwordSet: false,
        active: true,
        tokenVersion: { increment: 1 },
      },
    });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new BadRequestException(
          'This email is already used by another login.',
        );
      }
      throw err;
    }

    await this.events.log(actor, {
      verb: 'set up account access for',
      icon: 'user',
      tone: 'info',
      action: AuditAction.UPDATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Account access',
      oldValue: '—',
      newValue: e,
      notify: null,
    });

    return this.getLogin(id);
  }

  /** Login chaalu ya band — row rehti hai, taake dobara banani na pare. */
  async setLoginActive(actor: Actor, id: string, active: boolean) {
    const c = await this.prisma.shopCustomer.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Customer not found');
    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { customerId: id },
    });
    if (!login) throw new NotFoundException('This customer has no login yet.');

    await this.prisma.shopCustomerLogin.update({
      where: { customerId: id },
      /*
       * Band karte hi khula hua session bhi band.
       *
       * Sirf `active` jhoota karne se pehle se logged-in phone chalta
       * rehta — aur band karne ka maqsad hi yehi hota hai ke wo ruk jaye.
       */
      data: { active, tokenVersion: { increment: 1 } },
    });

    await this.events.log(actor, {
      verb: active ? 'turned on account access for' : 'turned off account access for',
      icon: 'shield',
      tone: active ? 'info' : 'danger',
      action: AuditAction.UPDATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Account access',
      oldValue: active ? 'off' : 'on',
      newValue: active ? 'on' : 'off',
      notify: null,
    });

    return this.getLogin(id);
  }

  /**
   * Login bilkul mita dena.
   *
   * "Band karna" aur "mitana" do alag baatein hain, aur dono ki apni jagah
   * hai. Band karna waqti hai — row rehti hai, email apni jagah, aur baad
   * mein ek dab se chalu ho jata hai. Mitana aakhri hai: email bhi azad ho
   * jati hai, taake wohi Gmail kisi aur customer par lagayi ja sake.
   *
   * Khata is se BILKUL nahi chhirhta — bill, adaigi, baqaya sab apni jagah
   * rehte hain. Sirf andar aane ka rasta khatam hota hai.
   */
  async removeLogin(actor: Actor, id: string) {
    const c = await this.prisma.shopCustomer.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Customer not found');

    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { customerId: id },
    });
    if (!login) throw new NotFoundException('This customer has no login.');

    await this.prisma.shopCustomerLogin.delete({ where: { customerId: id } });

    await this.events.log(actor, {
      verb: 'removed account access for',
      icon: 'trash',
      tone: 'danger',
      action: AuditAction.DELETE,
      entity: `Shop customer · ${c.name}`,
      field: 'Account access',
      oldValue: login.email,
      newValue: '—',
      notify: null,
    });

    return { login: null };
  }

  async setCreditLimit(actor: Actor, id: string, limit: number) {
    const c = await this.prisma.shopCustomer.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('Customer not found');

    const next = r2(Math.max(0, limit));
    await this.prisma.shopCustomer.update({
      where: { id },
      data: { creditLimit: next },
    });

    await this.events.log(actor, {
      verb: next > 0 ? 'set a credit limit for' : 'removed the credit limit for',
      icon: 'shield',
      tone: 'gold',
      amount: next,
      action: AuditAction.UPDATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Credit limit',
      oldValue: c.creditLimit > 0 ? money(c.creditLimit) : 'no limit',
      newValue: next > 0 ? money(next) : 'no limit',
      notify: null,
    });

    /*
     * Nayi hadd pehle se paar ho sakti hai.
     *
     * `-1` is liye ke `checkLimit` ka pehra 'pehle andar tha, ab bahar hai'
     * par lagta hai. Hadd LIKHTE waqt sawal doosra hai: kya ab ye bahar
     * hai? Us ke liye "pehle andar tha" maan kar chalna theek hai.
     */
    if (next > 0) await this.checkLimit(actor, id, -1);

    return this.findOne(id);
  }

  async addCharge(actor: Actor, customerId: string, dto: CreateShopChargeDto) {
    this.noWriteOnKhata(customerId);
    // Charge se PEHLE ka baqaya — hadd isi se paar hoti hui nazar aati hai
    const beforeBalance = await this.balanceOf(customerId);
    // Offline darj hui entry dobara upload ho gayi — wahi udhaar do dafa na chare
    if (dto.id) {
      const already = await this.prisma.shopCustomerCharge.findUnique({
        where: { id: dto.id },
      });
      if (already) return this.findOne(customerId);
    }
    const c = await this.prisma.shopCustomer.findUnique({
      where: { id: customerId },
    });
    if (!c) throw new NotFoundException('Customer not found');

    /*
     * Dukaan ne ye raqam AAJ kharch bhi ki ya sirf khate par charhi?
     *
     *   purana baqaya    sirf khate par — paisa aaj nikla hi nahi
     *   rickshaw karaya  dukaan ne apni jeb se diya — golak ya bank se
     *                    nikla, aur customer ke khate par bhi charha
     *
     * Dono ek hi qatar hain (customer ka baqaya barhta hai), magar paisay ke
     * lihaz se bilkul alag. Ek hi tarah likhne se ya to purana baqaya golak
     * se kaat deta, ya karaya daraz mein para nazar aata rehta.
     */
    const spent = !!dto.paidOut;
    const method = spent
      ? (dto.method ?? SalePayment.CASH)
      : SalePayment.CASH;
    const bankId =
      spent && method === SalePayment.ONLINE && dto.bankAccountId
        ? dto.bankAccountId
        : null;
    if (bankId) await this.banks.requireOpen(bankId);
    if (spent && method === SalePayment.ONLINE && !bankId) {
      throw new BadRequestException(
        'Choose the bank account the money went from.',
      );
    }

    const x = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shopCustomerCharge.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          customerId,
          amount: dto.amount,
          note: dto.note?.trim() || 'Balance added',
          paidOut: spent ? dto.amount : 0,
          method,
          bankAccountId: bankId,
          date: dto.date ? new Date(dto.date) : new Date(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      /*
       * Online par paisa account se nikla — wahan darj.
       *
       * Cash par yahan kuch nahi banta: wo golak se nikalta hai, aur golak ka
       * hisaab `common/cash/till.service.ts` mein hai. Bank ki entry banane se
       * wo paisa do jagah gina jata.
       */
      if (bankId) {
        await this.banks.record(tx, {
          accountId: bankId,
          direction: BankDirection.OUT,
          amount: dto.amount,
          note: `${row.note} — ${c.name}`,
          srcType: 'shopCustomerCharge',
          srcId: row.id,
          date: row.date,
          actor,
        });
      }
      return row;
    });

    await this.events.log(actor, {
      verb: 'added balance for a shop customer',
      icon: 'clock',
      tone: 'gold',
      amount: dto.amount,
      shopCustomerId: customerId,
      custName: c.name,
      action: AuditAction.CREATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Balance',
      newValue: `${x.note} · ${money(dto.amount)}`,
      srcType: 'shopCustomerCharge',
      srcId: x.id,
      /*
       * Counter par is ki alag khabar nahi jati — wo entry wahin ki wahin
       * saamne hoti hai. Magar CUSTOMER ke liye ye us ke khate par charha
       * hua hindsa hai, aur us ka usay pata chalna chahiye.
       *
       * `EventsService` sirf `notify` mojood hone par itla banata hai, is
       * liye yahan `null` ki jagah asli khabar likhi hai.
       */
      notify: {
        title: dto.paidOut ? 'Paid on your behalf' : 'Added to your account',
        body: `${x.note} · ${money(dto.amount)}`,
        icon: 'clock',
        tone: 'gold',
        navScreen: 'shop-customers',
        detail: [
          { l: 'What', v: x.note },
          { l: 'Amount', v: money(dto.amount) },
        ],
      },
    });

    // Hadd paar ho gayi to khabar — rok nahi
    await this.checkLimit(actor, customerId, beforeBalance);

    return this.findOne(customerId);
  }

  async removeCharge(actor: Actor, id: string) {
    const x = await this.prisma.shopCustomerCharge.findUnique({
      where: { id },
      include: { customer: true },
    });
    if (!x) throw new NotFoundException('Entry not found');

    const { customer, ...row } = x;
    await this.bin.stash(actor, {
      kind: 'shopCustomerCharge',
      title: `Balance · ${money(x.amount)}`,
      sub: `${customer.name}${x.note ? ' · ' + x.note : ''}`,
      amount: x.amount,
      main: row,
    });
    await this.prisma.$transaction(async (tx) => {
      /*
       * Bank se nikla hua paisa bhi wapas.
       *
       * Ye qatar sirf khate ka hisaab nahi hoti: agar dukaan ne is par
       * waqai paisa nikala tha (jaise rickshaw ka karaya, account se), to
       * bank mein us ki apni entry bani hoti hai. Us ko chhore baghair
       * qatar mitane se bank ka balance us kharche ka bojh uthata rehta jo
       * ab kahin darj hi nahi — aur wo farq mahine baad, hisaab milate waqt
       * khulta hai, jab us ki jarh dhoondna sab se mushkil hota hai.
       *
       * `forget()` un qatarein par kuch nahi karta jin ki koi bank entry hai
       * hi nahi, is liye purane baqaye par ye be-zarar hai.
       */
      await this.banks.forget(tx, 'shopCustomerCharge', id);
      await tx.shopCustomerCharge.delete({ where: { id } });
    });
    await this.events.purge('shopCustomerCharge', x.id, {
      at: x.createdAt,
      amount: x.amount,
      navScreen: 'shop-customers',
      bodyContains: money(x.amount),
    });
    await this.events.log(actor, {
      verb: 'deleted a shop customer balance entry',
      icon: 'trash',
      tone: 'danger',
      amount: x.amount,
      action: AuditAction.DELETE,
      entity: `Shop customer · ${customer.name}`,
      field: 'Balance',
      oldValue: money(x.amount),
      notify: null,
    });
    return this.findOne(x.customerId);
  }

  async update(actor: Actor, id: string, dto: UpdateShopCustomerDto) {
    this.noWriteOnKhata(id);
    const existing = await this.prisma.shopCustomer.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Customer not found');
    const c = await this.prisma.shopCustomer.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
    await this.events.log(actor, {
      verb: 'updated a shop customer',
      icon: 'edit',
      tone: 'info',
      action: AuditAction.UPDATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Record',
      oldValue: existing.name,
      newValue: c.name,
      srcType: 'shopCustomer',
      srcId: c.id,
      notify: null,
    });
    return this.findAll();
  }

  /**
   * Customer hatana — us ke bill aur wasooli bhi saath jate hain, warna paisa
   * kisi aise khate mein para reh jata jo maujood hi nahi.
   *
   * Bill jate waqt becha hua maal wapas stock mein aata hai, bilkul waise hi
   * jaise bill khud delete karne par.
   */
  async remove(actor: Actor, id: string) {
    this.noWriteOnKhata(id);
    const c = await this.prisma.shopCustomer.findUnique({
      where: { id },
      include: {
        sales: { include: { items: true } },
        payments: true,
        charges: true,
      },
    });
    if (!c) throw new NotFoundException('Customer not found');

    const { sales, payments, charges, ...row } = c;
    const saleOps = await this.saleLink.deleteOps(sales);

    await this.bin.stash(actor, {
      kind: 'shopCustomer',
      title: `Shop customer · ${c.name}`,
      sub: `${c.code}${c.phone ? ' · ' + c.phone : ''}`,
      amount: null,
      main: row,
      mirrors: {
        ...this.saleLink.binMirrors(sales),
        ...(payments.length ? { shopCustomerPayment: payments } : {}),
        ...(charges.length ? { shopCustomerCharge: charges } : {}),
      },
    });

    // Payments aur charges customer ke saath khud cascade ho jate hain
    await this.prisma.$transaction([
      ...saleOps,
      this.prisma.shopCustomer.delete({ where: { id } }),
    ]);

    await this.events.purge('shopCustomer', c.id, {
      at: c.createdAt,
      bodyContains: c.name,
    });
    for (const s of sales) {
      await this.events.purge('sale', s.id, {
        at: s.createdAt,
        amount: s.total,
        navScreen: 'sales',
        bodyContains: s.billNo,
      });
    }

    await this.events.log(actor, {
      verb: 'deleted a shop customer',
      icon: 'trash',
      tone: 'danger',
      action: AuditAction.DELETE,
      entity: `Shop customer · ${c.name}`,
      field: 'Record',
      oldValue: `${c.name} · ${c.code}`,
      notify: {
        title: 'Shop customer deleted',
        body: `${c.name} · ${sales.length} bill${sales.length === 1 ? '' : 's'}`,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'shop-customers',
      },
    });
    return this.findAll();
  }

  // ---------------------------- wasooli ----------------------------

  async addPayment(actor: Actor, customerId: string, dto: CreateShopPaymentDto) {
    this.noWriteOnKhata(customerId);
    // Offline hui wasooli dobara upload ho gayi — wahi paisa do dafa na ginay
    if (dto.id) {
      const already = await this.prisma.shopCustomerPayment.findUnique({
        where: { id: dto.id },
      });
      if (already) return this.findOne(customerId);
    }
    const c = await this.prisma.shopCustomer.findUnique({
      where: { id: customerId },
    });
    if (!c) throw new NotFoundException('Customer not found');
    if (dto.method === SalePayment.CREDIT) {
      throw new BadRequestException(
        'A payment must be cash or online — credit is what is being paid off.',
      );
    }

    // Cash wasooli daraz mein girti hai — khuli dukaan par hi
    if ((dto.method ?? SalePayment.CASH) === SalePayment.CASH) {
      await this.till.requireOpenAt(
        dto.date ? new Date(dto.date) : new Date(),
        'record the payment',
      );
    }

    // Online wasooli kisi asli account mein girti hai
    const bankId =
      (dto.method ?? SalePayment.CASH) === SalePayment.ONLINE && dto.bankAccountId
        ? dto.bankAccountId
        : null;
    if (bankId) await this.banks.requireOpen(bankId);

    const p = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shopCustomerPayment.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          customerId,
          amount: dto.amount,
          method: dto.method ?? SalePayment.CASH,
          bankAccountId: bankId,
          note: dto.note ?? '',
          date: dto.date ? new Date(dto.date) : new Date(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.IN,
        amount: dto.amount,
        note: `Payment from ${c.name}`,
        srcType: 'shopCustomerPayment',
        srcId: row.id,
        date: row.date,
        actor,
      });
      return row;
    });

    await this.events.log(actor, {
      verb: 'received a payment from a shop customer',
      icon: 'wallet',
      tone: 'green',
      amount: dto.amount,
      // Customer ke apne phone par bhi — wo us ke khate ki baat hai
      shopCustomerId: customerId,
      custName: c.name,
      action: AuditAction.CREATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Payment',
      newValue: money(dto.amount),
      srcType: 'shopCustomerPayment',
      srcId: p.id,
      notify: {
        title: 'Payment received',
        body: `${c.name} · ${money(dto.amount)}`,
        icon: 'wallet',
        tone: 'green',
        navScreen: 'shop-customers',
      },
    });
    return this.findOne(customerId);
  }

  /**
   * Customer ne seedha supplier ko paisa bhej diya — hamari taraf se.
   *
   * Aisa tab hota hai jab customer ne hamein dena ho aur hamein supplier
   * ko. Customer ko supplier ka account de diya jata hai, wo seedha wahin
   * bhej deta hai, aur DO khate ek saath chuk jate hain:
   *
   *   - customer ka hamare saath  (us ka baqaya utna kam)
   *   - hamara supplier ke saath  (hamara denda utna kam)
   *
   * HAMARE BANK SE KUCH NAHI NIKALTA. Is liye dono taraf `bankAccountId`
   * khali rakha jata hai — `banks.record` khali account par kuch nahi
   * banata, aur bank ka balance waise ka waisa rehta hai. Yahi is poore
   * kaam ka asal nuqta hai: paisa hamare paas se guzarta hi nahi.
   *
   * Dono qatarein EK hi transaction mein banti hain. Aadha kaam ho jana
   * yahan sab se khatarnak soorat hoti: ek khata chuk jata aur doosra
   * bhara reh jata, aur farq mahinon baad khulta.
   */
  async payToSupplier(actor: Actor, customerId: string, dto: PayToSupplierDto) {
    this.noWriteOnKhata(customerId);
    const c = await this.prisma.shopCustomer.findUnique({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Shop customer not found');
    if (!c.active) throw new BadRequestException('This customer is not active.');

    const sup = await this.prisma.supplier.findUnique({ where: { id: dto.supplierId } });
    if (!sup) throw new NotFoundException('Supplier not found');
    if (!sup.active) throw new BadRequestException('This supplier is not active.');

    const when = dto.date ? new Date(dto.date) : new Date();
    const note = dto.note ?? '';

    const { pay, sp } = await this.prisma.$transaction(async (tx) => {
      // ---- customer ka khata ----
      const pay = await tx.shopCustomerPayment.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          customerId,
          amount: dto.amount,
          // Online hi hai — magar hamare kisi account mein nahi aaya,
          // is liye `bankAccountId` khali. Isi se koi BankEntry nahi banti.
          method: SalePayment.ONLINE,
          bankAccountId: null,
          viaSupplierId: sup.id,
          fromBankName: dto.fromBankName,
          fromAccountTitle: dto.fromAccountTitle,
          reference: dto.reference,
          note,
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });

      // ---- supplier ka khata ----
      const sp = await tx.supplierPayment.create({
        data: {
          supplierId: sup.id,
          amount: dto.amount,
          method: SalePayment.ONLINE,
          bankAccountId: null,
          viaShopCustomerId: c.id,
          toBankName: dto.toBankName,
          toAccountTitle: dto.toAccountTitle,
          toAccountNo: dto.toAccountNo ?? '',
          note: note || `Paid by ${c.name} on our behalf`,
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });

      return { pay, sp };
    });

    await this.events.log(actor, {
      verb: 'settled a supplier through a shop customer',
      icon: 'wallet',
      tone: 'green',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Paid to supplier',
      newValue: `${money(dto.amount)} → ${sup.name}`,
      srcType: 'shopCustomerPayment',
      srcId: pay.id,
      notify: {
        title: 'Paid to supplier',
        body: `${c.name} → ${sup.name} · ${money(dto.amount)}`,
        icon: 'wallet',
        tone: 'green',
        navScreen: 'shop-customers',
      },
    });

    return { ...(await this.findOne(customerId)), supplierPaymentId: sp.id };
  }

  /**
   * Wohi banda dono taraf — us se liye hue maal ki qeemat us ke denday se.
   *
   * KOI PAISA KAHIN SE NAHI JATA. Na daraz se, na kisi account se. Sirf do
   * khaton ka farq kam hota hai: un ka hamein dena bhi utna kam, hamara un
   * ko dena bhi utna kam.
   *
   * Ye `payToSupplier` ka bhai hai, magar alag method is liye ke wahan
   * paisa WAQAI jata hai — customer apne bank se hamare supplier ko bhejta
   * hai, aur us ke liye bank ka naam, account ka title aur hawala teenon
   * lazmi hain (bina hawale ke supplier ko pata hi nahi chalta ke raqam kis
   * ke khate mein daalni hai). Yahan wo khane bharna jhoot hoga: aisi koi
   * transfer hui hi nahi.
   *
   * `bankAccountId` dono taraf khali — isi se koi BankEntry nahi banti, aur
   * golak ka hisaab bhi in qatarein ko nahi ginta (dekhein till.service:
   * wahan cash wali qatarein hi ginti hain, aur supplier ki taraf
   * `viaShopCustomerId` wali qatar alag se nikal di jati hai).
   */
  async offsetWithSupplier(
    actor: Actor,
    customerId: string,
    x: { supplierId: string; amount: number; note: string; date?: Date },
  ) {
    const c = await this.prisma.shopCustomer.findUnique({ where: { id: customerId } });
    if (!c) throw new NotFoundException('Shop customer not found');
    const sup = await this.prisma.supplier.findUnique({ where: { id: x.supplierId } });
    if (!sup) throw new NotFoundException('Supplier not found');

    const when = x.date ?? new Date();
    const { pay } = await this.prisma.$transaction(async (tx) => {
      // Un ka hamein dena utna kam
      const pay = await tx.shopCustomerPayment.create({
        data: {
          customerId,
          amount: x.amount,
          method: SalePayment.ONLINE,
          bankAccountId: null,
          viaSupplierId: sup.id,
          note: x.note,
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      // Hamara un ko dena bhi utna kam
      await tx.supplierPayment.create({
        data: {
          supplierId: sup.id,
          amount: x.amount,
          method: SalePayment.ONLINE,
          bankAccountId: null,
          viaShopCustomerId: c.id,
          note: x.note,
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      return { pay };
    });

    await this.events.log(actor, {
      verb: 'took stock against their account',
      icon: 'refresh',
      tone: 'info',
      amount: x.amount,
      action: AuditAction.CREATE,
      entity: `Shop customer · ${c.name}`,
      field: 'Off their account',
      newValue: `${money(x.amount)} · ${sup.name}`,
      srcType: 'shopCustomerPayment',
      srcId: pay.id,
      notify: {
        title: 'Stock taken against their account',
        body: `${c.name} · ${money(x.amount)}`,
        icon: 'refresh',
        tone: 'info',
        navScreen: 'shop-customers',
      },
    });
    return pay;
  }

  async removePayment(actor: Actor, id: string) {
    const p = await this.prisma.shopCustomerPayment.findUnique({
      where: { id },
      include: { customer: true },
    });
    if (!p) throw new NotFoundException('Payment not found');

    const { customer, ...row } = p;
    await this.bin.stash(actor, {
      kind: 'shopCustomerPayment',
      title: `Payment · ${money(p.amount)}`,
      sub: customer.name,
      amount: p.amount,
      main: row,
    });
    await this.prisma.$transaction(async (tx) => {
      // Account mein aaya hua paisa bhi wapas — warna balance us wasooli ka
      // dikhata rehta jo ab hai hi nahi
      await this.banks.forget(tx, 'shopCustomerPayment', id);
      await tx.shopCustomerPayment.delete({ where: { id } });
    });
    await this.events.purge('shopCustomerPayment', p.id, {
      at: p.createdAt,
      amount: p.amount,
      navScreen: 'shop-customers',
      bodyContains: money(p.amount),
    });
    await this.events.log(actor, {
      verb: 'deleted a shop customer payment',
      icon: 'trash',
      tone: 'danger',
      amount: p.amount,
      action: AuditAction.DELETE,
      entity: `Shop customer · ${customer.name}`,
      field: 'Payment',
      oldValue: money(p.amount),
      notify: null,
    });
    return this.findOne(p.customerId);
  }
}
