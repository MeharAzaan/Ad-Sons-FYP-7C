import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuditAction,
  BankDirection,
  ReturnReason,
  SalePayment,
  ShopPurchase,
  TxKind,
} from '@prisma/client';
import { BanksService } from '../banks/banks.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { RecycleBinService } from '../recycle-bin/recycle-bin.service';
import { SaleLinkService } from '../common/sale-link/sale-link.service';
import { money } from '../common/util/format';
import { CustomersService } from '../customers/customers.service';
import { CounterService } from '../common/counter/counter.service';
import { TillService } from '../common/cash/till.service';
import {
  CreateShopPaymentDto,
  CreateShopPurchaseDto,
  ReturnShopPurchaseDto,
} from './dto/shop.dto';
import { RETURN_REASON_LABEL } from '../common/returns/return-note';
import { KHATA_MONEY_OUT, KHATA_ALWAYS_CASH } from '../common/khata/kinds';

/** Paisa do hindson tak — beech ka farq khate par jama nahi hona chahiye */
const r2 = (n: number) => Math.round(n * 100) / 100;

const ITEM_LABEL: Record<string, string> = {
  cash: 'Cash',
  fert: 'Fertilizer',
  diesel: 'Diesel',
  spray: 'Spray',
  bill: 'Bill Payment',
  fare: 'Rickshaw Fare',
  cheque: 'Cheque',
  // Purani udhaar jo pehle register par chal rahi thi (opening baqaya).
  // NOTE: sirf nayi rows par lagta hai — purani rows par "Purani Baqaya" hi rahega.
  baqaya: 'Opening Balance',
  // POS se udhaar par bika hua saman
  shop: 'Shop Sale',
  // Grower ne maal wapas kiya — manfi row, dena kam karti hai
  return: 'Return',
};

const KIND_FROM_ITEM: Record<string, TxKind> = {
  cash: TxKind.CASH,
  fert: TxKind.FERT,
  spray: TxKind.SPRAY,
  bill: TxKind.BILL,
  diesel: TxKind.DIESEL,
  fare: TxKind.FARE,
  cheque: TxKind.CHEQUE,
  shop: TxKind.SHOP,
};

/**
 * Wo entries jin mein dukaan se paisa WAQAI nikalta hai.
 *
 * Baqi qismein (fert, spray, shop) maal ki hain — maal already stock se gaya,
 * paisa nahi. Aur `baqaya` purana hisaab hai jo pehle hi ho chuka. In par
 * golak ya bank ko chherna ghalat hoga.
 */
const MONEY_OUT = new Set<string>(KHATA_MONEY_OUT);

/** Cash wali entry apni tareef se hi cash hai — us par online ka sawal nahi. */
const ALWAYS_CASH = KHATA_ALWAYS_CASH;

/**
 * Wo qismein jin mein dukaan ka apna maal jata hai.
 *
 * `shop` yahan nahi hai: wo POS ke bill se banti hai aur us ka stock bill
 * bante hi utar chuka hota hai. Yahan dobara ghatana maal do dafa nikal
 * dega.
 */
const GOODS_FROM_STOCK = new Set(['fert', 'spray']);

/**
 * Wo qismein jin ki wapasi PAISE ki shakal mein hoti hai, maal ki nahi.
 *
 * `cheque` bhi isi mein hai: us par golak nahi hilta, magar wapasi ka amal
 * bilkul wohi hai — grower ka khata halka, Credit Khata halka.
 *
 * `shop` yahan jaan boojh kar nahi: POS ka udhaar bill apne bill se wapas
 * hota hai, jahan har cheez alag alag nazar aati hai. Aur `baqaya` wapasi
 * ki cheez hai hi nahi — wo purana hisaab hai, aaj ka lenden nahi.
 */
const MONEY_BACK = new Set<string>([...KHATA_MONEY_OUT, 'cheque']);

@Injectable()
export class ShopService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private bin: RecycleBinService,
    private customers: CustomersService,
    private saleLink: SaleLinkService,
    private banks: BanksService,
    private counter: CounterService,
    private till: TillService,
  ) {}

  async get() {
    const [purchases, payments, customers] = await Promise.all([
      this.prisma.shopPurchase.findMany({ orderBy: { date: 'desc' } }),
      this.prisma.shopPayment.findMany({ orderBy: { date: 'desc' } }),
      this.prisma.customer.findMany({
        select: { id: true, name: true, status: true },
      }),
    ]);
    const nameById = new Map(customers.map((c) => [c.id, c.name]));
    // Inactive customers ki entries credit khata mein show nahi hoti
    const inactive = new Set(
      customers.filter((c) => c.status !== 'ACTIVE').map((c) => c.id),
    );
    const visible = (forCustomerId: string | null) =>
      !(forCustomerId && inactive.has(forCustomerId));
    const visPur = purchases.filter((p) => visible(p.forCustomerId));
    const visPay = payments.filter((p) => visible(p.forCustomerId));
    const purT = visPur.reduce((a, p) => a + p.amount, 0);
    const payT = visPay.reduce((a, p) => a + p.amount, 0);

    // Online gayi raqam kis account se — naam sath bhejte hain, warna list par
    // sirf "Online" likha rehta hai aur paisa kahan se nikla ye pata nahi chalta
    const bankIds = [
      ...new Set(visPur.map((p) => p.bankAccountId).filter(Boolean)),
    ] as string[];
    const bankName = new Map<string, string>(
      bankIds.length
        ? (
            await this.prisma.bankAccount.findMany({
              where: { id: { in: bankIds } },
              select: { id: true, name: true },
            })
          ).map((b) => [b.id, b.name])
        : [],
    );

    /*
     * Product ka ASAL naam — talash ke liye.
     *
     * Entry par tafseel us WAQT ke naam se likhi gayi thi (dekhein
     * `addPurchase` — `${product.name} · ${qty} ${unit}`). Product ka naam
     * baad mein badal jaye to us purani qatar par purana naam hi likha reh
     * jata hai, aur naye naam se talash us qatar ko kabhi nahi pakarti —
     * halanke wohi maal hai.
     *
     * Tafseel mein likha naam badla NAHI jata: wo us waqt ka record hai.
     * Naam yahan se alag bheja jata hai, aur talash dono mein dekh leti hai.
     *
     * Product mit chuka ho to khali chala jata hai — purani entry phir bhi
     * apni jagah rehti hai (relation jaan boojh kar nahi rakhi gayi, dekhein
     * `ShopPurchase.productId`).
     */
    const prodIds = [
      ...new Set(visPur.map((p) => p.productId).filter(Boolean)),
    ] as string[];
    const prodName = new Map<string, string>(
      prodIds.length
        ? (
            await this.prisma.product.findMany({
              where: { id: { in: prodIds } },
              select: { id: true, name: true },
            })
          ).map((x) => [x.id, x.name])
        : [],
    );

    return {
      purchases: visPur.map((p) => ({
        ...p,
        bankName: p.bankAccountId ? (bankName.get(p.bankAccountId) ?? '') : '',
        productName: p.productId ? (prodName.get(p.productId) ?? '') : '',
        forName: p.forCustomerId ? (nameById.get(p.forCustomerId) ?? '—') : '—',
        /*
         * Wapasi ka haal — screen par "Returned" ka faisla yahin se hota hai.
         *
         * Do alag baatein hain: poora maal wapas aa gaya, ya thora sa. Ek hi
         * lafz dono par likh dene se banda samajhta hai ke poora aa gaya —
         * aur wo sab se ghalat jagah hai andaze ke liye.
         */
        returnable:
          (GOODS_FROM_STOCK.has(p.itemK) && !!p.productId && p.qty > 0) ||
          (MONEY_BACK.has(p.itemK) && p.amount - p.returnedAmount > 0.009),
        leftQty: r2(p.qty - p.returnedQty),
        leftAmount: r2(p.amount - p.returnedAmount),
        /*
         * Paisa wali qatar par maqdar hoti hi nahi, is liye us ka haal
         * rupay se parha jata hai.
         */
        returnState: MONEY_BACK.has(p.itemK)
          ? p.returnedAmount <= 0
            ? ''
            : p.returnedAmount >= p.amount - 0.009
              ? 'full'
              : 'part'
          : p.returnedQty <= 0
            ? ''
            : p.returnedQty >= p.qty - 0.009
              ? 'full'
              : 'part',
      })),
      payments: visPay.map((p) => ({
        ...p,
        forName: p.forCustomerId ? (nameById.get(p.forCustomerId) ?? '—') : '—',
      })),
      summary: { purchased: purT, paid: payT, remaining: purT - payT },
    };
  }

  async addPurchase(actor: Actor, dto: CreateShopPurchaseDto) {
    const item = ITEM_LABEL[dto.itemK] ?? 'Item';

    /*
     * Maal dukaan ke apne stock se ja raha hai — to stock se utrega bhi.
     *
     * Pehle ye entry sirf ek likha hua naam thi ("DAP") aur rupay. Khata
     * charh jata tha, magar stock wahin ka wahin khara rehta: maal dukaan
     * se ja chuka hota aur software ko lagta rehta ke abhi paas hai. POS
     * ke bill par ye kaam pehle din se ho raha hai; grower ko wohi maal
     * doosre raaste se jaye to hisaab alag nahi hona chahiye.
     */
    const wantsStock = GOODS_FROM_STOCK.has(dto.itemK) && !!dto.productId;
    const product = wantsStock
      ? await this.prisma.product.findUnique({
          where: { id: dto.productId },
          select: { id: true, name: true, unit: true, stockQty: true },
        })
      : null;
    if (wantsStock && !product) {
      throw new NotFoundException('That product no longer exists.');
    }
    const qty = product ? (dto.qty ?? 0) : 0;
    if (product && qty <= 0) {
      throw new BadRequestException('Enter how much was given.');
    }
    const collectorName = dto.collectorName?.trim() || '';
    const collectorRelation = dto.collectorRelation?.trim() || '';

    /*
     * Paisa kahan se nikla.
     *
     * Sirf un qismon par jin mein dukaan se paisa waqai jata hai. Maal wali
     * entries par CASH likha to reh jata hai magar use kahin ginte nahi —
     * warna golak dohra ghat jata (maal ka paisa to pehle hi khareed ke waqt
     * nikal chuka hota hai).
     */
    const movesMoney = MONEY_OUT.has(dto.itemK);
    const method = !movesMoney
      ? SalePayment.CASH
      : ALWAYS_CASH.has(dto.itemK)
        ? SalePayment.CASH
        : dto.method === SalePayment.ONLINE
          ? SalePayment.ONLINE
          : SalePayment.CASH;

    if (method === SalePayment.ONLINE && !dto.bankAccountId) {
      throw new BadRequestException(
        'Choose the account this is paid from.',
      );
    }
    const bankId =
      movesMoney && method === SalePayment.ONLINE ? dto.bankAccountId! : null;
    if (bankId) await this.banks.requireOpen(bankId);

    const when = dto.date ? new Date(dto.date) : new Date();

    // Daraz se paisa sirf khuli dukaan par — dekhein `TillService.requireOpenAt`
    if (movesMoney && method === SalePayment.CASH) {
      await this.till.requireOpenAt(when, 'add the entry');
    }

    // Entry aur bank ki harkat ek sath — ek bane aur doosri na bane, aisa na ho
    const purchase = await this.prisma.$transaction(async (tx) => {
      const row = await tx.shopPurchase.create({
        data: {
          item,
          itemK: dto.itemK,
          forCustomerId: dto.forCustomerId || null,
          amount: dto.amount,
          /*
           * Product chuna gaya ho to tafseel usi se banti hai — haath se
           * likhe naam par chhorne se wohi purani soorat wapas aa jati:
           * khate par "DAP" aur stock par kuch aur.
           */
          detail: product
            ? `${product.name} · ${qty} ${product.unit}`
            : (dto.detail ?? ''),
          productId: product?.id ?? null,
          qty,
          method,
          bankAccountId: bankId,
          collectorName,
          collectorRelation,
          date: when,
          source: actor.source ?? '',
        },
      });
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.OUT,
        amount: dto.amount,
        note: `${item}${row.detail ? ' · ' + row.detail : ''}`,
        srcType: 'shopPurchase',
        srcId: row.id,
        date: when,
        actor,
      });
      /*
       * Stock ghatana — shart ke saath, bilkul POS ke bill ki tarah.
       *
       * Shart database khud parakhta hai, is liye do entries ek hi lamhe
       * mein aayen to dono wahi purana hindsa parh kar dono ghata nahi
       * saktin. Maal na bacha ho to koi row nahi badalti — us soorat mein
       * poori entry ulat jati hai.
       */
      if (product) {
        const hit = await tx.product.updateMany({
          where: { id: product.id, stockQty: { gte: qty } },
          data: { stockQty: { decrement: qty } },
        });
        if (hit.count === 0) {
          throw new BadRequestException(
            `"${product.name}" just ran out — only ${product.stockQty} ${product.unit} were left. Check the stock and try again.`,
          );
        }
      }
      return row;
    });
    const kind = KIND_FROM_ITEM[dto.itemK];
    if (dto.forCustomerId && kind) {
      // Customer ke naam entry => uski ledger/given + activity + notification update
      const txn = await this.customers.createTransaction(
        actor,
        dto.forCustomerId,
        {
          kind,
          amount: dto.amount,
          desc: `${item}${purchase.detail ? ' · ' + purchase.detail : ''}`,
          collectorName,
          collectorRelation,
        },
      );
      // Mirror link — ledger se delete ho to ye row bhi saath jaye (aur ulta bhi)
      await this.prisma.shopPurchase.update({
        where: { id: purchase.id },
        data: { txnId: txn.id },
      });
    } else {
      await this.events.log(actor, {
        verb: 'added shop purchase',
        icon: 'receipt',
        tone: 'gold',
        amount: dto.amount,
        action: AuditAction.CREATE,
        entity: `Shop purchase · ${item}`,
        field: 'Amount',
        newValue: money(dto.amount),
        srcType: 'shopPurchase',
        srcId: purchase.id,
        notify: {
          title: 'Shop purchase recorded',
          body: `${item} · ${money(dto.amount)}`,
          icon: 'receipt',
          tone: 'gold',
          navScreen: 'udhaar',
        },
      });
    }
    return this.get();
  }

  /**
   * Maal wapas aaya — Credit Khata ki entry par wapasi.
   *
   * MITANE KE BAJAYE WAPASI. Entry ho chuki hai: maal gaya tha aur khata
   * charha tha. Mita dene se wo waqia hi ghayab ho jata hai, aur agli dafa
   * hisaab milate waqt dono taraf ke hindse alag nikalte hain. Wapasi wo
   * waqia apni jagah chhorti hai aur us ke upar ek nayi lakeer likhti hai.
   *
   * Teen kaam ek saath: maal stock mein wapas, us ke rupay grower ke khate
   * se utar jayen, aur asal entry par likh jaye ke kitna wapas aaya.
   *
   * Thori bhi ho sakti hai. Grower do bori wapas kar de aur teen rakh le —
   * ye aam baat hai, aur poori wapasi par majboor karna us ko register par
   * likhne par majboor karna hai.
   */
  async returnPurchase(
    actor: Actor,
    id: string,
    dto: ReturnShopPurchaseDto,
  ) {
    const p = await this.prisma.shopPurchase.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Entry not found');

    /*
     * Paisa wali qatar apne raaste par — natija bilkul wahi.
     *
     * Pehle sirf maal wapas ho sakta tha. Naqdi, diesel, bill aur karaya
     * is darwaze se guzar hi nahi sakte the, is liye unhen doosri jagah se
     * ulatna parta tha — aur wahan Credit Khata aur golak chhoot jate the.
     */
    if (MONEY_BACK.has(p.itemK)) return this.returnMoney(actor, p, dto);

    if (!GOODS_FROM_STOCK.has(p.itemK) || !p.productId || p.qty <= 0) {
      throw new BadRequestException(
        'This entry cannot be returned from here.',
      );
    }
    const qtyIn = r2(dto.qty ?? 0);
    if (qtyIn <= 0) {
      throw new BadRequestException('Enter how much is coming back.');
    }
    if (!p.forCustomerId) {
      throw new BadRequestException(
        'This entry is not on any customer account.',
      );
    }
    // Upar ki jaanch ke baad khali nahi ho sakta — magar band closure mein wo
    // baat TypeScript tak nahi pohnchti
    const forCustomerId = p.forCustomerId;
    const product = await this.prisma.product.findUnique({
      where: { id: p.productId },
      select: { id: true, name: true, unit: true },
    });
    if (!product) {
      throw new BadRequestException(
        'That product no longer exists, so the goods cannot go back into stock.',
      );
    }

    const left = r2(p.qty - p.returnedQty);
    const qty = qtyIn;
    if (left <= 0) {
      throw new BadRequestException('This entry has already been returned in full.');
    }
    if (qty > left + 0.009) {
      throw new BadRequestException(
        `Only ${left} ${product.unit} can still come back on this entry.`,
      );
    }

    /*
     * Rupay USI BHAO par jis par maal gaya tha.
     *
     * Aaj ka bhao lene se grower ko wo raqam wapas milti jo us ne di hi
     * nahi thi. Aakhri wapasi par jo bacha hua hissa hai wohi jata hai —
     * warna gol karne ka ek do rupay ka farq khate par para reh jata.
     */
    const full = Math.abs(qty - left) < 0.009;
    const amount = full
      ? r2(p.amount - p.returnedAmount)
      : r2((p.amount * qty) / p.qty);

    const when = dto.date ? new Date(dto.date) : new Date();
    const seasonId = await this.customers.activeSeasonId();
    /*
     * Wajah hamesha likhi jati hai — maal ki wapasi ho ya counter ka sudhar.
     *
     * Hisaab par dono ka asar ek jaisa hai: maal stock mein wapas, khata
     * halka. Is liye hindse dekh kar inhein alag karna mumkin hi nahi, aur
     * sawal hamesha isi par uthta hai — "itna maal wapas kyun aaya?"
     *
     * Yahan talash `returnOfId` se hoti hai, likhe hue jumle se nahi, is
     * liye jumle mein izafa kisi milan ko nahi torta.
     */
    const reason = dto.reason ?? ReturnReason.CUSTOMER;
    const desc =
      `Return · ${product.name} · ${qty} ${product.unit}` +
      ` · ${RETURN_REASON_LABEL[reason]}` +
      (dto.note?.trim() ? ` · ${dto.note.trim()}` : '');

    const { row } = await this.prisma.$transaction(async (tx) => {
      // Maal wapas stock mein
      await tx.product.update({
        where: { id: product.id },
        data: { stockQty: { increment: qty } },
      });
      // Asal entry par nishan — screen par "Returned" isi se banta hai
      await tx.shopPurchase.update({
        where: { id: p.id },
        data: {
          returnedQty: r2(p.returnedQty + qty),
          returnedAmount: r2(p.returnedAmount + amount),
        },
      });
      /*
       * Khate par manfi lakeer — grower ka dena isi se kam hota hai.
       *
       * Qism wohi rehti hai (FERT/SPRAY), sirf raqam manfi. Us se khate ke
       * har khane ka jorh apne aap theek rehta hai: jo maal wapas aa gaya
       * wo us khane se nikal jata hai, kisi alag khane mein para nahi
       * rehta.
       */
      const txn = await tx.transaction.create({
        data: {
          customerId: forCustomerId,
          seasonId,
          kind: KIND_FROM_ITEM[p.itemK],
          amount: -amount,
          desc,
          date: when,
          receipt: await this.counter.txnReceipt(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      const row = await tx.shopPurchase.create({
        data: {
          item: 'Return',
          itemK: 'return',
          forCustomerId,
          txnId: txn.id,
          amount: -amount,
          detail: desc,
          productId: product.id,
          qty,
          returnOfId: p.id,
          date: when,
          source: actor.source ?? '',
        },
      });
      return { row, txn };
    });

    await this.events.log(actor, {
      verb: 'took goods back (credit khata)',
      icon: 'aleft',
      tone: 'info',
      amount,
      customerId: p.forCustomerId,
      action: AuditAction.CREATE,
      entity: `Shop purchase · ${p.item}`,
      field: 'Returned',
      oldValue: `${p.returnedQty} ${product.unit}`,
      newValue: `${r2(p.returnedQty + qty)} of ${p.qty} ${product.unit}`,
      srcType: 'shopPurchase',
      srcId: row.id,
      notify: {
        title: full ? 'Goods returned in full' : 'Goods returned',
        body: `${product.name} · ${qty} ${product.unit} · ${money(amount)}`,
        icon: 'aleft',
        tone: 'info',
        navScreen: 'udhaar',
      },
    });

    return this.get();
  }

  /**
   * Paisa wapas aaya — Credit Khata ki naqdi wali qatar par wapasi.
   *
   * Maal wali wapasi se ek hi farq hai: yahan stock ka sawal nahi. Baqi sab
   * wohi teen kaam — grower ke khate se utre, Credit Khata se utre, aur asal
   * qatar par likh jaye ke kitna wapas aaya.
   *
   * ULTI QATAR PAR KISM WOHI REHTI HAI JO ASAL PAR THI, sirf raqam manfi.
   *
   * Ye baat ahem hai. Golak ka hisaab in hi qismon ko jorh kar banta hai
   * (`KHATA_MONEY_OUT`). Ulti qatar par koi nayi kism likh dene se wapas
   * aaya paisa us jorh se bahar ho jata — grower ka khata to halka ho jata
   * magar daraz ka hindsa utna hi kam para rehta, jabke paisa wapas aa
   * chuka hota. Wohi kism rakhne se dono hindse khud ba khud mil jate hain.
   *
   * `method` bhi asal qatar wala hi: naqdi gayi thi to naqdi wapas (golak
   * charhta hai), account se gayi thi to usi account mein wapas (golak ko
   * haath nahi lagta).
   */
  private async returnMoney(
    actor: Actor,
    p: ShopPurchase,
    dto: ReturnShopPurchaseDto,
  ) {
    if (!p.forCustomerId) {
      throw new BadRequestException(
        'This entry is not on any customer account.',
      );
    }
    const forCustomerId = p.forCustomerId;

    const left = r2(p.amount - p.returnedAmount);
    if (left <= 0.009) {
      throw new BadRequestException(
        'This entry has already been returned in full.',
      );
    }
    /*
     * Raqam na bheji jaye to poori baqi raqam — sab se aam soorat yehi hai
     * aur us par gol karne ka ek do rupay ka farq bhi nahi bachta.
     */
    const amount = dto.amount === undefined ? left : r2(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException('Enter how much is coming back.');
    }
    if (amount > left + 0.009) {
      throw new BadRequestException(
        `Only ${money(left)} can still come back on this entry.`,
      );
    }

    const when = dto.date ? new Date(dto.date) : new Date();
    const seasonId = await this.customers.activeSeasonId();
    const label = ITEM_LABEL[p.itemK] ?? p.item;
    // Wajah yahan bhi — upar maal wali wapasi par jo baat likhi hai, wahi
    const reason = dto.reason ?? ReturnReason.CUSTOMER;
    const desc =
      `Return · ${label}` +
      ` · ${RETURN_REASON_LABEL[reason]}` +
      (dto.note?.trim() ? ` · ${dto.note.trim()}` : '');

    const { row } = await this.prisma.$transaction(async (tx) => {
      // Asal entry par nishan — screen par "Returned" isi se banta hai
      await tx.shopPurchase.update({
        where: { id: p.id },
        data: { returnedAmount: r2(p.returnedAmount + amount) },
      });
      const txn = await tx.transaction.create({
        data: {
          customerId: forCustomerId,
          seasonId,
          kind: KIND_FROM_ITEM[p.itemK],
          amount: -amount,
          desc,
          date: when,
          receipt: await this.counter.txnReceipt(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
          collectorName: '',
          collectorRelation: '',
        },
      });
      const row = await tx.shopPurchase.create({
        data: {
          item: 'Return',
          itemK: p.itemK,
          forCustomerId,
          txnId: txn.id,
          amount: -amount,
          detail: desc,
          method: p.method,
          bankAccountId: p.bankAccountId,
          returnOfId: p.id,
          date: when,
          source: actor.source ?? '',
        },
      });
      // Account se gaya tha to usi account mein wapas
      await this.banks.record(tx, {
        accountId: p.bankAccountId,
        direction: BankDirection.IN,
        amount,
        note: desc,
        srcType: 'shopPurchase',
        srcId: row.id,
        date: when,
        actor,
      });
      return { row, txn };
    });

    const full = r2(p.returnedAmount + amount) >= p.amount - 0.009;
    await this.events.log(actor, {
      verb: 'took money back (credit khata)',
      icon: 'aleft',
      tone: 'info',
      amount,
      customerId: forCustomerId,
      action: AuditAction.CREATE,
      entity: `Shop purchase · ${p.item}`,
      field: 'Returned',
      oldValue: money(p.returnedAmount),
      newValue: money(r2(p.returnedAmount + amount)),
      srcType: 'shopPurchase',
      srcId: row.id,
      notify: {
        title: full ? 'Money returned in full' : 'Money returned',
        body: `${label} · ${money(amount)}`,
        icon: 'aleft',
        tone: 'info',
        navScreen: 'udhaar',
      },
    });

    return this.get();
  }

  async addPayment(actor: Actor, dto: CreateShopPaymentDto) {
    /*
     * Ye adaigi hamesha naqdi hai — us par `method` ka khana hi nahi.
     * Commission Shop ka koi bank account nahi: wahan fasal aati hai, CEO
     * ke paas jati hai, aur CEO cash mein deta hai.
     */
    await this.till.requireOpenAt(
      dto.date ? new Date(dto.date) : new Date(),
      'add the payment',
    );
    const payment = await this.prisma.shopPayment.create({
      data: {
        amount: dto.amount,
        forCustomerId: dto.forCustomerId || null,
        detail: dto.detail ?? '',
        date: dto.date ? new Date(dto.date) : new Date(),
        source: actor.source ?? '',
      },
    });
    await this.events.log(actor, {
      verb: 'paid shop',
      icon: 'wallet',
      tone: 'green',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: 'Shop payment',
      field: 'Amount',
      newValue: money(dto.amount),
      srcType: 'shopPayment',
      srcId: payment.id,
      notify: {
        title: 'Shop payment recorded',
        body: money(dto.amount),
        icon: 'wallet',
        tone: 'green',
        navScreen: 'udhaar',
      },
    });
    return this.get();
  }

  async deletePurchase(actor: Actor, id: string) {
    const p = await this.prisma.shopPurchase.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Entry not found');
    // Customer ki ledger wali mirrored Transaction bhi saath jaye — warna
    // Credit Khata aur customer ka khata alag alag ho jate hain.
    const txn = p.txnId
      ? await this.prisma.transaction.findUnique({ where: { id: p.txnId } })
      : null;
    // Ye row shop ki udhaar sale se bani ho to POS ka bill bhi saath jaye aur
    // becha hua maal stock mein wapas aaye — teenon ek hi waqia hain.
    const sales = await this.saleLink.findByPurchaseIds([p.id]);
    const saleOps = await this.saleLink.deleteOps(sales);
    // Apne stock se gaya hua maal wapas aayega — sirf tab jab product zinda ho
    const backToStock =
      !!p.productId &&
      p.qty > 0 &&
      !!(await this.prisma.product.findUnique({
        where: { id: p.productId },
        select: { id: true },
      }));
    await this.bin.stash(actor, {
      kind: 'shopPurchase',
      title: `${p.item} · ${money(p.amount)}`,
      sub: p.detail || 'Credit Khata',
      amount: p.amount,
      main: p,
      mirrors: {
        ...(txn ? { transaction: [txn] } : {}),
        ...this.saleLink.binMirrors(sales),
      },
    });
    await this.prisma.$transaction([
      ...saleOps,
      ...(txn
        ? [this.prisma.transaction.delete({ where: { id: txn.id } })]
        : []),
      // Entry ja rahi hai to bank se nikla hua paisa bhi wapas — warna account
      // us raqam ka bojh uthaye rehta jo ab kahin darj hi nahi. (Yahan
      // banks.forget nahi bula sakte: saleOps array-form ke ops hain, aur
      // interactive transaction mein wo transaction se bahar chal jate.)
      this.prisma.bankEntry.deleteMany({
        where: { srcType: 'shopPurchase', srcId: id },
      }),
      /*
       * Entry ja rahi hai to maal stock mein wapas — warna mitane se maal
       * gayab ho jata: khata bhi saaf aur stock bhi kam.
       *
       * Product khud delete ho chuka ho to chhor diya jata hai; us par
       * update chalane se poora delete ulat jata.
       */
      ...(backToStock
        ? [
            this.prisma.product.update({
              where: { id: p.productId! },
              data: { stockQty: { increment: p.qty } },
            }),
          ]
        : []),
      this.prisma.shopPurchase.delete({ where: { id } }),
    ]);
    await this.events.purge('shopPurchase', p.id, {
      at: p.createdAt,
      customerId: p.forCustomerId,
      amount: p.amount,
      navScreen: 'udhaar',
      bodyContains: money(p.amount),
    });
    if (txn) {
      await this.events.purge('transaction', txn.id, {
        at: txn.createdAt,
        customerId: txn.customerId,
        amount: txn.amount,
        bodyContains: money(txn.amount),
      });
    }
    for (const s of sales) {
      await this.events.purge('sale', s.id, {
        at: s.createdAt,
        amount: s.total,
        navScreen: 'sales',
        bodyContains: s.billNo,
      });
    }
    await this.events.log(actor, {
      verb: 'deleted shop purchase',
      icon: 'trash',
      tone: 'danger',
      amount: p.amount,
      action: AuditAction.DELETE,
      entity: `Shop purchase · ${p.item}`,
      field: 'Amount',
      oldValue: money(p.amount),
      notify: {
        title: 'Shop entry deleted',
        body: `${p.item} · ${money(p.amount)}`,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'udhaar',
      },
    });
    return this.get();
  }

  async deletePayment(actor: Actor, id: string) {
    const p = await this.prisma.shopPayment.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Entry not found');
    await this.bin.stash(actor, {
      kind: 'shopPayment',
      title: `Credit khata payment · ${money(p.amount)}`,
      sub: p.detail || '',
      amount: p.amount,
      main: p,
    });
    await this.prisma.shopPayment.delete({ where: { id } });
    await this.events.purge('shopPayment', p.id, {
      at: p.createdAt,
      customerId: p.forCustomerId,
      amount: p.amount,
      navScreen: 'udhaar',
      bodyContains: money(p.amount),
    });
    await this.events.log(actor, {
      verb: 'deleted credit khata payment',
      icon: 'trash',
      tone: 'danger',
      amount: p.amount,
      action: AuditAction.DELETE,
      entity: 'Shop payment',
      field: 'Amount',
      oldValue: money(p.amount),
      notify: {
        title: 'Credit khata payment deleted',
        body: money(p.amount),
        icon: 'trash',
        tone: 'danger',
        navScreen: 'udhaar',
      },
    });
    return this.get();
  }
}
