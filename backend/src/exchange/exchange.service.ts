import { Injectable, NotFoundException } from '@nestjs/common';
import { AuditAction, BankDirection, ExchangeKind } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { BanksService } from '../banks/banks.service';
import { TillService } from '../common/cash/till.service';
import { money } from '../common/util/format';
import { CreateExchangeDto } from './dto/exchange.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Paisa badalna — golak aur bank ke darmiyan, customer ki khatir.
 *
 * Counter par ye rozana hota hai. Koi cash le kar aata hai aur kehta hai
 * "ye rakh lo, mere account mein bhej do". Koi ulta karta hai: hamare account
 * mein bhej deta hai aur cash le jata hai.
 *
 * YE BIKRI NAHI HAI. Na maal jata hai, na munafa banta hai, na kisi ka khata
 * chalta hai. Wohi paisa ek jagah se doosri jagah jata hai — golak se bank,
 * ya bank se golak. Isi liye ye Sale ya SupplierPayment ke saath nahi rakha
 * gaya: un mein rakhne se har hindsa (bikri, munafa, baqaya) is se bigarta,
 * halanke dukaan ka kuch bhi kam-zyada nahi hua.
 *
 * DONO TARAF EK SAATH BADALTI HAIN. Ek taraf likh kar doosri chhor dene se
 * paisa gum ya paida hota hua nazar aata hai — aur wo farq roz barhta rehta
 * hai. Isi liye bank ki entry aur ye record ek hi transaction mein bante hain.
 */
@Injectable()
export class ExchangeService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private banks: BanksService,
    private till: TillService,
  ) {}

  /** Ab tak ke lenden — naye se purane. */
  async list(limit = 60) {
    const take = Math.min(Math.max(limit, 1), 300);
    const rows = await this.prisma.moneyExchange.findMany({
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take,
    });

    const ids = [...new Set(rows.map((r) => r.bankAccountId))];
    const accounts = ids.length
      ? await this.prisma.bankAccount.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, title: true, logoUrl: true },
        })
      : [];
    const byId = new Map(accounts.map((a) => [a.id, a]));

    const sum = (k: ExchangeKind) =>
      r2(rows.filter((r) => r.kind === k).reduce((a, r) => a + r.amount, 0));

    return {
      rows: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        amount: r.amount,
        partyName: r.partyName,
        partyPhone: r.partyPhone,
        note: r.note,
        date: r.date,
        byName: r.byName,
        bank: byId.get(r.bankAccountId) ?? null,
      })),
      summary: {
        cashIn: sum(ExchangeKind.CASH_IN),
        cashOut: sum(ExchangeKind.CASH_OUT),
        count: rows.length,
      },
    };
  }

  async create(actor: Actor, dto: CreateExchangeDto) {
    // Offline hua kaam dobara upload ho gaya — wahi paisa do dafa na hile
    if (dto.id) {
      const already = await this.prisma.moneyExchange.findUnique({
        where: { id: dto.id },
      });
      if (already) return this.list();
    }

    const bank = await this.prisma.bankAccount.findUnique({
      where: { id: dto.bankAccountId },
    });
    if (!bank) throw new NotFoundException('Bank account not found');
    await this.banks.requireOpen(bank.id);

    const cashIn = dto.kind === ExchangeKind.CASH_IN;
    const when = dto.date ? new Date(dto.date) : new Date();

    /*
     * Bank ka rukh hamesha golak ka ULTA hota hai.
     *
     * Cash daraz mein aaya to wo paisa hamare bank se nikla (hum ne customer ke
     * account mein bheja). Cash daraz se gaya to wo hamare bank mein aaya.
     *
     * Ye nikala jata hai, alag se poochha nahi jata — poochhne se ek soorat
     * banti jahan dono taraf ek hi rukh likh diya jaye, aur us se paisa paida
     * hota hua nazar aata.
     */
    const bankDir = cashIn ? BankDirection.OUT : BankDirection.IN;

    /*
     * Paisa badalne mein daraz DONO rukh par hilti hai — cash andar aaye
     * ya bahar jaye. Is liye yahan rok har soorat mein lagti hai.
     */
    await this.till.requireOpenAt(
      dto.date ? new Date(dto.date) : new Date(),
      'record the exchange',
    );

    const row = await this.prisma.$transaction(async (tx) => {
      const x = await tx.moneyExchange.create({
        data: {
          ...(dto.id ? { id: dto.id } : {}),
          kind: dto.kind,
          amount: dto.amount,
          bankAccountId: bank.id,
          partyName: dto.partyName ?? '',
          partyPhone: dto.partyPhone ?? '',
          note: dto.note ?? '',
          date: when,
          byUserId: actor.id,
          byName: actor.name,
          source: actor.source ?? '',
        },
      });

      await this.banks.record(tx, {
        accountId: bank.id,
        direction: bankDir,
        amount: dto.amount,
        note: cashIn
          ? `Exchange — cash taken${dto.partyName ? ` from ${dto.partyName}` : ''}`
          : `Exchange — cash given${dto.partyName ? ` to ${dto.partyName}` : ''}`,
        srcType: 'exchange',
        srcId: x.id,
        date: when,
        actor,
      });

      return x;
    });

    await this.events.log(actor, {
      verb: cashIn ? 'took cash and sent from bank' : 'received in bank and gave cash',
      icon: 'refresh',
      tone: 'info',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Exchange · ${bank.name}`,
      field: cashIn ? 'Cash in' : 'Cash out',
      newValue: money(dto.amount) + (dto.partyName ? ` · ${dto.partyName}` : ''),
      srcType: 'exchange',
      srcId: row.id,
    });

    return this.list();
  }
}
