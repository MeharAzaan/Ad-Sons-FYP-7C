import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { Actor, EventsService } from '../common/events/events.service';

/**
 * Har naye login ka pehla password — sab ke liye ek hi.
 *
 * Ye dukaan ka faisla hai: counter par bethe bande ko har grower ke liye alag
 * password sambhalna nahi parta, bas ek hi jumla batana hota hai. Qeemat ye
 * hai ke jis ko ye password aur kisi grower ka Gmail maloom ho, wo us ka
 * khata khol sakta hai — jab tak grower khud badal na le. Isi liye portal par
 * "password badlein" numaya rakha gaya hai.
 */
export const DEFAULT_PORTAL_PASSWORD = 'CHANGE_ME';

@Injectable()
export class CustomerLoginService {
  constructor(
    private prisma: PrismaService,
    private events: EventsService,
  ) {}

  private async customerOrThrow(id: string) {
    const c = await this.prisma.customer.findUnique({
      where: { id },
      select: { id: true, name: true, code: true },
    });
    if (!c) throw new NotFoundException('Customer not found');
    return c;
  }

  /**
   * Ek email do jagah nahi ho sakta.
   *
   * Staff ka login `User` mein hai aur grower ka `CustomerLogin` mein. Dono
   * mein ek hi email ho to login ke waqt ye sawal paida ho jata hai ke ye kis
   * ka hai — aur us ka koi sahi jawab nahi. Is liye banate waqt hi rok dete
   * hain.
   */
  private async assertEmailFree(email: string, exceptCustomerId?: string) {
    const e = email.toLowerCase().trim();
    const staff = await this.prisma.user.findUnique({ where: { email: e } });
    if (staff) {
      throw new BadRequestException(
        'This email already belongs to a staff account. Please use a different email.',
      );
    }
    const other = await this.prisma.customerLogin.findUnique({
      where: { email: e },
      include: { customer: { select: { name: true, code: true } } },
    });
    if (other && other.customerId !== exceptCustomerId) {
      throw new BadRequestException(
        `This email is already used by ${other.customer.name} (${other.customer.code}).`,
      );
    }
    return e;
  }

  private shape(
    login: {
      email: string;
      active: boolean;
      lastLoginAt: Date | null;
      createdAt: Date;
    } | null,
  ) {
    if (!login) return { exists: false as const };
    return {
      exists: true as const,
      email: login.email,
      active: login.active,
      lastLoginAt: login.lastLoginAt,
      createdAt: login.createdAt,
    };
  }

  async get(customerId: string) {
    await this.customerOrThrow(customerId);
    const login = await this.prisma.customerLogin.findUnique({
      where: { customerId },
    });
    return this.shape(login);
  }

  async create(actor: Actor, customerId: string, email: string) {
    const c = await this.customerOrThrow(customerId);
    const exists = await this.prisma.customerLogin.findUnique({
      where: { customerId },
    });
    if (exists) {
      throw new BadRequestException(
        'This customer already has a login. Change the email or reset the password instead.',
      );
    }
    const e = await this.assertEmailFree(email);

    /*
     * EK SAATH DO DARKHWASTEIN — upar wali jaanch kaafi nahi.
     *
     * Dono darkhwastein `findUnique` paar kar jati hain (us waqt login hai hi
     * nahi), phir dono likhne jati hain. Ek ban jati hai, doosri par database
     * ka pehra (`customerId @unique`) chalta hai — aur wohi pehra is qaide ka
     * ASAL muhafiz hai, screen ki jaanch nahi.
     *
     * Masla sirf jawab ka tha: database ka inkaar kacha 500 ban kar bahar jata
     * tha. Live logs par ye do dafa likha mila (7 October, 6:52). Banda ko "koi
     * ghalti ho gayi" nazar aata, aur wajah kahin likhi hui na hoti — jabke
     * wajah bilkul maqool hai: login pehle se ban chuka hai.
     *
     * Is liye pehra wahin rehta hai jahan hai, aur us ka inkaar wohi lafz ban
     * kar bahar jata hai jo aaram se pesh aane wali soorat mein jate hain.
     */
    let login;
    try {
      login = await this.prisma.customerLogin.create({
        data: {
          customerId,
          email: e,
          passwordHash: bcrypt.hashSync(DEFAULT_PORTAL_PASSWORD, 10),
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const khana = (err.meta?.target as string[] | undefined) ?? [];
        throw new BadRequestException(
          khana.includes('email')
            ? 'This email is already used by another login.'
            : 'This customer already has a login. Change the email or reset the password instead.',
        );
      }
      throw err;
    }

    await this.events.log(actor, {
      verb: 'created a khata login',
      icon: 'shield',
      tone: 'green',
      custName: c.name,
      customerId,
      action: AuditAction.CREATE,
      entity: `Customer login · ${c.code}`,
      field: 'Email',
      newValue: e,
      srcType: 'customerLogin',
      srcId: login.id,
      notify: {
        title: 'Khata login created',
        body: `${c.name} can now sign in with ${e}`,
        icon: 'shield',
        tone: 'green',
        navScreen: 'customer',
        navCustomerId: customerId,
      },
    });

    // Password sirf ab wapas jata hai — kahin mehfooz nahi hota, sirf hash.
    return { ...this.shape(login), password: DEFAULT_PORTAL_PASSWORD };
  }

  async update(
    actor: Actor,
    customerId: string,
    dto: { email?: string; active?: boolean },
  ) {
    const c = await this.customerOrThrow(customerId);
    const login = await this.prisma.customerLogin.findUnique({
      where: { customerId },
    });
    if (!login) {
      throw new NotFoundException('This customer does not have a login yet.');
    }

    const data: {
      email?: string;
      active?: boolean;
      tokenVersion?: { increment: number };
    } = {};
    if (
      dto.email !== undefined &&
      dto.email.toLowerCase().trim() !== login.email
    ) {
      data.email = await this.assertEmailFree(dto.email, customerId);
      // Email badalna login badalna hai — purane token bekaar.
      data.tokenVersion = { increment: 1 };
    }
    if (dto.active !== undefined && dto.active !== login.active) {
      data.active = dto.active;
      if (!dto.active) data.tokenVersion = { increment: 1 };
    }
    if (Object.keys(data).length === 0) return this.shape(login);

    const next = await this.prisma.customerLogin.update({
      where: { customerId },
      data,
    });

    await this.events.log(actor, {
      verb:
        data.active === false
          ? 'turned off a khata login'
          : 'updated a khata login',
      icon: 'shield',
      tone: data.active === false ? 'amber' : 'green',
      custName: c.name,
      customerId,
      action: AuditAction.UPDATE,
      entity: `Customer login · ${c.code}`,
      field: data.email ? 'Email' : 'Access',
      oldValue: data.email ? login.email : login.active ? 'On' : 'Off',
      newValue: data.email ?? (next.active ? 'On' : 'Off'),
      srcType: 'customerLogin',
      srcId: next.id,
    });
    return this.shape(next);
  }

  /** Password wapas dukaan wale default par — grower bhool jaye to yehi raasta. */
  async resetPassword(actor: Actor, customerId: string) {
    const c = await this.customerOrThrow(customerId);
    const login = await this.prisma.customerLogin.findUnique({
      where: { customerId },
    });
    if (!login) {
      throw new NotFoundException('This customer does not have a login yet.');
    }

    const next = await this.prisma.customerLogin.update({
      where: { customerId },
      data: {
        passwordHash: bcrypt.hashSync(DEFAULT_PORTAL_PASSWORD, 10),
        // Har khuli hui session band — purana password jis ke paas tha, ab
        // us ke kaam ka nahi.
        tokenVersion: { increment: 1 },
      },
    });

    await this.events.log(actor, {
      verb: 'reset a khata password',
      icon: 'shield',
      tone: 'amber',
      custName: c.name,
      customerId,
      action: AuditAction.UPDATE,
      entity: `Customer login · ${c.code}`,
      field: 'Password',
      newValue: 'Reset to the shop default',
      srcType: 'customerLogin',
      srcId: next.id,
    });
    return { ...this.shape(next), password: DEFAULT_PORTAL_PASSWORD };
  }

  async remove(actor: Actor, customerId: string) {
    const c = await this.customerOrThrow(customerId);
    const login = await this.prisma.customerLogin.findUnique({
      where: { customerId },
    });
    if (!login) {
      throw new NotFoundException('This customer does not have a login yet.');
    }

    await this.prisma.customerLogin.delete({ where: { customerId } });
    // Us ke phone par itla bhejne ka pata bhi sath jaye.
    await this.prisma.deviceToken.deleteMany({ where: { customerId } });

    await this.events.log(actor, {
      verb: 'removed a khata login',
      icon: 'shield',
      tone: 'red',
      custName: c.name,
      customerId,
      action: AuditAction.DELETE,
      entity: `Customer login · ${c.code}`,
      field: 'Email',
      oldValue: login.email,
      newValue: '—',
      srcType: 'customerLogin',
      srcId: login.id,
    });
    return { exists: false as const };
  }
}
