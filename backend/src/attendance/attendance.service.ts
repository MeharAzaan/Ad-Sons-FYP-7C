import { BadRequestException, Injectable } from '@nestjs/common';
import { AttendanceStatus, AuditAction, Role } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';
import { WhatsappService } from '../common/whatsapp/whatsapp.service';
import { isYmd, shopDayStart, shopToday } from '../common/util/shop-day';
import { money } from '../common/util/format';
import { MarkAttendanceDto } from './dto/attendance.dto';

/**
 * Mahine mein kitni ghairhaziri maaf hai.
 *
 * Char. Is se zyada par tankhwah se katauti hoti hai.
 */
const ALLOWED_ABSENTS = 4;

/**
 * Char se zyada ghairhaziri par kitna kat-ta hai.
 *
 * Ye EK DAFA ka hindsa hai, har ghairhaziri ka nahi: paanch din ghair hazir
 * rehne par bhi utna hi, aur aath din par bhi utna hi. Yehi tay hua tha.
 */
const DEDUCTION = 1000;

/** "2026-12" — mahina, dukaan ke waqt se. */
const monthOf = (ymd: string) => ymd.slice(0, 7);

/**
 * HAZIRI — HAR ADMIN APNI KHUD LAGATA HAI.
 *
 * GHAIRHAZIRI GINI JATI HAI, LIKHI NAHI JATI.
 *
 * Pehla khayal yehi aata hai ke banda "Absent" ka khana bhi khud bhare. Magar
 * ghair hazir banda us din app kholta hi nahi — aur jo khana koi nahi bharta
 * wo hamesha khali rehta hai. Is liye ginti ULTI hai: dukaan jin dinon KHULI
 * thi un mein se jis din haziri ka koi nishan nahi, wo din ghairhaziri hai.
 *
 * Dukaan ke khule hue din `ShopSession` se aate hain — wohi dukaan ka apna
 * record hai ke kis din kaam hua. Chhuttiyan, Jummah, fasal ka mausam — kuch
 * alag se likhna nahi parta, kyunki jis din dukaan khuli hi nahi us din kisi
 * se haziri ka sawal hi nahi.
 */
@Injectable()
export class AttendanceService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
    private whatsapp: WhatsappService,
  ) {}

  /** Mahina theek shakl mein hai ya nahi — "2026-12" */
  private cleanMonth(month?: string): string {
    if (!month) return monthOf(shopToday());
    if (!/^\d{4}-\d{2}$/.test(month)) {
      throw new BadRequestException('Month should look like 2026-12.');
    }
    return month;
  }

  /**
   * Us mahine ke wo din jin mein dukaan KHULI thi — aaj tak.
   *
   * Aane wale din nahi ginay jate: jo din abhi aaya hi nahi, us ki
   * ghairhaziri likhna bemaani hai. Aaj ka din GINTI MEIN HAI, magar us par
   * narmi barti jati hai (neeche dekhein).
   */
  private async openDays(month: string): Promise<string[]> {
    const from = shopDayStart(`${month}-01`);
    const sessions = await this.prisma.shopSession.findMany({
      where: { openedAt: { gte: from } },
      select: { openedAt: true },
      orderBy: { openedAt: 'asc' },
    });
    const today = shopToday();
    const days = new Set<string>();
    for (const s of sessions) {
      const d = shopToday(s.openedAt);
      if (d.startsWith(month) && d <= today) days.add(d);
    }
    return [...days].sort();
  }

  /**
   * Ek bande ka mahine ka hisaab.
   *
   * AAJ KA DIN GHAIRHAZIRI MEIN NAHI GINA JATA. Dukaan subah khulti hai aur
   * banda thori der baad pohnchta hai; us darmiyan screen us ko ghair hazir
   * likh kar dikhati to hindsa roz subah ghalat hota. Aaj ka din "abhi baqi
   * hai" ke taur par alag dikhta hai.
   */
  private tally(days: string[], marks: Map<string, AttendanceStatus>) {
    const today = shopToday();
    let present = 0;
    let leave = 0;
    const absentDays: string[] = [];

    for (const d of days) {
      const m = marks.get(d);
      if (m === AttendanceStatus.PRESENT) present += 1;
      else if (m === AttendanceStatus.LEAVE) leave += 1;
      else if (d !== today) absentDays.push(d);
    }

    const absents = absentDays.length;
    const extra = Math.max(0, absents - ALLOWED_ABSENTS);
    return {
      openDays: days.length,
      present,
      leave,
      absents,
      absentDays,
      /** Kitni ghairhaziri maaf hai, aur kitni bach gayi */
      allowed: ALLOWED_ABSENTS,
      left: Math.max(0, ALLOWED_ABSENTS - absents),
      /** Char se zyada hui to katauti — ek dafa ka hindsa */
      deduction: extra > 0 ? DEDUCTION : 0,
      /** Aaj ki haziri lagi hai ya nahi — screen ka pehla sawal yehi hai */
      todayMarked: marks.get(today) ?? null,
    };
  }

  /** Apni haziri lagana — aaj ki, ya kisi guzre hue din ki. */
  async mark(actor: Actor, dto: MarkAttendanceDto) {
    const day = dto.day ?? shopToday();
    if (!isYmd(day)) throw new BadRequestException('Day should look like 2026-12-02.');
    if (day > shopToday()) {
      throw new BadRequestException('That day has not come yet.');
    }
    if (!actor.id) throw new BadRequestException('Sign in again to mark attendance.');

    const status = dto.status ?? AttendanceStatus.PRESENT;
    const note = dto.note?.trim() ?? '';
    if (status === AttendanceStatus.LEAVE && note.length < 3) {
      throw new BadRequestException('Write why you were on leave.');
    }

    const before = await this.prisma.attendance.findUnique({
      where: { userId_day: { userId: actor.id, day } },
    });

    await this.prisma.attendance.upsert({
      where: { userId_day: { userId: actor.id, day } },
      create: {
        userId: actor.id,
        day,
        status,
        note,
        source: actor.source ?? '',
      },
      update: { status, note, markedAt: new Date(), source: actor.source ?? '' },
    });

    await this.events.log(actor, {
      verb: before ? 'changed their attendance' : 'marked their attendance',
      icon: 'check',
      tone: status === AttendanceStatus.PRESENT ? 'green' : 'gold',
      action: before ? AuditAction.UPDATE : AuditAction.CREATE,
      entity: `Attendance · ${actor.name}`,
      field: day,
      ...(before ? { oldValue: before.status } : {}),
      newValue: status + (note ? ` · ${note}` : ''),
      notify: null,
    });

    const mine = await this.me(actor, monthOf(day));
    /*
     * Char se zyada hote hi CEO ko khabar.
     *
     * Khabar SIRF US LAMHE jati hai jab hadd TOOTI ho — har haziri par nahi.
     * Warna paanchwein din ke baad har dafa wohi paigham dobara jata aur
     * phone par us ka koi maani na rehta.
     */
    if (mine.deduction > 0 && (before?.status ?? null) !== status) {
      await this.alertCeo(actor.name, monthOf(day), mine.absents, mine.deduction);
    }
    return mine;
  }

  /**
   * CEO ko khabar — app par bhi, aur phone par bhi.
   *
   * Dono is liye ke app ki ghanti counter par parhi jati hai aur phone CEO ke
   * paas rehta hai. Tankhwah ka faisla CEO karta hai, is liye khabar us tak
   * usi waqt pohnchni chahiye.
   */
  private async alertCeo(
    who: string,
    month: string,
    absents: number,
    deduction: number,
  ) {
    await this.prisma.notification.create({
      data: {
        title: 'Attendance — more than 4 absents',
        body: `${who} · ${absents} absents in ${month} · ${money(deduction)} salary deduction`,
        icon: 'users',
        tone: 'danger',
        navScreen: 'attendance',
        srcType: 'attendance',
        srcId: `${month}|${who}`,
      },
    });

    void this.whatsapp.send(
      [
        '*Attendance alert*',
        '',
        `${who} has ${absents} absents in ${month}.`,
        `That is more than the ${ALLOWED_ABSENTS} allowed, so a ${money(deduction)} salary deduction applies.`,
      ].join('\n'),
    );
  }

  /** Apna mahina — admin yehi dekhta hai. */
  async me(actor: Actor, month?: string) {
    const m = this.cleanMonth(month);
    if (!actor.id) throw new BadRequestException('Sign in again to see attendance.');

    const [days, rows] = await Promise.all([
      this.openDays(m),
      this.prisma.attendance.findMany({
        where: { userId: actor.id, day: { startsWith: m } },
        orderBy: { day: 'asc' },
      }),
    ]);

    const marks = new Map(rows.map((r) => [r.day, r.status]));
    return {
      month: m,
      today: shopToday(),
      ...this.tally(days, marks),
      days: days.map((d) => {
        const r = rows.find((x) => x.day === d);
        return {
          day: d,
          status: r?.status ?? null,
          note: r?.note ?? '',
          markedAt: r?.markedAt ?? null,
        };
      }),
    };
  }

  /**
   * Poori sheet — sab admins ek saath. CEO aur senior admin ke liye.
   *
   * CEO khud is ginti mein nahi aata: wo counter par haziri nahi lagata, aur
   * us ki tankhwah ka sawal hi nahi.
   */
  async sheet(month?: string) {
    const m = this.cleanMonth(month);
    const [days, users] = await Promise.all([
      this.openDays(m),
      this.prisma.user.findMany({
        where: { role: { in: [Role.ADMIN, Role.SENIOR_ADMIN] }, status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, initials: true, avatarGradient: true, role: true },
      }),
    ]);

    const rows = await this.prisma.attendance.findMany({
      where: { day: { startsWith: m }, userId: { in: users.map((u) => u.id) } },
    });

    const staff = users.map((u) => {
      const mine = rows.filter((r) => r.userId === u.id);
      const marks = new Map(mine.map((r) => [r.day, r.status]));
      return {
        ...u,
        ...this.tally(days, marks),
        marks: Object.fromEntries(mine.map((r) => [r.day, r.status])),
      };
    });

    return {
      month: m,
      today: shopToday(),
      allowed: ALLOWED_ABSENTS,
      deductionAmount: DEDUCTION,
      openDays: days,
      staff,
      /** Kitnon ki katauti banti hai — CEO ka pehla sawal yehi hota hai */
      overLimit: staff.filter((s) => s.deduction > 0).length,
    };
  }
}
