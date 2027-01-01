import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, BankDirection, Prisma, SalePayment } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { RecycleBinService } from '../recycle-bin/recycle-bin.service';
import { BanksService } from '../banks/banks.service';
import { TillService } from '../common/cash/till.service';
import { SidesService } from '../common/sides/sides.service';
import { ShopCustomersService } from '../shop-customers/shop-customers.service';
import { money } from '../common/util/format';
import { lastMonths, monthsAgoStart } from '../common/util/months';
import {
  AddStockDto,
  CreateProductDto,
  CreateSupplierDto,
  PaySupplierDto,
  ReturnStockDto,
  UpdateProductDto,
  UpdateSupplierDto,
} from './dto/product.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class ProductsService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private bin: RecycleBinService,
    private banks: BanksService,
    private shopCustomers: ShopCustomersService,
    private till: TillService,
    private sides: SidesService,
  ) {}

  // ---------------------------- products ----------------------------

  /** Management view — cost price bhi shamil hai. */
  async findAll(query: { search?: string; includeInactive?: string }) {
    const where: Prisma.ProductWhereInput = {};
    if (query.includeInactive !== 'true') where.active = true;
    if (query.search) {
      const s = query.search;
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { code: { contains: s, mode: 'insensitive' } },
        { category: { contains: s, mode: 'insensitive' } },
      ];
    }
    const products = await this.prisma.product.findMany({
      where,
      orderBy: { name: 'asc' },
    });

    const lowStock = products.filter(
      (p) => p.lowStockAt > 0 && p.stockQty <= p.lowStockAt,
    );
    return {
      products,
      summary: {
        count: products.length,
        // Stock ki maliyat cost par (kitna paisa maal mein laga hua hai)
        stockValueCost: r2(
          products.reduce((a, p) => a + p.stockQty * p.costPrice, 0),
        ),
        // Aur agar sab bik jaye to kitna banega
        stockValueSell: r2(
          products.reduce((a, p) => a + p.stockQty * p.sellPrice, 0),
        ),
        lowStockCount: lowStock.length,
        outOfStockCount: products.filter((p) => p.stockQty <= 0).length,
      },
      lowStock: lowStock.map((p) => ({
        id: p.id,
        name: p.name,
        stockQty: p.stockQty,
        lowStockAt: p.lowStockAt,
        unit: p.unit,
      })),
    };
  }

  /**
   * POS (bechne wali screen) ka catalogue — yahan `costPrice` jaan boojh kar
   * NAHI bheja jata. Bechte waqt sirf sell price dikhna chahiye.
   */
  async catalogue() {
    const products = await this.prisma.product.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        category: true,
        unit: true,
        imageUrl: true,
        sellPrice: true,
        stockQty: true,
        updatedAt: true,
      },
    });
    return { products, syncedAt: new Date() };
  }

  async findOne(id: string) {
    const p = await this.prisma.product.findUnique({
      where: { id },
      include: {
        entries: {
          orderBy: { date: 'desc' },
          take: 50,
          include: { supplier: { select: { name: true } } },
        },
      },
    });
    if (!p) throw new NotFoundException('Product not found');
    return p;
  }

  /**
   * Ek hi naam ke do product/supplier na banen.
   *
   * Farq sirf chhote-bare huroof ka ho to bhi wohi cheez hai — "FFC" aur
   * "ffc" counter par ek hi hain. Do ban jayen to stock aur khata do jagah
   * bant jata hai aur kisi ko pata nahi chalta ke kaun sa asli hai.
   *
   * `skipId` update ke liye — apne aap se takrana nahi chahiye.
   */
  private async assertProductNameFree(name: string, skipId?: string) {
    const clean = (name ?? '').trim();
    if (!clean) return;
    const clash = await this.prisma.product.findFirst({
      where: {
        name: { equals: clean, mode: 'insensitive' },
        ...(skipId ? { NOT: { id: skipId } } : {}),
      },
      select: { name: true },
    });
    if (clash) {
      throw new BadRequestException(
        `"${clash.name}" already exists. Add stock to that product instead of making a second one.`,
      );
    }
  }

  private async assertSupplierNameFree(name: string, skipId?: string) {
    const clean = (name ?? '').trim();
    if (!clean) return;
    const clash = await this.prisma.supplier.findFirst({
      where: {
        name: { equals: clean, mode: 'insensitive' },
        ...(skipId ? { NOT: { id: skipId } } : {}),
      },
      select: { name: true },
    });
    if (clash) {
      throw new BadRequestException(
        `Supplier "${clash.name}" already exists. Use that one instead of adding a second.`,
      );
    }
  }

  async create(actor: Actor, dto: CreateProductDto) {
    // Offline bana hua record apna id saath laata hai. Dobara upload ho jaye
    // to chup chaap guzar jao — warna har sync par naya product ban jata.
    if (dto.id) {
      const already = await this.prisma.product.findUnique({ where: { id: dto.id } });
      if (already) return this.findAll({});
    }
    if (dto.code) {
      const clash = await this.prisma.product.findUnique({
        where: { code: dto.code },
      });
      if (clash) {
        throw new BadRequestException(
          `Code "${dto.code}" is already used by another product.`,
        );
      }
    }
    await this.assertProductNameFree(dto.name);

    const openingQty = dto.openingQty ?? 0;
    const product = await this.prisma.product.create({
      data: {
        ...(dto.id ? { id: dto.id } : {}),
        name: dto.name,
        code: dto.code || null,
        category: dto.category ?? '',
        unit: dto.unit || 'pcs',
        imageUrl: dto.imageUrl ?? '',
        costPrice: dto.costPrice,
        sellPrice: dto.sellPrice,
        lowStockAt: dto.lowStockAt ?? 0,
        stockQty: openingQty,
      },
    });

    // Product banate waqt hi maal aaya ho to uska stock record bhi bana do —
    // "1 hi jagah se add ho" ka yehi matlab hai.
    if (openingQty > 0) {
      await this.prisma.stockEntry.create({
        data: {
          productId: product.id,
          supplierId: dto.supplierId || null,
          qty: openingQty,
          costPrice: dto.costPrice,
          totalCost: r2(openingQty * dto.costPrice),
          note: dto.stockNote || 'Opening stock',
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
    }

    await this.events.log(actor, {
      verb: 'added shop product',
      icon: 'package',
      tone: 'green',
      action: AuditAction.CREATE,
      entity: `Product · ${product.name}`,
      field: 'Record',
      newValue: `${product.name} · sell ${money(product.sellPrice)}`,
      srcType: 'product',
      srcId: product.id,
      notify: {
        title: 'New product added',
        body: `${product.name} · ${money(product.sellPrice)}`,
        icon: 'package',
        tone: 'green',
        navScreen: 'products',
      },
    });
    return this.findAll({});
  }

  async update(actor: Actor, id: string, dto: UpdateProductDto) {
    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Product not found');
    if (dto.code && dto.code !== existing.code) {
      const clash = await this.prisma.product.findUnique({
        where: { code: dto.code },
      });
      if (clash) {
        throw new BadRequestException(
          `Code "${dto.code}" is already used by another product.`,
        );
      }
    }
    if (dto.name !== undefined) await this.assertProductNameFree(dto.name, id);
    const p = await this.prisma.product.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.code !== undefined ? { code: dto.code || null } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(dto.unit !== undefined ? { unit: dto.unit } : {}),
        ...(dto.imageUrl !== undefined ? { imageUrl: dto.imageUrl } : {}),
        ...(dto.costPrice !== undefined ? { costPrice: dto.costPrice } : {}),
        ...(dto.sellPrice !== undefined ? { sellPrice: dto.sellPrice } : {}),
        ...(dto.lowStockAt !== undefined ? { lowStockAt: dto.lowStockAt } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
    await this.events.log(actor, {
      verb: 'updated shop product',
      icon: 'edit',
      tone: 'info',
      action: AuditAction.UPDATE,
      entity: `Product · ${p.name}`,
      field: 'Record',
      oldValue: `sell ${money(existing.sellPrice)}`,
      newValue: `sell ${money(p.sellPrice)}`,
      srcType: 'product',
      srcId: p.id,
      notify: null,
    });
    return this.findAll({});
  }

  async remove(actor: Actor, id: string) {
    const p = await this.prisma.product.findUnique({
      where: { id },
      include: { entries: true },
    });
    if (!p) throw new NotFoundException('Product not found');

    const { entries, ...productRow } = p;
    await this.bin.stash(actor, {
      kind: 'product',
      title: `Product · ${p.name}`,
      sub: `${p.stockQty} ${p.unit} in stock · sell ${money(p.sellPrice)}`,
      amount: null,
      main: productRow,
      mirrors: entries.length ? { stockEntry: entries } : {},
    });

    /*
     * Khareed ki qatarein product ke sath khud chali jati hain (cascade) —
     * MAGAR UN KI BANK ENTRIES NAHI.
     *
     * Wo alag table mein hain aur product se juri hui nahi hotin. Pehle wo
     * peeche reh jati thin: product mit jata, us ki khareed bhi, magar account
     * se nikla hua wo paisa para rehta jo kisi khareed ka tha hi nahi. Bank ka
     * hisaab milate waqt wo farq kabhi samajh nahi aata.
     *
     * Isi liye qatarein pehle nikaali jati hain, un ki bank entries hataayi
     * jati hain, aur phir product mit-ta hai — sab ek hi transaction mein,
     * warna beech mein ruk jane par aadha kaam reh jata hai.
     */
    await this.prisma.$transaction(async (tx) => {
      for (const e of entries) await this.banks.forget(tx, 'stockEntry', e.id);
      await tx.product.delete({ where: { id } });
    });
    await this.events.purge('product', p.id, {
      at: p.createdAt,
      navScreen: 'products',
      bodyContains: p.name,
    });
    await this.events.log(actor, {
      verb: 'deleted shop product',
      icon: 'trash',
      tone: 'danger',
      action: AuditAction.DELETE,
      entity: `Product · ${p.name}`,
      field: 'Record',
      oldValue: p.name,
      notify: {
        title: 'Product deleted',
        body: p.name,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'products',
      },
    });
    return this.findAll({});
  }

  // ---------------------------- stock in ----------------------------

  /**
   * Supplier ke paas hamara kitna paisa para hai.
   *
   * Wahi hisaab jo fehrist mein hai — yahan dobara isi liye ke jaanch us waqt
   * karni parti hai jab fehrist saamne nahi hoti. Formula ek hi rakha gaya hai;
   * do jagah do formule waqt ke saath alag ho jate hain.
   */
  private async supplierTopUp(supplierId: string): Promise<number> {
    const [s, bought, paid] = await Promise.all([
      this.prisma.supplier.findUnique({ where: { id: supplierId } }),
      this.prisma.stockEntry.aggregate({ where: { supplierId }, _sum: { totalCost: true } }),
      this.prisma.supplierPayment.aggregate({ where: { supplierId }, _sum: { amount: true } }),
    ]);
    if (!s) return 0;
    /*
     * Jis par ye intezaam likha hi nahi, us ka Top Up sifar hai — chahe us ka
     * balance kitna hi manfi ho. Warna wo raasta un supplieron par bhi khul
     * jata jin ke sath aisa koi intezaam nahi.
     */
    if (!s.allowTopUp) return 0;
    const upfront = await this.prisma.stockEntry.aggregate({
      where: { supplierId },
      _sum: { paidNow: true },
    });
    const balance = r2(
      s.openingBalance +
        (bought._sum.totalCost ?? 0) -
        (upfront._sum.paidNow ?? 0) -
        (paid._sum.amount ?? 0),
    );
    return r2(Math.max(0, -balance));
  }

  async addStock(actor: Actor, productId: string, dto: AddStockDto) {
    if (dto.id) {
      const already = await this.prisma.stockEntry.findUnique({ where: { id: dto.id } });
      if (already) return { ...(await this.findAll({})), check: null };
    }
    const p = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!p) throw new NotFoundException('Product not found');
    if (dto.supplierId) {
      const s = await this.prisma.supplier.findUnique({
        where: { id: dto.supplierId },
      });
      if (!s) throw new BadRequestException('Supplier not found');
    }

    const totalCost = r2(dto.qty * dto.costPrice);

    /*
     * TOP UP se adaigi — paisa pehle hi ja chuka hai.
     *
     * Advance dene ke waqt hi cash daraz se nikal chuka tha (ya bank se). Ab
     * dobara nikalna us paisay ko DO DAFA ginna hota. Is liye yahan `paidNow`
     * sifar rehta hai aur entry `CREDIT` ki shakl mein jati hai: supplier ka
     * denda barhta hai, aur pehle di gayi advance usay utaar deti hai.
     *
     * Balance khud ba khud theek nikalta hai — koi alag hisaab nahi lagana
     * parta, aur isi liye wo kabhi asli balance se alag bhi nahi ho sakta.
     */
    if (dto.useTopUp) {
      if (!dto.supplierId) {
        throw new BadRequestException(
          'Choose the supplier — a Top Up always belongs to someone.',
        );
      }
      const avail = await this.supplierTopUp(dto.supplierId);
      if (avail <= 0) {
        const sup = await this.prisma.supplier.findUnique({
          where: { id: dto.supplierId },
          select: { allowTopUp: true },
        });
        /*
         * Do alag wajahein, aur do alag jawab.
         *
         * "Top Up khatam ho gaya" aur "is supplier ke sath Top Up ka intezaam
         * hi nahi" — ek jaisa paigham dene se banda advance dhoondta rehta
         * hai jo kabhi tha hi nahi.
         */
        throw new BadRequestException(
          sup?.allowTopUp
            ? 'This supplier has no Top Up left.'
            : 'Top Up is not set up for this supplier.',
        );
      }
      /*
       * Top Up manfi mein nahi ja sakta. Jane dene se wo chup chaap udhaar ban
       * jata: screen "Top Up se ada" kehti aur asal mein paisa dena baqi hota.
       */
      if (totalCost > avail) {
        throw new BadRequestException(
          `Only ${money(avail)} is left in the Top Up, and this stock is ${money(totalCost)}.`,
        );
      }
    }

    const method = dto.useTopUp ? SalePayment.CREDIT : (dto.payment ?? SalePayment.CASH);
    // paidNow na aaye to purana tareeqa: udhaar par kuch nahi, warna poora
    let paidNow = r2(
      Math.min(
        totalCost,
        Math.max(
          0,
          dto.useTopUp
            ? 0
            : (dto.paidNow ?? (method === SalePayment.CREDIT ? 0 : totalCost)),
        ),
      ),
    );
    if (paidNow < totalCost && !dto.supplierId) {
      throw new BadRequestException(
        'Choose the supplier — the unpaid amount has to go on someone’s account.',
      );
    }

    /*
     * Qeemat un ke DENDAY se kaatni hai?
     *
     * Ye sirf us supplier par chalta hai jo hamara khata daar bhi hai. Us
     * soorat mein aaj kisi daraz ya account se kuch nahi nikalta: maal poora
     * udhaar par aata hai, aur us ke foran baad wohi raqam dono khaton se
     * kat jati hai — un ka dena bhi utna kam, hamara dena bhi utna kam.
     *
     * Wohi teen-tarfa likhaayi jo "Pay to Supplier" par hoti hai. Yahan
     * dobara likhne ke bajaye wohi raasta bulaya jata hai, warna ek hi
     * hisaab do jagah likha jata aur waqt ke saath dono alag ho jate.
     */
    const settleFrom = dto.settleFromCustomer ? dto.supplierId : null;
    const linked = settleFrom
      ? await this.prisma.shopCustomer.findUnique({
          where: { linkedSupplierId: settleFrom },
          select: { id: true, name: true, active: true },
        })
      : null;
    if (dto.settleFromCustomer && !linked) {
      throw new BadRequestException(
        'This supplier is not linked to a shop customer, so nothing can come off their account.',
      );
    }
    // Un ke khate se kat rahi hai to aaj kahin se paisa nikalta hi nahi
    if (linked) paidNow = 0;

    // Online adaigi kisi asli account se nikalti hai — cash ya udhaar par
    // bank ka koi taluq nahi
    const paidMethod = paidNow <= 0 ? SalePayment.CREDIT : method;

    // Khareed ka cash daraz se nikalta hai — khuli dukaan par hi
    if (paidNow > 0 && paidMethod === SalePayment.CASH) {
      await this.till.requireOpenAt(
        dto.date ? new Date(dto.date) : new Date(),
        'add the purchase',
      );
    }
    const bankId =
      paidMethod === SalePayment.ONLINE && dto.bankAccountId
        ? dto.bankAccountId
        : null;
    if (bankId) await this.banks.requireOpen(bankId);

    await this.prisma.$transaction(async (tx) => {
      const entry = await tx.stockEntry.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          productId,
          supplierId: dto.supplierId || null,
          qty: dto.qty,
          costPrice: dto.costPrice,
          totalCost,
          // Khareed ke record par bikri ka bhao bhi — warna baad mein bhao
          // badal jaye to purani khareed ka munafa ghalat nazar aata hai
          sellPrice: dto.sellPrice ?? p.sellPrice,
          paidNow,
          fromTopUp: !!dto.useTopUp,
          // Kuch bhi na diya ho to poora udhaar
          payment: paidMethod,
          bankAccountId: bankId,
          note: dto.note ?? '',
          date: dto.date ? new Date(dto.date) : new Date(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      /*
       * LAAGAT MILWAN HOTI HAI — aakhri khareed poora stock nahi badalti.
       *
       * Pehle yahan seedha `costPrice: dto.costPrice` tha: jo bhao aaj likha
       * jaye, wohi poore stock ki laagat ban jata. Aam khareed par wo theek
       * lagta hai, magar ek soorat mein wo hisaab ulat deta hai:
       *
       *   84 bottle supplier se 4,003 par aayin.
       *   Phir ek walk-in apni 2 bottle wapas bech gaya — 4,400 par, kyunki
       *   us ne wohi daam diya tha.
       *
       * Us do-bottle ki entry ne poori 31 bottle ki laagat 4,400 kar di, aur
       * bikri ka munafa sifar nazar aane laga. Hindsa bharpoor lagta tha, bas
       * asal se 400 rupay per bottle upar tha.
       *
       * Milwan laagat wo nahi hone deti: jo maal para hai us ki laagat wohi
       * rehti hai jo us par lagi, aur nayi khareed apne hisse ke barabar hi
       * us ko hilati hai. Upar wali misaal mein 4,400 ke bajaye ~4,029.
       *
       * Do soorton mein milaya nahi jata, kyunki milane ke liye kuch hai hi
       * nahi: stock khatam ho chuka ho (ya manfi ho), ya purani laagat likhi
       * hi na gayi ho. Un par nayi khareed ka bhao seedha lagta hai.
       *
       * Stock yahin, isi lamhe mein parha jata hai — bahar se laya hua hindsa
       * do khareedein ek sath hone par purana ho chuka hota hai.
       */
      const live = await tx.product.findUnique({
        where: { id: productId },
        select: { stockQty: true, costPrice: true },
      });
      const oldQty = live?.stockQty ?? 0;
      const oldCost = live?.costPrice ?? 0;
      const blended =
        oldQty > 0 && oldCost > 0
          ? r2((oldQty * oldCost + dto.qty * dto.costPrice) / (oldQty + dto.qty))
          : dto.costPrice;

      // Naya maal aaya: quantity barhi, aur laagat milwan hindse par
      await tx.product.update({
        where: { id: productId },
        data: {
          stockQty: { increment: dto.qty },
          costPrice: blended,
          ...(dto.sellPrice !== undefined ? { sellPrice: dto.sellPrice } : {}),
          // Tasveer sirf tab chhero jab bheji gayi ho — warna khali qadar
          // purani tasveer mita deti
          ...(dto.imageUrl ? { imageUrl: dto.imageUrl } : {}),
        },
      });
      // Jitna paisa us waqt diya, utna hi account se nikla — poora totalCost
      // nahi, kyunki baqi supplier ke khate par chala jata hai
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.OUT,
        amount: paidNow,
        note: `Stock in · ${p.name}`,
        srcType: 'stockEntry',
        srcId: entry.id,
        date: entry.date,
        actor,
      });
    });

    /*
     * Maal andar aa chuka — ab dono khaton se raqam kaat do.
     *
     * Bill ke BAAD, alag se: maal aane ka record apni jagah poora rehna
     * chahiye. Us ke andar milane se khareed ki qatar par wo raqam "us waqt
     * di gayi" bun kar likhi jati, jabke paisa kahin se gaya hi nahi.
     */
    if (linked) {
      await this.shopCustomers.offsetWithSupplier(actor, linked.id, {
        supplierId: dto.supplierId!,
        amount: totalCost,
        note: `Stock in · ${p.name} · ${dto.qty} ${p.unit}`,
        date: dto.date ? new Date(dto.date) : undefined,
      });
    }

    await this.events.log(actor, {
      verb: 'added stock',
      icon: 'down',
      tone: 'gold',
      amount: totalCost,
      action: AuditAction.CREATE,
      entity: `Stock in · ${p.name}`,
      field: 'Quantity',
      newValue: `${dto.qty} ${p.unit} · ${money(totalCost)}`,
      srcType: 'stockEntry',
      srcId: productId,
      notify: {
        title: 'Stock received',
        body: `${p.name} · ${dto.qty} ${p.unit}`,
        icon: 'down',
        tone: 'gold',
        navScreen: 'products',
      },
    });

    const one = await this.findOne(productId);
    return { ...one, check: await this.checkAgainstDeclared(p.id, p.name, p.unit) };
  }

  /**
   * Admin ki darj ki hui maqdar CEO ke elaan se milti hai ya nahi.
   *
   * Agar CEO ne is product ka koi purchase declare hi nahi kiya to kuch nahi
   * kehna — har product ke liye elaan lazmi nahi.
   */
  private async checkAgainstDeclared(productId: string, name: string, unit: string) {
    const [decls, entries] = await Promise.all([
      this.prisma.purchaseDeclaration.findMany({ where: { productId } }),
      this.prisma.stockEntry.findMany({ where: { productId }, select: { qty: true } }),
    ]);
    if (decls.length === 0) return null;

    const declared = r2(decls.reduce((a, d) => a + d.qty, 0));
    const entered = r2(entries.reduce((a, e) => a + e.qty, 0));
    const diff = r2(entered - declared);
    if (Math.abs(diff) < 0.001) {
      return {
        matched: true,
        declared,
        entered,
        diff: 0,
        message: `Matches the purchase recorded by the CEO (${declared} ${unit}).`,
      };
    }
    return {
      matched: false,
      declared,
      entered,
      diff,
      message:
        diff < 0
          ? `Entry is incomplete — the CEO recorded ${declared} ${unit} of "${name}" but only ${entered} ${unit} has been entered. ${r2(Math.abs(diff))} ${unit} is still missing.`
          : `Entry is more than expected — the CEO recorded ${declared} ${unit} of "${name}" but ${entered} ${unit} has been entered (${r2(diff)} ${unit} extra).`,
    };
  }

  /**
   * Maal supplier ko wapas — khareed par wapasi.
   *
   * MITANE KE BAJAYE WAPASI. Khareed ho chuki hai: maal andar aaya tha,
   * supplier ka denda barha tha, aur us waqt jo paisa diya gaya wo nikal
   * chuka tha. Mita dene se wo waqia hi ghayab ho jata hai aur teenon hindse
   * chup chaap badal jate hain — phir agli dafa supplier ke sath hisaab
   * milate waqt dono taraf ke jorh alag nikalte hain aur us farq ki jarh
   * dhoondhi nahi ja sakti.
   *
   * WAPASI APNI ALAG QATAR BANTI HAI — manfi `qty`, manfi `totalCost`, aur
   * (agar paisa wapas aaya to) manfi `paidNow`. Us ka faida ye hai ke
   * supplier ka baqaya, khareed ka jorh, mahine ka rujhaan aur daraz ka
   * hisaab — sab wohi purane formule se KHUD theek ho jate hain. Kisi jagah
   * alag se "wapasi manha karo" likhne ki zarurat nahi parti, aur wohi wo
   * jagah hoti hai jo aksar chhoot jati hai.
   *
   * Thori wapasi bhi chalti hai: das bori aayi thin, teen kharab nikli.
   */
  async returnStockEntry(actor: Actor, id: string, dto: ReturnStockDto) {
    const e = await this.prisma.stockEntry.findUnique({
      where: { id },
      include: { product: { select: { id: true, name: true, unit: true, stockQty: true } } },
    });
    if (!e) throw new NotFoundException('Entry not found');
    if (e.returnOfId) {
      throw new BadRequestException('This row is itself a return.');
    }
    if (e.qty <= 0) {
      throw new BadRequestException('There is nothing on this entry to send back.');
    }

    const left = r2(e.qty - e.returnedQty);
    const qty = r2(dto.qty);
    if (left <= 0) {
      throw new BadRequestException('This purchase has already gone back in full.');
    }
    if (qty > left + 0.009) {
      throw new BadRequestException(
        `Only ${left} ${e.product.unit} can still go back on this purchase.`,
      );
    }
    /*
     * Maal abhi stock mein hona chahiye — warna wo bik chuka hai.
     *
     * Bina is jaanch ke stock manfi mein chala jata: khareed ki qatar par
     * wo maal likha rehta hai, magar counter se nikal chuka hota hai.
     */
    if (e.product.stockQty < qty - 0.009) {
      throw new BadRequestException(
        `Only ${e.product.stockQty} ${e.product.unit} of "${e.product.name}" are in stock — that much cannot go back.`,
      );
    }

    /*
     * Rupay USI BHAO par jis par maal aaya tha, aur aakhri wapasi par jo
     * bacha hua hissa hai wohi — warna gol karne ka ek do rupay ka farq
     * supplier ke khate par para reh jata hai.
     */
    const full = Math.abs(qty - left) < 0.009;
    const cost = full
      ? r2(e.totalCost - e.returnedAmount)
      : r2((e.totalCost * qty) / e.qty);

    /*
     * Us waqt diya hua paisa wapas aaya ya nahi.
     *
     * Jitna maal wapas ja raha hai, utne hisse ka paisa. Jo diya hi nahi
     * gaya tha wo wapas bhi nahi aa sakta, is liye ginti `paidNow` par hoti
     * hai — `totalCost` par nahi.
     */
    const refund = dto.refund ?? 'none';
    const paidBack =
      refund === 'none' || e.paidNow <= 0
        ? 0
        : full
          ? r2(e.paidNow - r2((e.paidNow * e.returnedQty) / e.qty))
          : r2((e.paidNow * qty) / e.qty);
    if (refund !== 'none' && paidBack <= 0) {
      throw new BadRequestException(
        'Nothing was paid on this purchase, so nothing can come back.',
      );
    }
    const bankId = refund === 'online' ? (dto.bankAccountId ?? null) : null;
    if (refund === 'online' && !bankId) {
      throw new BadRequestException('Choose the account the money came back into.');
    }
    if (bankId) await this.banks.requireOpen(bankId);

    const when = dto.date ? new Date(dto.date) : new Date();
    const note =
      `Return · ${qty} ${e.product.unit}` +
      (dto.note?.trim() ? ` · ${dto.note.trim()}` : '');

    const row = await this.prisma.$transaction(async (tx) => {
      const back = await tx.stockEntry.create({
        data: {
          productId: e.productId,
          supplierId: e.supplierId,
          qty: -qty,
          costPrice: e.costPrice,
          totalCost: -cost,
          sellPrice: e.sellPrice,
          // Manfi — yani paisa daraz ya account mein WAPAS aaya
          paidNow: -paidBack,
          fromTopUp: e.fromTopUp,
          /*
           * Tareeqa wohi jo paisa wapas laane ka hai. Kuch wapas na aaya ho
           * to CREDIT — yani sirf khate par kam hua, kisi jagah se paisa
           * nikla ya aaya nahi.
           */
          payment:
            paidBack <= 0
              ? SalePayment.CREDIT
              : refund === 'online'
                ? SalePayment.ONLINE
                : SalePayment.CASH,
          bankAccountId: bankId,
          note,
          returnOfId: e.id,
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      // Maal stock se nikal gaya — supplier ke paas wapas
      await tx.product.update({
        where: { id: e.productId },
        data: { stockQty: { decrement: qty } },
      });
      // Asal qatar par nishan — screen par "Returned" isi se banta hai
      await tx.stockEntry.update({
        where: { id: e.id },
        data: {
          returnedQty: r2(e.returnedQty + qty),
          returnedAmount: r2(e.returnedAmount + cost),
        },
      });
      /*
       * Account mein wapas aaya hua paisa. Cash par yahan kuch nahi likha
       * jata — daraz ka hisaab ek hi jagah banta hai aur wo in qatarein ko
       * khud parhta hai (`common/cash/till.service.ts`).
       */
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.IN,
        amount: paidBack,
        note: `Return · ${e.product.name}`,
        srcType: 'stockEntry',
        srcId: back.id,
        date: when,
        actor,
      });
      return back;
    });

    await this.events.log(actor, {
      verb: 'sent stock back to the supplier',
      icon: 'aleft',
      tone: 'info',
      amount: cost,
      action: AuditAction.CREATE,
      entity: `Stock return · ${e.product.name}`,
      field: 'Returned',
      oldValue: `${e.returnedQty} ${e.product.unit}`,
      newValue: `${r2(e.returnedQty + qty)} of ${e.qty} ${e.product.unit}`,
      srcType: 'stockEntry',
      srcId: row.id,
      notify: {
        title: full ? 'Purchase returned in full' : 'Stock returned',
        body: `${e.product.name} · ${qty} ${e.product.unit} · ${money(cost)}`,
        icon: 'aleft',
        tone: 'info',
        navScreen: 'purchases',
      },
    });

    return this.purchaseKhata();
  }

  async removeStockEntry(actor: Actor, id: string) {
    const e = await this.prisma.stockEntry.findUnique({
      where: { id },
      include: { product: true },
    });
    if (!e) throw new NotFoundException('Entry not found');

    const { product, ...entryRow } = e;
    await this.bin.stash(actor, {
      kind: 'stockEntry',
      title: `Stock in · ${product.name}`,
      sub: `${e.qty} ${product.unit} · ${money(e.totalCost)}`,
      amount: e.totalCost,
      main: entryRow,
    });

    await this.prisma.$transaction(async (tx) => {
      // Bank ki entry bhi saath jaye — warna account se nikla hua wo paisa
      // para rehta jo kisi khareed ka tha hi nahi
      await this.banks.forget(tx, 'stockEntry', id);
      await tx.stockEntry.delete({ where: { id } });
      await tx.product.update({
        where: { id: e.productId },
        data: { stockQty: { decrement: e.qty } },
      });
    });

    await this.events.purge('stockEntry', e.id, {
      at: e.createdAt,
      amount: e.totalCost,
      navScreen: 'products',
      bodyContains: product.name,
    });
    await this.events.log(actor, {
      verb: 'deleted stock entry',
      icon: 'trash',
      tone: 'danger',
      amount: e.totalCost,
      action: AuditAction.DELETE,
      entity: `Stock in · ${product.name}`,
      field: 'Quantity',
      oldValue: `${e.qty} ${product.unit}`,
      notify: {
        title: 'Stock entry deleted',
        body: `${product.name} · ${e.qty} ${product.unit}`,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'products',
      },
    });
    return this.findOne(e.productId);
  }

  // ------------------- CEO purchase declarations -------------------
  //
  // CEO batata hai ke dukaan ke liye kis product ka kitna maal khareeda gaya.
  // Admin phir stock-in karta hai. Dono ka hisaab milna chahiye — na mile to
  // admin ko saaf bata diya jata hai ke entry adhoori hai (ya zyada ho gayi).

  /** Har product ka elaan kiya hua total vs admin ne jo darj kiya. */
  // -------------------------- khareed khata --------------------------

  /**
   * Poora khareed khata: har khareed, aur supplier ke saath hisaab.
   *
   * Supplier ka baqaya kahin store nahi hota — udhaar par li gayi khareed jama,
   * adaigi manha, har dafa taza gina jata hai. Is liye koi khareed delete ho to
   * baqaya khud theek ho jata hai.
   */
  async purchaseKhata() {
    const [entries, suppliers, payments] = await Promise.all([
      this.prisma.stockEntry.findMany({
        orderBy: { date: 'desc' },
        take: 400,
        include: {
          product: {
            select: { id: true, name: true, unit: true, imageUrl: true },
          },
          supplier: { select: { id: true, name: true } },
        },
      }),
      this.prisma.supplier.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        include: {
          entries: { select: { totalCost: true, paidNow: true } },
          payments: { select: { amount: true } },
          /*
           * Ye supplier hamara khata daar bhi hai — wohi banda dono taraf.
           *
           * Website par bhi wahi hindsa chahiye jo POS par hai: sirf "Balance"
           * dekh kar banda adaigi kar deta hai, jabke wohi banda doosri taraf
           * us se zyada hamara dene wala ho sakta hai.
           */
          linkedCustomer: { select: { id: true, name: true, code: true } },
        },
      }),
      this.prisma.supplierPayment.findMany({
        orderBy: { date: 'desc' },
        take: 200,
        include: { supplier: { select: { id: true, name: true } } },
      }),
    ]);

    // Kaun se account se gaya — ye naam sath bhejna zaroori hai, warna list
    // par sirf wohi dikhta hai jo kisi ne haath se note mein likh diya ho
    const bankIds = [...new Set(payments.map((p) => p.bankAccountId).filter(Boolean))] as string[];
    const banks = bankIds.length
      ? await this.prisma.bankAccount.findMany({
          where: { id: { in: bankIds } },
          select: { id: true, name: true },
        })
      : [];
    const bankName = new Map(banks.map((b) => [b.id, b.name]));

    const rows = entries.map((e) => ({
      id: e.id,
      productId: e.productId,
      productName: e.product.name,
      unit: e.product.unit,
      imageUrl: e.product.imageUrl,
      supplierId: e.supplierId,
      supplierName: e.supplier?.name ?? '',
      qty: e.qty,
      costPrice: e.costPrice,
      sellPrice: e.sellPrice,
      totalCost: e.totalCost,
      paidNow: e.paidNow,
      due: r2(e.totalCost - e.paidNow),
      payment: e.payment,
      note: e.note,
      date: e.date,
      byName: e.byName,
      source: e.source,
    }));

    const theyOwe = await this.sides.theyOwe(
      suppliers.map((s) => s.linkedCustomer?.id).filter(Boolean) as string[],
    );

    const supplierRows = suppliers.map((s) => {
      const { entries: se, payments: sp, linkedCustomer, ...row } = s;
      // Khareed ke waqt jo reh gaya, wohi khate mein chargha
      const owed = r2(se.reduce((a, x) => a + (x.totalCost - x.paidNow), 0));
      // Baad mein ki gayi adaigi
      const paid = r2(sp.reduce((a, x) => a + x.amount, 0));
      return {
        ...row,
        bought: r2(se.reduce((a, x) => a + x.totalCost, 0)),
        paidUpfront: r2(se.reduce((a, x) => a + x.paidNow, 0)),
        owed,
        paid,
        // Purana baqaya bhi ginti mein — warna khata sifar se shuru hota
        // hai aur hamesha kam dikhata hai
        balance: r2(s.openingBalance + owed - paid),
        /*
         * TOP UP — supplier ke paas hamara kitna paisa para hai.
         *
         * Ye koi alag khana nahi hai; wohi balance hai jab wo MANFI mein ho.
         * Advance dene se "diya" barhta hai aur balance manfi mein chala jata
         * hai — yani hum ne us ka dena nahi, us ne hamara dena hai.
         *
         * Alag se jama karne ki koshish (ek aur column, ek aur hisaab) us
         * balance se kabhi na kabhi alag ho jati, aur phir ye pata na chalta
         * ke kaun sa hindsa sahi hai.
         */
        topUp: s.allowTopUp ? r2(Math.max(0, -(s.openingBalance + owed - paid))) : 0,
        entryCount: se.length,
        /*
         * Dono taraf ka hindsa — `net` yahin bana kar jata hai.
         *
         * Screen par ginne se teen hindse waqt ke saath aapas mein milna
         * chhorh dete hain. Manfi ka matlab ham un ke qarzdaar hain.
         */
        linkedCustomer: linkedCustomer
          ? {
              id: linkedCustomer.id,
              name: linkedCustomer.name,
              code: linkedCustomer.code,
              theyOwe: theyOwe.get(linkedCustomer.id) ?? 0,
              net: r2(
                (theyOwe.get(linkedCustomer.id) ?? 0) -
                  r2(s.openingBalance + owed - paid),
              ),
            }
          : null,
      };
    });

    /*
     * Upar wale hindse poore record se — kati hui liston se nahi.
     *
     * `rows` sirf 400 khareedein hain aur `supplierRows` mein sirf chalte hue
     * supplier. Un se jorh lagate to jis din record barh jata, "Bought" aur
     * "Paid" chup chaap kam dikhne lagte, aur kisi ko pata bhi na chalta.
     *
     * Teenon hindse ek hi hisaab ke hain: jo khareeda, us mein se jo diya, jo
     * bacha. Is liye screen par teenon aapas mein mil jate hain.
     */
    const [buyAgg, payAgg, trendRows] = await Promise.all([
      this.prisma.stockEntry.aggregate({
        _sum: { totalCost: true, paidNow: true },
      }),
      this.prisma.supplierPayment.aggregate({ _sum: { amount: true } }),
      this.prisma.stockEntry.findMany({
        where: { date: { gte: monthsAgoStart(11) } },
        select: { date: true, totalCost: true },
      }),
    ]);
    // Sab supplieron ka purana baqaya — software se pehle ka
    const openingOwed = r2(
      supplierRows.reduce((a, x) => a + (x.openingBalance ?? 0), 0),
    );
    const bought = r2(buyAgg._sum.totalCost ?? 0);
    const paidUpfront = r2(buyAgg._sum.paidNow ?? 0);
    const paidToSuppliers = r2(payAgg._sum.amount ?? 0);

    // Har mahine kitne ka maal andar aaya — pichhle 12 mahine
    const months = lastMonths(12);
    for (const e of trendRows) {
      const d = new Date(e.date);
      const m = months.find(
        (x) => x.y === d.getFullYear() && x.m === d.getMonth(),
      );
      if (m) m.value += e.totalCost;
    }

    return {
      entries: rows,
      suppliers: supplierRows,
      payments: payments.map((p) => ({
        id: p.id,
        supplierId: p.supplierId,
        supplierName: p.supplier.name,
        amount: p.amount,
        method: p.method,
        bankAccountId: p.bankAccountId,
        bankName: p.bankAccountId ? bankName.get(p.bankAccountId) ?? '' : '',
        // Paisa kis ke account mein gaya — mehfooz to ho raha tha magar wapas
        // kabhi aata nahi tha, is liye list par nazar hi nahi aata tha
        toBankName: p.toBankName,
        toAccountTitle: p.toAccountTitle,
        toAccountNo: p.toAccountNo,
        note: p.note,
        date: p.date,
        byName: p.byName,
        source: p.source,
      })),
      months: months.map((m) => ({ label: m.label, value: r2(m.value) })),
      summary: {
        bought,
        paidUpfront,
        onCredit: r2(bought - paidUpfront),
        paidToSuppliers,
        /*
         * Jo abhi dena baqi hai.
         *
         * Pehle ye sirf chalte hue supplieron ke baqaye ka jorh tha. Jis
         * khareed par koi supplier hi nahi laga, ya jis supplier ko band kar
         * diya gaya, us ka baqaya is mein aata hi nahi tha. Ab ye seedha
         * khareed mein se di hui raqam nikal kar banta hai — kuch bahar nahi
         * reh sakta.
         */
        // Har supplier ka purana baqaya bhi is mein — wahi hisaab jo har
        // supplier ki apni qatar par hai
        outstanding: r2(openingOwed + bought - paidUpfront - paidToSuppliers),
        entryCount: rows.length,
      },
    };
  }

  /** Account id se naam — khata par "Meezan Bank" likha ho, koi id nahi. */
  private async bankNamesFor(ids: (string | null)[]) {
    const uniq = [...new Set(ids.filter(Boolean))] as string[];
    if (!uniq.length) return new Map<string, string>();
    const rows = await this.prisma.bankAccount.findMany({
      where: { id: { in: uniq } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((b) => [b.id, b.name]));
  }

  /**
   * Ek supplier ka poora khata — har khareed aur har adaigi, purani se nayi.
   *
   * Yahan koi `take` nahi. `purchaseKhata()` ki listein screen ke liye kati
   * hui hain (400 khareedein, 200 adaigiyan) magar supplier ka baqaya poore
   * record se ginta hai. Un kati hui liston se khata banate to purane
   * supplier ka chalta hua baqaya aakhir mein us ke asal baqaye se mel na
   * khata — aur farq tab khulta jab koi kaghaz par hisaab milata.
   */
  async supplierLedger(id: string) {
    const s = await this.prisma.supplier.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Supplier not found');

    const [entries, payments] = await Promise.all([
      this.prisma.stockEntry.findMany({
        where: { supplierId: id },
        orderBy: { date: 'asc' },
        include: { product: { select: { name: true, unit: true } } },
      }),
      this.prisma.supplierPayment.findMany({
        where: { supplierId: id },
        orderBy: { date: 'asc' },
      }),
    ]);

    // Jin shop customers ne hamari taraf se adaigi ki — un ke naam, ek query mein
    const viaIds = [
      ...new Set(payments.map((x) => x.viaShopCustomerId).filter(Boolean)),
    ] as string[];
    const shopCustNames = new Map(
      viaIds.length
        ? (
            await this.prisma.shopCustomer.findMany({
              where: { id: { in: viaIds } },
              select: { id: true, name: true },
            })
          ).map((x) => [x.id, x.name])
        : [],
    );

    const bankNames = await this.bankNamesFor(
      payments.map((p) => p.bankAccountId),
    );

    const rows = [
      ...entries.map((e) => ({
        kind: 'buy' as const,
        id: e.id,
        date: e.date,
        title: e.product.name,
        qty: e.qty,
        unit: e.product.unit,
        costPrice: e.costPrice,
        // Khareed poori khate par chadhti hai; jo us waqt diya wo usi lakeer
        // par manha ho jata hai
        owed: e.totalCost,
        paid: e.paidNow,
        method: e.payment as string,
        /*
         * Ye maal advance (Top Up) se liya gaya tha.
         *
         * Hisaab ke lihaz se ye udhaar hi hai — `paidNow` sifar aur
         * `payment` CREDIT — aur balance isi tarah theek nikalta hai.
         * Magar khate par usay "On credit" likhna jhoot hota: us maal ka
         * paisa pehle hi ja chuka hota hai.
         *
         * Is liye nishan alag se jata hai. Hisaab is se nahi badalta,
         * sirf naam theek rehta hai.
         */
        fromTopUp: e.fromTopUp,
        note: e.note,
        /*
         * Wapasi ka haal — poora maal wapas gaya, ya thora sa.
         *
         * Ek hi lafz dono par likh dene se banda samajhta hai ke poora chala
         * gaya, aur wo sab se ghalat jagah hai andaze ke liye.
         */
        returnable: !e.returnOfId && e.qty > 0,
        isReturn: !!e.returnOfId,
        qtyLeft: r2(e.qty - e.returnedQty),
        returnedQty: e.returnedQty,
        returnedAmount: e.returnedAmount,
        returnState:
          e.returnedQty <= 0
            ? ''
            : e.returnedQty >= e.qty - 0.009
              ? 'full'
              : 'part',
        paidNow: e.paidNow,
        bankName: '',
        toBankName: '',
        toAccountTitle: '',
        toAccountNo: '',
        byName: e.byName,
        source: e.source,
      })),
      ...payments.map((p) => ({
        kind: 'pay' as const,
        id: p.id,
        date: p.date,
        title: 'Payment made',
        qty: 0,
        unit: '',
        costPrice: 0,
        owed: 0,
        paid: p.amount,
        method: p.method as string,
        note: p.note,
        bankName: p.bankAccountId ? (bankNames.get(p.bankAccountId) ?? '') : '',
        /*
         * Ye adaigi hamare bank se nahi gayi — kisi shop customer ne
         * hamari taraf se ki. Naam ke baghair khate par sirf raqam
         * rehti hai aur ye kabhi pata nahi chalta ke aayi kahan se.
         */
        viaShopCustomerName: p.viaShopCustomerId
          ? (shopCustNames.get(p.viaShopCustomerId) ?? '')
          : '',
        toBankName: p.toBankName,
        toAccountTitle: p.toAccountTitle,
        toAccountNo: p.toAccountNo,
        byName: p.byName,
        source: p.source,
      })),
    ].sort((a, b) => +a.date - +b.date);

    const bought = r2(entries.reduce((a, e) => a + e.totalCost, 0));
    const paidUpfront = r2(entries.reduce((a, e) => a + e.paidNow, 0));
    const paidLater = r2(payments.reduce((a, p) => a + p.amount, 0));

    return {
      supplier: { id: s.id, name: s.name, phone: s.phone, address: s.address },
      rows,
      summary: {
        bought,
        paidUpfront,
        paidLater,
        paid: r2(paidUpfront + paidLater),
        openingBalance: s.openingBalance,
        // Purana baqaya bhi — supplier ke apne hisaab se milne ke liye
        balance: r2(s.openingBalance + bought - paidUpfront - paidLater),
      /** Supplier ke paas hamara kitna para hai — balance manfi ho to wohi */
        topUp: s.allowTopUp
          ? r2(Math.max(0, -(s.openingBalance + bought - paidUpfront - paidLater)))
          : 0,
        entryCount: entries.length,
        paymentCount: payments.length,
      },
    };
  }

  /** Supplier ko adaigi — poori bhi, thori bhi. */
  async paySupplier(actor: Actor, supplierId: string, dto: PaySupplierDto) {
    // Offline hui adaigi dobara upload ho gayi — wahi paisa do dafa na jaye
    if (dto.id) {
      const already = await this.prisma.supplierPayment.findUnique({
        where: { id: dto.id },
      });
      if (already) return this.purchaseKhata();
    }
    const s = await this.prisma.supplier.findUnique({
      where: { id: supplierId },
    });
    if (!s) throw new NotFoundException('Supplier not found');
    if (dto.method === SalePayment.CREDIT) {
      throw new BadRequestException(
        'A payment must be cash or online — credit is what is being paid off.',
      );
    }

    // Online adaigi kisi asli account se nikalti hai — cash par bank ka
    // koi taluq nahi
    const method = dto.method ?? SalePayment.CASH;

    // Cash adaigi daraz se nikalti hai — khuli dukaan par hi
    if (method === SalePayment.CASH) {
      await this.till.requireOpenAt(
        dto.date ? new Date(dto.date) : new Date(),
        'add the payment',
      );
    }

    const bankId =
      method === SalePayment.ONLINE && dto.bankAccountId ? dto.bankAccountId : null;
    if (bankId) await this.banks.requireOpen(bankId);

    /*
     * Online par ye poochha jata hai ke paisa KIS KE account mein gaya.
     *
     * Bank ki adaigi mein asal sawal yehi hota hai. Bina is ke record adhoora
     * rehta hai: mahine baad koi poochhe "ye ek lakh kis ko gaya" to jawab
     * dene ko kuch nahi hota. Account number optional hai — aksar bank naam
     * aur account title se hi pehchan ho jati hai, aur adhoora number likhwane
     * par zor dena ghalat number likhwa deta hai.
     */
    const toBankName = method === SalePayment.ONLINE ? (dto.toBankName ?? '') : '';
    const toAccountTitle =
      method === SalePayment.ONLINE ? (dto.toAccountTitle ?? '') : '';
    const toAccountNo = method === SalePayment.ONLINE ? (dto.toAccountNo ?? '') : '';
    if (method === SalePayment.ONLINE) {
      if (!toBankName) {
        throw new BadRequestException("Enter the supplier's bank name.");
      }
      if (!toAccountTitle) {
        throw new BadRequestException('Enter the account holder name.');
      }
    }

    const p = await this.prisma.$transaction(async (tx) => {
      const row = await tx.supplierPayment.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          supplierId,
          amount: dto.amount,
          method,
          bankAccountId: bankId,
          toBankName,
          toAccountTitle,
          toAccountNo,
          note: dto.note ?? '',
          date: dto.date ? new Date(dto.date) : new Date(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.OUT,
        amount: dto.amount,
        note: `Paid ${s.name}`,
        srcType: 'supplierPayment',
        srcId: row.id,
        date: row.date,
        actor,
      });
      return row;
    });

    /*
     * Paisa kis ko gaya — notification mein bhi.
     *
     * "Supplier paid · Rs 120,000" se ye pata nahi chalta ke raqam kis account
     * mein gayi. Online adaigi par yehi sab se ahem baat hoti hai, aur CEO ke
     * phone par khabar isi shakl mein pohnchti hai — is liye account ka naam
     * wahin likha jata hai. Cash par ye sawal hi nahi, so wahan kuch nahi
     * jorha jata.
     */
    const toWhom =
      method === SalePayment.ONLINE && toBankName
        ? ` → ${toAccountTitle}, ${toBankName}${toAccountNo ? ` (${toAccountNo})` : ''}`
        : '';

    await this.events.log(actor, {
      verb: 'paid a supplier',
      icon: 'wallet',
      tone: 'green',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Supplier · ${s.name}`,
      field: 'Payment',
      newValue: `${money(dto.amount)}${toWhom}`,
      srcType: 'supplierPayment',
      srcId: p.id,
      notify: {
        title: 'Supplier paid',
        body: `${s.name} · ${money(dto.amount)}${toWhom}`,
        icon: 'wallet',
        tone: 'green',
        navScreen: 'purchases',
      },
    });
    return this.purchaseKhata();
  }

  async removeSupplierPayment(actor: Actor, id: string) {
    const p = await this.prisma.supplierPayment.findUnique({
      where: { id },
      include: { supplier: true },
    });
    if (!p) throw new NotFoundException('Payment not found');

    const { supplier, ...row } = p;
    await this.bin.stash(actor, {
      kind: 'supplierPayment',
      title: `Supplier payment · ${money(p.amount)}`,
      sub: supplier.name,
      amount: p.amount,
      main: row,
    });
    await this.prisma.$transaction(async (tx) => {
      await this.banks.forget(tx, 'supplierPayment', id);
      await tx.supplierPayment.delete({ where: { id } });
    });
    await this.events.purge('supplierPayment', p.id, {
      at: p.createdAt,
      amount: p.amount,
      navScreen: 'purchases',
      bodyContains: money(p.amount),
    });
    await this.events.log(actor, {
      verb: 'deleted a supplier payment',
      icon: 'trash',
      tone: 'danger',
      amount: p.amount,
      action: AuditAction.DELETE,
      entity: `Supplier · ${supplier.name}`,
      field: 'Payment',
      oldValue: money(p.amount),
      notify: null,
    });
    return this.purchaseKhata();
  }

  async reconciliation() {
    const [declarations, products] = await Promise.all([
      this.prisma.purchaseDeclaration.findMany({
        orderBy: { date: 'desc' },
        include: { product: { select: { name: true, unit: true } } },
      }),
      this.prisma.product.findMany({
        include: { entries: { select: { qty: true, productId: true } } },
      }),
    ]);

    const declaredBy = new Map<string, number>();
    for (const d of declarations) {
      declaredBy.set(d.productId, (declaredBy.get(d.productId) ?? 0) + d.qty);
    }

    const rows = products
      .filter((p) => declaredBy.has(p.id))
      .map((p) => {
        const declared = r2(declaredBy.get(p.id) ?? 0);
        const entered = r2(p.entries.reduce((a, e) => a + e.qty, 0));
        const diff = r2(entered - declared);
        return {
          productId: p.id,
          name: p.name,
          unit: p.unit,
          declared,
          entered,
          diff,
          // 0.001 ki dheel — floating point ki wajah se jhoota farq na dikhe
          matched: Math.abs(diff) < 0.001,
        };
      })
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

    return {
      rows,
      declarations: declarations.map((d) => ({
        id: d.id,
        productId: d.productId,
        productName: d.product.name,
        unit: d.product.unit,
        qty: d.qty,
        costPrice: d.costPrice,
        supplier: d.supplier,
        note: d.note,
        date: d.date,
        byName: d.byName,
      })),
      summary: {
        products: rows.length,
        mismatched: rows.filter((r) => !r.matched).length,
      },
    };
  }

  async declarePurchase(
    actor: Actor,
    dto: { productId: string; qty: number; costPrice?: number; supplier?: string; note?: string },
  ) {
    const p = await this.prisma.product.findUnique({ where: { id: dto.productId } });
    if (!p) throw new NotFoundException('Product not found');
    if (dto.qty <= 0) {
      throw new BadRequestException('Quantity must be greater than zero.');
    }
    // Bhao na diya ho to product ka maujooda bhao — sifar par le jane se
    // khareed muft nazar aati thi aur lagat ka record ghalat ho jata tha
    const costPrice = dto.costPrice && dto.costPrice > 0 ? dto.costPrice : p.costPrice;
    const row = await this.prisma.purchaseDeclaration.create({
      data: {
        productId: dto.productId,
        qty: dto.qty,
        costPrice,
        supplier: dto.supplier?.trim() || '',
        note: dto.note?.trim() || '',
        byUserId: actor.id,
        byName: actor.name,
        source: actor.source ?? '',
      },
    });
    await this.events.log(actor, {
      verb: 'declared a purchase',
      icon: 'down',
      tone: 'info',
      amount: dto.qty * costPrice,
      action: AuditAction.CREATE,
      entity: `Purchase · ${p.name}`,
      field: 'Quantity',
      newValue: `${dto.qty} ${p.unit}`,
      srcType: 'purchaseDeclaration',
      srcId: row.id,
      notify: {
        title: 'Purchase recorded by CEO',
        body: `${p.name} · ${dto.qty} ${p.unit} — admin must enter this stock`,
        icon: 'down',
        tone: 'info',
        navScreen: 'products',
      },
    });
    return this.reconciliation();
  }

  async removeDeclaration(actor: Actor, id: string) {
    const d = await this.prisma.purchaseDeclaration.findUnique({
      where: { id },
      include: { product: true },
    });
    if (!d) throw new NotFoundException('Entry not found');
    await this.bin.stash(actor, {
      kind: 'purchaseDeclaration',
      title: `Purchase · ${d.product.name}`,
      sub: `${d.qty} ${d.product.unit}`,
      amount: d.qty * d.costPrice,
      main: { ...d, product: undefined },
    });
    await this.prisma.purchaseDeclaration.delete({ where: { id } });
    await this.events.purge('purchaseDeclaration', d.id, {
      at: d.createdAt,
      navScreen: 'products',
      bodyContains: d.product.name,
    });
    await this.events.log(actor, {
      verb: 'deleted a purchase record',
      icon: 'trash',
      tone: 'danger',
      action: AuditAction.DELETE,
      entity: `Purchase · ${d.product.name}`,
      field: 'Quantity',
      oldValue: `${d.qty} ${d.product.unit}`,
      notify: null,
    });
    return this.reconciliation();
  }

  // ---------------------------- suppliers ----------------------------

  /**
   * Chalu supplier — har ek ke saath us ka TOP UP.
   *
   * Top Up wo raqam hai jo hum us ko pehle de chuke hain aur jis ka maal abhi
   * aana baqi hai. Wo alag column mein nahi rakhi jati: wohi balance hai jab
   * wo manfi mein ho.
   *
   * Ye khana yahan is liye chahiye ke maal aate waqt POS ko batana parta hai
   * ke "Top Up se" ka khana dikhaya jaye ya nahi — aur wo faisla us hindse ke
   * baghair ho hi nahi sakta.
   */
  async suppliers() {
    const [rows, bought, upfront, paid] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { active: true },
        orderBy: { name: 'asc' },
        include: {
          linkedCustomer: { select: { id: true, name: true, code: true } },
        },
      }),
      // Teen alag jorh, magar har ek EK query mein — har supplier par alag nahi
      this.prisma.stockEntry.groupBy({ by: ['supplierId'], _sum: { totalCost: true } }),
      this.prisma.stockEntry.groupBy({ by: ['supplierId'], _sum: { paidNow: true } }),
      this.prisma.supplierPayment.groupBy({ by: ['supplierId'], _sum: { amount: true } }),
    ]);
    const at = (g: { supplierId: string | null; _sum: Record<string, number | null> }[], id: string, k: string) =>
      g.find((x) => x.supplierId === id)?._sum[k] ?? 0;

    /*
     * Jo supplier hamara khata daar bhi hai, us ka WAHAN ka hindsa bhi.
     *
     * Sirf naam ka nishan kaafi nahi tha: banda supplier ka denda dekh kar
     * paisa bhej deta hai, jabke wohi banda doosri taraf us se zyada hamara
     * dene wala ho sakta hai. Us soorat mein paisa bhejna hi ghalat hai —
     * maal un ke denday se kat sakta tha.
     */
    const theyOwe = await this.sides.theyOwe(
      rows.map((s) => s.linkedCustomer?.id).filter(Boolean) as string[],
    );

    return rows.map((s) => {
      const balance = r2(
        s.openingBalance +
          at(bought as any, s.id, 'totalCost') -
          at(upfront as any, s.id, 'paidNow') -
          at(paid as any, s.id, 'amount'),
      );
      /*
       * Top Up sirf un supplieron par jin par ye intezaam LIKHA hua hai.
       *
       * Manfi balance akela kaafi nahi: wo purane hisaab, wapasi ya zyada
       * adaigi se bhi hota hai. Un sab par Top Up ka khana dikhana ghalat tha.
       */
      return {
        ...s,
        balance,
        topUp: s.allowTopUp ? r2(Math.max(0, -balance)) : 0,
        /*
         * Ye supplier hamara khata daar bhi hai.
         *
         * Screen par ye dikhna zaroori hai: bina is ke banda supplier ka
         * denda dekh kar paisa bhej deta hai, jabke wohi banda doosri taraf
         * us se zyada hamara dene wala hota hai.
         */
        linkedCustomer: s.linkedCustomer
          ? {
              id: s.linkedCustomer.id,
              name: s.linkedCustomer.name,
              code: s.linkedCustomer.code,
              /** Wo hamein kitna dene hain — un ke khate par */
              theyOwe: theyOwe.get(s.linkedCustomer.id) ?? 0,
              /*
               * Dono ka farq — manfi ka matlab ham un ke qarzdaar hain.
               *
               * Yahin bana kar jata hai, screen par nahi: wahan dobara
               * ginne se teen hindse ek din aapas mein milna chhorh dete
               * hain.
               */
              net: r2((theyOwe.get(s.linkedCustomer.id) ?? 0) - balance),
            }
          : null,
      };
    });
  }

  async createSupplier(actor: Actor, dto: CreateSupplierDto) {
    if (dto.id) {
      const already = await this.prisma.supplier.findUnique({ where: { id: dto.id } });
      if (already) return this.suppliers();
    }
    await this.assertSupplierNameFree(dto.name);
    const s = await this.prisma.supplier.create({
      data: {
        ...(dto.id ? { id: dto.id } : {}),
        name: dto.name,
        phone: dto.phone ?? '',
        address: dto.address ?? '',
        note: dto.note ?? '',
        // Software se pehle ka baqaya — bina is ke khata sifar se shuru hota
        // hai aur hamesha kam dikhata hai
        openingBalance: dto.openingBalance ?? 0,
        /*
         * Advance (Top Up) ka intezaam — LIKHA jata hai, nikala nahi jata.
         *
         * Manfi balance dekh kar andaza lagane se wo khana un supplieron par
         * bhi aa jata tha jin ke sath aisa koi intezaam hai hi nahi: manfi
         * balance purane hisaab, wapasi ya zyada adaigi se bhi hota hai.
         */
        allowTopUp: dto.allowTopUp ?? false,
      },
    });
    await this.events.log(actor, {
      verb: 'added supplier',
      icon: 'users',
      tone: 'green',
      action: AuditAction.CREATE,
      entity: `Supplier · ${s.name}`,
      field: 'Record',
      newValue: s.name,
      srcType: 'supplier',
      srcId: s.id,
      notify: null,
    });
    return this.suppliers();
  }

  async updateSupplier(actor: Actor, id: string, dto: UpdateSupplierDto) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found');
    if (dto.name !== undefined) await this.assertSupplierNameFree(dto.name, id);
    const s = await this.prisma.supplier.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.address !== undefined ? { address: dto.address } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.openingBalance !== undefined
          ? { openingBalance: dto.openingBalance }
          : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
        // Advance ka intezaam — dukaan ka faisla, hisaab se nikala hua andaza nahi
        ...(dto.allowTopUp !== undefined ? { allowTopUp: dto.allowTopUp } : {}),
      },
    });
    await this.events.log(actor, {
      verb: 'updated supplier',
      icon: 'edit',
      tone: 'info',
      action: AuditAction.UPDATE,
      entity: `Supplier · ${s.name}`,
      field: 'Record',
      oldValue: existing.name,
      newValue: s.name,
      srcType: 'supplier',
      srcId: s.id,
      notify: null,
    });
    return this.suppliers();
  }
}
