import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, BankDirection, Prisma } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { money } from '../common/util/format';
import { randomUUID } from 'node:crypto';
import {
  CreateBankDto,
  UpdateBankDto,
  BankMoveDto,
  BankTransferDto,
} from './dto/bank.dto';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Dukaan ke bank account.
 *
 * Balance kahin likha hua number NAHI hai. Wo hamesha opening balance aur us
 * account ki entries se ginta hai. Wajah seedhi hai: agar balance bhi alag
 * column mein rakha jata, to har jagah do cheezen theek rakhni partin — aur
 * kahin ek bhi jagah chook jati to balance aur entries ka jorh alag alag ho
 * jata, aur pata bhi na chalta ke kaun sahi hai. Ab sirf entries sahi honi
 * chahiyen; balance khud us se banta hai.
 */
@Injectable()
export class BanksService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
  ) {}

  /** Har account ka apna jorh — ek hi query mein. */
  private async balances(): Promise<Map<string, { in: number; out: number }>> {
    const rows = await this.prisma.bankEntry.groupBy({
      by: ['accountId', 'direction'],
      _sum: { amount: true },
    });
    const map = new Map<string, { in: number; out: number }>();
    for (const r of rows) {
      const cur = map.get(r.accountId) ?? { in: 0, out: 0 };
      if (r.direction === BankDirection.IN) cur.in += r._sum.amount ?? 0;
      else cur.out += r._sum.amount ?? 0;
      map.set(r.accountId, cur);
    }
    return map;
  }

  async list(opts: { all?: boolean } = {}) {
    const accounts = await this.prisma.bankAccount.findMany({
      where: opts.all ? {} : { active: true },
      orderBy: [{ active: 'desc' }, { name: 'asc' }],
    });
    const sums = await this.balances();

    const shaped = accounts.map((a) => {
      const s = sums.get(a.id) ?? { in: 0, out: 0 };
      return {
        id: a.id,
        name: a.name,
        title: a.title,
        accountNo: a.accountNo,
        iban: a.iban,
        logoUrl: a.logoUrl,
        openingBalance: a.openingBalance,
        active: a.active,
        note: a.note,
        received: r2(s.in),
        sent: r2(s.out),
        balance: r2(a.openingBalance + s.in - s.out),
      };
    });

    return {
      accounts: shaped,
      summary: {
        count: shaped.filter((a) => a.active).length,
        balance: r2(
          shaped.filter((a) => a.active).reduce((x, a) => x + a.balance, 0),
        ),
        received: r2(shaped.reduce((x, a) => x + a.received, 0)),
        sent: r2(shaped.reduce((x, a) => x + a.sent, 0)),
      },
    };
  }

  /**
   * Sab accounts ki milli hui feed — nayi se purani.
   *
   * Har account ki apni history alag maujood hai, magar rozana ka sawal aksar
   * ye hota hai "abhi abhi kya hua", na ke "falan account mein kya hua". Is
   * liye yahan sab kuch ek jagah, waqt ki tarteeb se.
   *
   * Transfer ke do sire hote hain (ek account se nikla, doosre mein aaya).
   * Dono alag alag dikhane se list mein do entries aati hain jo ek hi baat
   * kehti hain — is liye har sire ke sath doosre account ka naam bhi bhej
   * dete hain, taake ek hi lakeer poori baat keh de.
   */
  async activity(opts: { limit?: number; accountId?: string } = {}) {
    const take = Math.min(Math.max(opts.limit ?? 60, 1), 300);
    const entries = await this.prisma.bankEntry.findMany({
      where: opts.accountId ? { accountId: opts.accountId } : {},
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take,
      include: {
        account: { select: { id: true, name: true, logoUrl: true, accountNo: true } },
      },
    });

    // Transfer ka doosra sira — ek hi `srcId` par dono entries hoti hain
    const transferIds = entries
      .filter((e) => e.srcType === 'transfer')
      .map((e) => e.srcId);
    const pairs = transferIds.length
      ? await this.prisma.bankEntry.findMany({
          where: { srcType: 'transfer', srcId: { in: transferIds } },
          include: { account: { select: { id: true, name: true } } },
        })
      : [];

    return {
      entries: entries.map((e) => {
        const other =
          e.srcType === 'transfer'
            ? pairs.find((p) => p.srcId === e.srcId && p.accountId !== e.accountId)
            : null;
        return {
          id: e.id,
          direction: e.direction,
          amount: e.amount,
          note: e.note,
          srcType: e.srcType,
          srcId: e.srcId,
          date: e.date,
          byName: e.byName,
          source: e.source,
          account: e.account,
          // Transfer par doosri taraf ka account — "kis se / kis ko"
          otherAccount: other ? other.account : null,
        };
      }),
    };
  }

  /**
   * Ek account — uski poori aamad-o-raft ke sath.
   *
   * `limit = 0` ka matlab "koi hadd nahi" — ye sirf khata chhapne ke liye hai
   * (`:id/ledger`). Screen ke liye hadd apni jagah rehti hai: wahan aakhri do
   * sau lakeeren kaafi hoti hain aur poora record utarna faltu bojh hai.
   */
  async findOne(id: string, limit = 200) {
    const a = await this.prisma.bankAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Bank account not found');
    const entries = await this.prisma.bankEntry.findMany({
      where: { accountId: id },
      orderBy: { date: 'desc' },
      ...(limit > 0 ? { take: Math.min(limit, 500) } : {}),
    });
    const sums = (await this.balances()).get(id) ?? { in: 0, out: 0 };
    const items = await this.itemsFor(entries);
    return {
      ...a,
      received: r2(sums.in),
      sent: r2(sums.out),
      balance: r2(a.openingBalance + sums.in - sums.out),
      entries: entries.map((e) => ({
        id: e.id,
        direction: e.direction,
        amount: e.amount,
        note: e.note,
        srcType: e.srcType,
        srcId: e.srcId,
        date: e.date,
        byName: e.byName,
        /** Bill/wapasi ka poora maal — statement par yehi chhapta hai */
        items: (e.srcId && items.get(e.srcId)) || '',
      })),
    };
  }

  /**
   * Bill ka poora maal — "DAP × 2 bag, Sona Urea × 1 bag, …".
   *
   * Bank ki entry par sirf `note` hota hai, aur wo jagah bachane ke liye kata
   * hua hota hai: "DAP + 3 more". Screen par wo kaafi hai — lakeer par itni
   * jagah hai bhi nahi — magar kaghaz par chhapa hua statement ek record hai,
   * aur us mein "+ 3 more" ek aisa sawal hai jis ka jawab us kaghaz par kahin
   * nahi hota.
   *
   * Do query mein sab: bill aur wapasi alag alag, magar har ek ki ek hi dafa.
   */
  private async itemsFor(entries: { srcType: string | null; srcId: string | null }[]) {
    const idsOf = (kind: string) =>
      [...new Set(entries.filter((e) => e.srcType === kind && e.srcId).map((e) => e.srcId))] as string[];
    const saleIds = idsOf('sale');
    const returnIds = idsOf('saleReturn');
    const out = new Map<string, string>();
    if (!saleIds.length && !returnIds.length) return out;

    const text = (xs: { productName: string; qty: number; unit: string }[]) =>
      xs.map((i) => `${i.productName} × ${i.qty} ${i.unit}`).join(', ');

    const [sales, returns] = await Promise.all([
      saleIds.length
        ? this.prisma.sale.findMany({
            where: { id: { in: saleIds } },
            select: { id: true, items: { select: { productName: true, qty: true, unit: true } } },
          })
        : [],
      returnIds.length
        ? this.prisma.saleReturn.findMany({
            where: { id: { in: returnIds } },
            select: { id: true, items: { select: { productName: true, qty: true, unit: true } } },
          })
        : [],
    ]);

    for (const s of [...sales, ...returns]) out.set(s.id, text(s.items));
    return out;
  }

  async create(actor: Actor, dto: CreateBankDto) {
    // Offline bana hua account apna id saath laata hai. Dobara upload ho jaye
    // to chup chaap guzar jao — warna har sync par wahi bank phir se ban jata.
    if (dto.id) {
      const already = await this.prisma.bankAccount.findUnique({ where: { id: dto.id } });
      if (already) return this.list({ all: true });
    }
    const a = await this.prisma.bankAccount.create({
      data: {
        ...(dto.id ? { id: dto.id } : {}),
        name: dto.name.trim(),
        title: dto.title?.trim() ?? '',
        accountNo: dto.accountNo?.trim() ?? '',
        iban: dto.iban?.trim().toUpperCase() ?? '',
        logoUrl: dto.logoUrl ?? '',
        openingBalance: dto.openingBalance ?? 0,
        note: dto.note?.trim() ?? '',
        byUserId: actor.id,
        byName: actor.name,
        source: actor.source ?? '',
      },
    });
    await this.events.log(actor, {
      verb: 'added a bank account',
      icon: 'bank',
      tone: 'info',
      amount: a.openingBalance,
      action: AuditAction.CREATE,
      entity: `Bank · ${a.name}`,
      field: 'Opening balance',
      newValue: money(a.openingBalance),
      notify: {
        title: 'Bank account added',
        body: `${a.name}${a.accountNo ? ' · ' + a.accountNo : ''}`,
        icon: 'bank',
        tone: 'info',
        navScreen: 'banks',
      },
    });
    return this.list({ all: true });
  }

  /**
   * Account ki tafseel ab badli nahi ja sakti.
   *
   * Naam, number, IBAN aur opening balance — ye sab us paisay ki bunyaad
   * hain jo pehle se is account mein aa-ja chuka hai. Inhen baad mein badal
   * dena purane bill aur kharchon ko ghalat account ka bana deta hai, aur
   * balance ka jorh chup chaap badal jata hai.
   *
   * Sirf ek cheez ki ijazat hai: account band karna (aur band ko wapas
   * khol dena). Naam waghera ghalat ho to naya account bana kar purane ko
   * band kar dein — record dono ka salamat rehta hai.
   */
  async update(actor: Actor, id: string, dto: UpdateBankDto) {
    const before = await this.prisma.bankAccount.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Bank account not found');

    /*
     * PEHLE YAHAN HAR TABDEELI PAR ROK THI, aur wo bohat zyada thi.
     *
     * Dalil ye thi ke naam ya number badalne se purane bill be-jorh ho jate
     * hain. Ye durust nahi: har `BankEntry` aur har kharcha `accountId` se
     * jura hota hai, naam se nahi. Naam, title, number aur logo sirf LABEL
     * hain — unhen theek karne se koi jorh nahi tootta; ulta wo har jagah ek
     * saath theek ho jate hain.
     *
     * Aur us rok ka nateeja bura tha. Jo raasta bacha tha — "naya account
     * bana kar purane ko band kar dein" — us se ek hi asli bank account DO
     * record mein bant jata, aur paisay ka safar do jagah se parhna parta.
     * Yani rok ne hisaab bachaya nahi, tora tha.
     *
     * Asal aitraz badalne par nahi tha, KHAMOSHI SE badalne par tha (wo lafz
     * neeche `remove()` ke comment mein aaj bhi likha hai). Is liye rok hat
     * gayi aur us ki jagah nishan aa gaya: har badla hua khana Audit Log
     * mein purane aur naye hindse ke sath likha jata hai.
     */
    const changes: [string, string, string][] = [];
    const note = (label: string, was: string, now: string) => {
      if (was !== now) changes.push([label, was, now]);
    };
    if (dto.name !== undefined) note('Name', before.name, dto.name);
    if (dto.title !== undefined) note('Account title', before.title, dto.title);
    if (dto.accountNo !== undefined) note('Account number', before.accountNo, dto.accountNo);
    if (dto.iban !== undefined) note('IBAN', before.iban, dto.iban);
    if (dto.logoUrl !== undefined) note('Logo', before.logoUrl || '—', dto.logoUrl || '—');
    if (dto.note !== undefined) note('Note', before.note || '—', dto.note || '—');
    /*
     * Opening balance baqi khanon jaisa nahi — ye label nahi, paisa hai.
     *
     * Isay badalne se account ka pehla din khisak jata hai aur us ke baad ka
     * HAR balance utna hi upar ya neeche ho jata hai, bina kisi entry ke. Is
     * liye ye alag se, apni qatar mein likha jata hai — taake Audit Log
     * dekhne wale ko ye naam badalne jaisa mamooli na lage.
     */
    if (dto.openingBalance !== undefined) {
      note('Opening balance', money(before.openingBalance), money(dto.openingBalance));
    }

    const a = await this.prisma.bankAccount.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.accountNo !== undefined ? { accountNo: dto.accountNo } : {}),
        ...(dto.iban !== undefined ? { iban: dto.iban } : {}),
        ...(dto.logoUrl !== undefined ? { logoUrl: dto.logoUrl } : {}),
        ...(dto.note !== undefined ? { note: dto.note } : {}),
        ...(dto.openingBalance !== undefined ? { openingBalance: dto.openingBalance } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });

    for (const [field, oldValue, newValue] of changes) {
      await this.events.log(actor, {
        verb: 'edited a bank account',
        icon: 'bank',
        tone: field === 'Opening balance' ? 'gold' : 'info',
        action: AuditAction.UPDATE,
        entity: `Bank · ${a.name}`,
        field,
        oldValue,
        newValue,
      });
    }
    /*
     * Band/chalu hona apni alag qatar hai.
     *
     * Ye pehle "baqi kuch nahi badla" wali soorat maan kar likha jata tha.
     * Ab naam aur status ek saath badal sakte hain, aur us soorat mein
     * status ka nishan chhoot jata — Audit Log dekhne wale ko account band
     * hone ki koi khabar hi na hoti.
     */
    if (before.active !== a.active) {
      await this.events.log(actor, {
        verb: a.active ? 'reopened a bank account' : 'closed a bank account',
        icon: 'bank',
        tone: 'info',
        action: AuditAction.UPDATE,
        entity: `Bank · ${a.name}`,
        field: 'Status',
        oldValue: before.active ? 'Active' : 'Closed',
        newValue: a.active ? 'Active' : 'Closed',
      });
    }
    return this.list({ all: true });
  }

  /**
   * Account hatana.
   *
   * Jis account par lenden ho chuka hai use mitaya nahi jata — us se purane
   * bill aur kharche apna account kho dete. Aise account ko band (inactive)
   * kar dete hain: nayi jagah nazar nahi aata, magar purana record salamat.
   */
  /**
   * Account band karna — mitana nahi.
   *
   * Bank ka account paisay ka record hai, koi list ka naam nahi. Ek dafa
   * bana kar us se lenden shuru ho jaye to us ka naam ya number badalna,
   * ya usay mita dena, purane bill aur kharchon ko be-jorh kar deta hai —
   * aur wo bhi khamoshi se. Is liye ab sirf ek hi raasta hai: band kar do.
   *
   * Band account nayi jagah nazar nahi aata (POS, kharche, transfer), magar
   * purana record us ke naam ke sath salamat rehta hai.
   */
  async remove(actor: Actor, id: string) {
    const a = await this.prisma.bankAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Bank account not found');
    if (!a.active) {
      throw new BadRequestException(`"${a.name}" is already closed.`);
    }
    await this.prisma.bankAccount.update({
      where: { id },
      data: { active: false },
    });
    await this.events.log(actor, {
      verb: 'closed a bank account',
      icon: 'bank',
      tone: 'gold',
      action: AuditAction.UPDATE,
      entity: `Bank · ${a.name}`,
      field: 'Status',
      oldValue: 'Active',
      newValue: 'Closed',
      notify: {
        title: 'Bank account closed',
        body: a.name,
        icon: 'bank',
        tone: 'gold',
        navScreen: 'banks',
      },
    });
    return { ...(await this.list({ all: true })), closed: true };
  }

  /**
   * Haath se paisa daalna ya nikalna.
   *
   * Bikri aur kharche khud apni entry banate hain; ye us ke liye hai jo un ke
   * bahar hota hai — malik ne apni jeb se daala, ya account se cash nikaal
   * liya.
   */
  async move(actor: Actor, id: string, dto: BankMoveDto) {
    // Offline ki gayi entry dobara upload ho gayi — wahi paisa do dafa darj
    // nahi hona chahiye
    if (dto.clientRef) {
      const already = await this.prisma.bankEntry.findUnique({
        where: { clientRef: dto.clientRef },
      });
      if (already) return this.findOne(id);
    }

    const a = await this.prisma.bankAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('Bank account not found');
    if (!a.active) throw new BadRequestException('This account is closed.');

    const dir = dto.direction === 'OUT' ? BankDirection.OUT : BankDirection.IN;
    await this.prisma.$transaction(async (tx) => {
      await this.record(tx, {
        accountId: id,
        direction: dir,
        amount: dto.amount,
        note: dto.note?.trim() || (dir === BankDirection.IN ? 'Deposit' : 'Withdrawal'),
        srcType: '',
        srcId: '',
        date: dto.date ? new Date(dto.date) : new Date(),
        actor,
        clientRef: dto.clientRef,
      });
    });
    await this.events.log(actor, {
      verb: dir === BankDirection.IN ? 'deposited to bank' : 'withdrew from bank',
      icon: 'bank',
      tone: dir === BankDirection.IN ? 'green' : 'gold',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Bank · ${a.name}`,
      field: 'Amount',
      newValue: money(dto.amount),
      notify: {
        title: dir === BankDirection.IN ? 'Money into the bank' : 'Money out of the bank',
        body: `${money(dto.amount)} · ${a.name}`,
        icon: 'bank',
        tone: 'info',
        navScreen: 'banks',
      },
    });
    return this.findOne(id);
  }

  // ------------------------------------------------------------------
  // Baqi module in do ko bulate hain — bikri, kharcha, wapasi, wasooli
  // ------------------------------------------------------------------

  /**
   * Kisi waqia ki bank entry banao.
   *
   * `tx` isliye lete hain ke ye hamesha usi transaction ka hissa bane jis
   * mein asal waqia bana — warna bill ban jata aur bank entry reh jati, ya
   * ulta.
   */
  async record(
    tx: Prisma.TransactionClient,
    opts: {
      accountId?: string | null;
      direction: BankDirection;
      amount: number;
      note: string;
      srcType: string;
      srcId: string;
      date?: Date;
      actor?: Actor;
      /** Offline entry ka nishan — sirf wahan se aata hai jahan qatar chalti hai. */
      clientRef?: string;
    },
  ) {
    if (!opts.accountId || opts.amount <= 0) return;
    await tx.bankEntry.create({
      data: {
        accountId: opts.accountId,
        direction: opts.direction,
        amount: r2(opts.amount),
        note: opts.note,
        srcType: opts.srcType,
        srcId: opts.srcId,
        date: opts.date ?? new Date(),
        byUserId: opts.actor?.id,
        byName: opts.actor?.name ?? '',
        source: opts.actor?.source ?? '',
        ...(opts.clientRef ? { clientRef: opts.clientRef } : {}),
      },
    });
  }

  /** Waqia mit gaya — uski bank entry bhi jaye. */
  async forget(
    tx: Prisma.TransactionClient,
    srcType: string,
    srcId: string,
  ) {
    await tx.bankEntry.deleteMany({ where: { srcType, srcId } });
  }

  /**
   * Ek account se doosre mein paisa.
   *
   * Dono taraf ki entry ek hi `srcId` se jurhi hoti hai — is liye baad mein
   * pata rehta hai ke ye do alag lenden nahi, ek hi transfer ke do sire hain.
   */
  async transfer(
    actor: Actor,
    fromId: string,
    dto: BankTransferDto,
  ) {
    if (fromId === dto.toAccountId) {
      throw new BadRequestException('Choose a different account to send to.');
    }

    // Offline transfer ka nishan seedha `srcId` ban jata hai — is liye dobara
    // upload par sirf itna dekhna kaafi hai ke us nishan ki entry pehle se hai
    // ya nahi. Dono sire ek hi `srcId` par hote hain, to ek ki maujoodgi hi
    // poore transfer ka pata de deti hai.
    if (dto.clientRef) {
      const already = await this.prisma.bankEntry.findFirst({
        where: { srcType: 'transfer', srcId: dto.clientRef },
      });
      if (already) return this.list({ all: true });
    }

    const [from, to] = await Promise.all([
      this.requireOpen(fromId),
      this.requireOpen(dto.toAccountId),
    ]);

    const when = dto.date ? new Date(dto.date) : new Date();
    const ref = dto.clientRef || randomUUID();
    const note = dto.note?.trim() || '';

    await this.prisma.$transaction(async (tx) => {
      await this.record(tx, {
        accountId: fromId,
        direction: BankDirection.OUT,
        amount: dto.amount,
        note: note || `Transfer to ${to.name}`,
        srcType: 'transfer',
        srcId: ref,
        date: when,
        actor,
      });
      await this.record(tx, {
        accountId: dto.toAccountId,
        direction: BankDirection.IN,
        amount: dto.amount,
        note: note || `Transfer from ${from.name}`,
        srcType: 'transfer',
        srcId: ref,
        date: when,
        actor,
      });
    });

    await this.events.log(actor, {
      verb: 'moved money between bank accounts',
      icon: 'bank',
      tone: 'info',
      amount: dto.amount,
      action: AuditAction.CREATE,
      entity: `Bank · ${from.name} → ${to.name}`,
      field: 'Amount',
      newValue: money(dto.amount),
      srcType: 'transfer',
      srcId: ref,
      notify: {
        title: 'Bank transfer',
        body: `${money(dto.amount)} · ${from.name} → ${to.name}`,
        icon: 'bank',
        tone: 'info',
        navScreen: 'banks',
      },
    });
    return this.list({ all: true });
  }

  /** Account maujood aur khula hai? Online lenden se pehle jaanch. */
  async requireOpen(accountId: string) {
    const a = await this.prisma.bankAccount.findUnique({
      where: { id: accountId },
      select: { id: true, name: true, active: true },
    });
    if (!a) throw new BadRequestException('That bank account no longer exists.');
    if (!a.active) throw new BadRequestException(`"${a.name}" is closed.`);
    return a;
  }
}
