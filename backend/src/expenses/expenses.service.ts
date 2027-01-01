import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, BankDirection, ExpenseKind, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { shopMonthStart, shopTodayStart } from '../common/util/shop-day';
import { Actor, EventsService } from '../common/events/events.service';
import { RecycleBinService } from '../recycle-bin/recycle-bin.service';
import { money } from '../common/util/format';
import { CreateExpenseDto, UpdateExpenseDto } from './dto/expense.dto';
import { BanksService } from '../banks/banks.service';
import { TillService, tillCash } from '../common/cash/till.service';
import { SaleParts, saleCash, saleOnline } from '../common/cash/sale-money';
import { KHATA_MONEY_OUT } from '../common/khata/kinds';

const r2 = (n: number) => Math.round(n * 100) / 100;

const KIND_LABEL: Record<ExpenseKind, string> = {
  LABOUR: 'Labour',
  SALARY: 'Salary',
  ELECTRICITY: 'Electricity',
  RENT: 'Rent',
  FUEL: 'Fuel',
  FOOD: 'Food',
  GUEST: 'Guest',
  OTHER: 'Other',
};

/** "2026-07" → "July 2026" */
function monthLabel(period?: string) {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return '';
  const [y, m] = period.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Kharche ka unwaan khud bana lo.
 *
 * Har kism ke liye alag maloomat poochi jati hai (mazdoor ka naam, kis mahine
 * ki tankhwah, shop ya ghar), is liye unwaan yahan ek hi jagah banta hai —
 * warna website aur POS app dono mein alag alag banta aur farq par jata.
 */
function buildTitle(dto: {
  kind: ExpenseKind;
  title?: string;
  paidTo?: string;
  period?: string;
  scope?: string;
}) {
  const typed = dto.title?.trim();
  if (typed) return typed;

  const who = dto.paidTo?.trim();
  const when = monthLabel(dto.period);
  const place =
    dto.scope === 'HOME' ? 'Home' : dto.scope === 'MILL' ? 'Mill' : 'Shop';

  switch (dto.kind) {
    case 'LABOUR':
      return who ? `Labour · ${who}` : 'Labour';
    case 'SALARY':
      return [who ? `Salary · ${who}` : 'Salary', when].filter(Boolean).join(' · ');
    case 'ELECTRICITY':
      return [`${place} electricity`, when].filter(Boolean).join(' · ');
    case 'RENT':
      return [`${place} rent`, when].filter(Boolean).join(' · ');
    case 'FUEL':
      return 'Bike petrol';
    case 'FOOD':
      return 'Food';
    case 'GUEST':
      return who ? `Guest · ${who}` : 'Guest';
    default:
      return 'Expense';
  }
}

// Din dukaan ke waqt se — server ke timezone se nahi (shop-day.ts dekhein)
const dayStart = shopTodayStart;
const monthStart = shopMonthStart;

@Injectable()
export class ExpensesService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private bin: RecycleBinService,
    private banks: BanksService,
    private till: TillService,
  ) {}

  /**
   * Kharche + cash ka hisaab.
   *
   * Din ke kharche usi din ki CASH sale se ghatte hain. Online aur udhaar ki
   * sale is hisaab mein nahi aati — un se golak mein cash aata hi nahi.
   */
  async get(query: { from?: string; to?: string }) {
    await this.till.settle();
    const today = dayStart();
    const mStart = monthStart();

    const where: Prisma.ExpenseWhereInput = {};
    if (query.from || query.to) {
      where.date = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [
      expenses,
      monthExpenses,
      todaySales,
      monthSales,
      session,
      todayReturns,
      todayKhata,
    ] = await Promise.all([
        this.prisma.expense.findMany({
          where,
          orderBy: { date: 'desc' },
          take: 300,
        }),
        this.prisma.expense.findMany({ where: { date: { gte: mStart } } }),
        this.prisma.sale.findMany({ where: { date: { gte: today } } }),
        this.prisma.sale.findMany({ where: { date: { gte: mStart } } }),
        this.prisma.shopSession.findFirst({
          where: { closedAt: null },
          orderBy: { openedAt: 'desc' },
        }),
        // Wapasi mein jo paisa wapas gaya — golak/online se nikla hai
        this.prisma.saleReturn.findMany({
          where: { date: { gte: today } },
          select: { total: true, refund: true },
        }),
        /*
         * Credit Khata se jo paisa aaj dukaan se nikla.
         *
         * Cash, diesel aur bill payment mein raqam waqai golak (ya bank) se
         * jati hai — maal ki entries (fert, spray, shop) aur purana baqaya
         * nahi. Ye ginti na ho to golak kaghaz par bhara dikhta rehta hai
         * jabke daraz khali ho chuki hoti hai.
         */
        this.prisma.shopPurchase.findMany({
          where: { date: { gte: today }, itemK: { in: [...KHATA_MONEY_OUT] } },
          select: { amount: true, method: true },
        }),
      ]);

    const todayExpenses = monthExpenses.filter((e) => e.date >= today);
    const sum = (rows: { amount: number }[]) =>
      r2(rows.reduce((a, x) => a + x.amount, 0));
    /*
     * Bikri ka CASH wala hissa.
     *
     * Ek bill ka aadha hissa cash aur aadha bank ka ho sakta hai, is liye
     * "ye bill cash ka hai" wala sawal ab kaam nahi karta — hisaab hissay
     * se banta hai (`common/cash/sale-money.ts`).
     */
    const cashOf = (rows: SaleParts[]) =>
      r2(rows.reduce((a, s) => a + saleCash(s), 0));

    // Kharcha cash se gaya ya online — golak sirf cash wale se halka hota hai
    const byMethod = (rows: { method: string; amount: number }[], m: string) =>
      r2(rows.filter((e) => e.method === m).reduce((a, e) => a + e.amount, 0));

    const todayCash = cashOf(todaySales);
    const todayOnlineSales = r2(
      todaySales.reduce((a, s) => a + saleOnline(s), 0),
    );
    const todaySpent = sum(todayExpenses);
    const todaySpentCash = byMethod(todayExpenses, 'CASH');
    /*
     * Golak ke liye alag hindsa — sirf dukaan ka apna cash kharcha.
     *
     * Upar wala `todaySpentCash` screen par "aaj kitna cash kharch hua"
     * dikhata hai, aur us mein ghar aur mill bhi shaamil hain — wo theek
     * hai, kharcha to hua hai. Magar DARAZ sirf dukaan ke kharche se
     * halki hoti hai. Dono ek hindse se ginne par ghar ya mill ka kharcha
     * chup chaap golak se ghat jata, aur POS wala safha isi daraz par
     * doosra jawab deta.
     */
    const todayTillCash = r2(
      todayExpenses
        .filter((e) => e.method === 'CASH' && e.scope === 'SHOP')
        .reduce((a, e) => a + e.amount, 0),
    );
    const todaySpentOnline = byMethod(todayExpenses, 'ONLINE');
    // Wapasi ka paisa bhi wahin se nikla jahan se dene ko kaha gaya
    const backBy = (m: string) =>
      r2(todayReturns.filter((x) => x.refund === m).reduce((a, x) => a + x.total, 0));
    const todayBackCash = backBy('CASH');
    // Maal ki khareed aur supplier ki adaigi — ye bhi golak se nikalti hai
    const paidOutToday = await this.till.parts({ gte: today });
    const todayBackOnline = backBy('ONLINE');
    const openingCash = session?.openingCash ?? 0;

    // Credit Khata se aaj jo paisa nikla — golak se aur bank se, alag alag
    const khataBy = (m: string) =>
      r2(todayKhata.filter((x) => x.method === m).reduce((a, x) => a + x.amount, 0));
    const todayKhataCash = khataBy('CASH');
    const todayKhataOnline = khataBy('ONLINE');

    /*
     * Aaj ka online kharcha kis kis account se gaya.
     *
     * "Online Rs 1,200" se ye pata nahi chalta ke kaun sa account halka hua.
     * Account ke naam ke baghair banda Bank wali screen par ja kar milaata
     * rehta hai.
     */
    const onlineExpenseBanks = await (async () => {
      const rows = todayExpenses.filter(
        (e) => e.method === 'ONLINE' && e.bankAccountId,
      );
      if (!rows.length) return [] as { name: string; amount: number }[];
      const ids = [...new Set(rows.map((e) => e.bankAccountId))] as string[];
      const accounts = await this.prisma.bankAccount.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true },
      });
      const nameById = new Map(accounts.map((a) => [a.id, a.name]));
      const by = new Map<string, number>();
      for (const e of rows) {
        const key = nameById.get(e.bankAccountId!) ?? 'Not recorded';
        by.set(key, r2((by.get(key) ?? 0) + e.amount));
      }
      return [...by.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount);
    })();

    // Kism ke hisaab se is mahine ka jama
    const byKind = Object.keys(KIND_LABEL).map((k) => {
      const rows = monthExpenses.filter((e) => e.kind === k);
      return {
        kind: k,
        label: KIND_LABEL[k as ExpenseKind],
        amount: sum(rows),
        count: rows.length,
      };
    }).filter((x) => x.count > 0);

    return {
      expenses: expenses.map((e) => ({
        id: e.id,
        kind: e.kind,
        kindLabel: KIND_LABEL[e.kind],
        scope: e.scope,
        title: e.title,
        amount: e.amount,
        method: e.method,
        paidTo: e.paidTo,
        note: e.note,
        monthly: e.monthly,
        period: e.period,
        date: e.date,
        byName: e.byName,
        source: e.source,
      })),
      today: {
        cashSales: todayCash,
        onlineSales: todayOnlineSales,
        expenses: todaySpent,
        expensesCash: todaySpentCash,
        expensesOnline: todaySpentOnline,
        returnsCash: todayBackCash,
        returnsOnline: todayBackOnline,
        openingCash,
        // Credit Khata se aaj jo paisa diya gaya
        khataCash: todayKhataCash,
        khataOnline: todayKhataOnline,
        // Online kharcha kis kis account se gaya
        onlineExpenseBanks,
        // Yehi wo raqam hai jo golak mein honi chahiye. Sirf CASH wale
        // kharche kaatte hain — online kharcha golak se nahi jata. Credit
        // Khata ka cash bhi isi daraz se nikalta hai, is liye wo bhi manha.
        cashInHand: tillCash(openingCash, {
          cashSales: todayCash,
          // Sirf dukaan ka apna kharcha — upar wali wajah dekhein
          expensesCash: todayTillCash,
          cashRefunds: todayBackCash,
          khataCashOut: todayKhataCash,
          ...paidOutToday,
        }),
        // Online ki taraf ka hisaab — aayi hui online raqam manha online kharche
        onlineInHand: r2(
          todayOnlineSales - todaySpentOnline - todayBackOnline - todayKhataOnline,
        ),
        count: todayExpenses.length,
      },
      month: {
        expenses: sum(monthExpenses),
        cashSales: cashOf(monthSales),
        shop: sum(monthExpenses.filter((e) => e.scope === 'SHOP')),
        home: sum(monthExpenses.filter((e) => e.scope === 'HOME')),
        // Dhaan ki mill ka kharcha — dukaan ke hisaab se bahar
        mill: sum(monthExpenses.filter((e) => e.scope === 'MILL')),
        cash: byMethod(monthExpenses, 'CASH'),
        online: byMethod(monthExpenses, 'ONLINE'),
        recurring: sum(monthExpenses.filter((e) => e.monthly)),
        daily: sum(monthExpenses.filter((e) => !e.monthly)),
        byKind,
      },
    };
  }

  async create(actor: Actor, dto: CreateExpenseDto) {
    // Offline bana hua kharcha apna id saath laata hai — dobara upload par
    // dobara na chargha
    if (dto.id) {
      const already = await this.prisma.expense.findUnique({ where: { id: dto.id } });
      if (already) return this.get({});
    }
    // Online kharcha kisi asli account se nikalta hai — cash par bank ka
    // koi taluq nahi
    const method = dto.method ?? 'CASH';

    /*
     * Daraz se paisa sirf KHULI dukaan par nikal sakta hai.
     *
     * 2 October ko dukaan 11:27 par band hui, aur us ke baad do cash kharche
     * likhe gaye — Food 150, Labour 400. Band karte waqt golak ka hindsa ek
     * dafa mehfooz ho chuka tha, is liye wo 550 us hindse tak pohanche hi
     * nahi. Agli subah purana hindsa utha liya gaya aur golak 550 zyada
     * dikhata raha — aur wo farq roz aage barhta.
     *
     * Rok sirf un kharchon par hai jo DARAZ se jate hain: cash, aur dukaan
     * ke apne khaate ka. Bank se jane wala kharcha golak ko chhuta hi nahi,
     * aur us par dukaan khuli hone ki koi shart nahi.
     */
    if (method === 'CASH' && (dto.scope ?? 'SHOP') === 'SHOP') {
      await this.till.requireOpenAt(
        dto.date ? new Date(dto.date) : new Date(),
        'add the expense',
      );
    }

    const bankId = method === 'ONLINE' && dto.bankAccountId ? dto.bankAccountId : null;
    // `requireOpen` account ka naam bhi wapas karta hai — notification mein
    // "kis bank se gaya" isi se likha jata hai
    const bankName = bankId ? (await this.banks.requireOpen(bankId)).name : '';

    const e = await this.prisma.$transaction(async (tx) => {
      const row = await tx.expense.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          kind: dto.kind,
          scope: dto.scope ?? 'SHOP',
          method: dto.method ?? 'CASH',
          bankAccountId: bankId,
          title: buildTitle(dto),
          amount: dto.amount,
          period: dto.period ?? '',
          paidTo: dto.paidTo?.trim() || '',
          note: dto.note?.trim() || '',
          monthly: dto.monthly ?? false,
          date: dto.date ? new Date(dto.date) : new Date(),
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });
      // Paisa account se nikla — wahan darj
      await this.banks.record(tx, {
        accountId: bankId,
        direction: BankDirection.OUT,
        amount: dto.amount,
        note: row.title,
        srcType: 'expense',
        srcId: row.id,
        date: row.date,
        actor,
      });
      return row;
    });
    await this.events.log(actor, {
      verb: 'recorded an expense',
      icon: 'wallet',
      tone: 'danger',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Expense · ${KIND_LABEL[dto.kind]}`,
      field: 'Amount',
      newValue: `${e.title} · ${money(dto.amount)}`,
      srcType: 'expense',
      srcId: e.id,
      notify: {
        // Paisa kahan se gaya — golak se ya kis bank se. "Expense recorded"
        // se ye sab se zaroori baat gayab thi.
        title: `Expense · ${bankName || (method === 'ONLINE' ? 'Online' : 'Cash')}`,
        body: `${e.title} · ${money(dto.amount)} out`,
        icon: 'wallet',
        tone: 'danger',
        navScreen: 'expenses',
        detail: [
          { l: 'What', v: e.title },
          { l: 'Amount', v: money(dto.amount) },
          { l: 'Kind', v: KIND_LABEL[dto.kind] },
          {
            l: 'Paid from',
            v: method === 'ONLINE' ? `Online — ${bankName || 'bank'}` : 'Cash in hand',
          },
          { l: 'Money', v: 'Out' },
          { l: 'For', v: (dto.scope ?? 'SHOP') === 'HOME' ? 'Home' : 'Shop' },
          ...(dto.paidTo?.trim() ? [{ l: 'Paid to', v: dto.paidTo.trim() }] : []),
          { l: 'By', v: actor.name },
        ],
      },
    });
    return this.get({});
  }

  async update(actor: Actor, id: string, dto: UpdateExpenseDto) {
    const existing = await this.prisma.expense.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Expense not found');
    const e = await this.prisma.expense.update({
      where: { id },
      data: {
        ...(dto.kind !== undefined ? { kind: dto.kind } : {}),
        ...(dto.scope !== undefined ? { scope: dto.scope } : {}),
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.period !== undefined ? { period: dto.period } : {}),
        ...(dto.amount !== undefined ? { amount: dto.amount } : {}),
        ...(dto.method !== undefined ? { method: dto.method } : {}),
        ...(dto.bankAccountId !== undefined ? { bankAccountId: dto.bankAccountId || null } : {}),
        ...(dto.paidTo !== undefined ? { paidTo: dto.paidTo } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.monthly !== undefined ? { monthly: dto.monthly } : {}),
        ...(dto.date !== undefined ? { date: new Date(dto.date) } : {}),
      },
    });
    await this.events.log(actor, {
      verb: 'updated an expense',
      icon: 'edit',
      tone: 'info',
      amount: e.amount,
      action: AuditAction.UPDATE,
      entity: `Expense · ${KIND_LABEL[e.kind]}`,
      field: 'Amount',
      oldValue: money(existing.amount),
      newValue: money(e.amount),
      srcType: 'expense',
      srcId: e.id,
      notify: null,
    });
    return this.get({});
  }

  async remove(actor: Actor, id: string) {
    const e = await this.prisma.expense.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('Expense not found');
    await this.bin.stash(actor, {
      kind: 'expense',
      title: `${KIND_LABEL[e.kind]} · ${money(e.amount)}`,
      sub: e.title,
      amount: e.amount,
      main: e,
    });
    await this.prisma.$transaction(async (tx) => {
      // Account se nikla hua paisa bhi wapas — warna balance ghata rehta us
      // kharche ka jo ab hai hi nahi
      await this.banks.forget(tx, 'expense', id);
      await tx.expense.delete({ where: { id } });
    });
    await this.events.purge('expense', e.id, {
      at: e.createdAt,
      amount: e.amount,
      navScreen: 'expenses',
      bodyContains: money(e.amount),
    });
    await this.events.log(actor, {
      verb: 'deleted an expense',
      icon: 'trash',
      tone: 'danger',
      amount: e.amount,
      action: AuditAction.DELETE,
      entity: `Expense · ${KIND_LABEL[e.kind]}`,
      field: 'Amount',
      oldValue: `${e.title} · ${money(e.amount)}`,
      notify: {
        title: 'Expense deleted',
        body: `${e.title} · ${money(e.amount)}`,
        icon: 'trash',
        tone: 'danger',
        navScreen: 'expenses',
      },
    });
    return this.get({});
  }
}
