import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { OtpService } from '../common/otp/otp.service';
import { PushService } from '../common/push/push.service';
import { LoginThrottleService } from '../auth/login-throttle.service';
import { CustomersService } from '../customers/customers.service';
import { CUSTOMER_TOKEN } from './customer-jwt.strategy';

/** Grower ke password reset ka maqsad — is code se aur kuch nahi ho sakta. */
const PORTAL_RESET = 'portal-password-reset';

@Injectable()
export class PortalService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private mail: MailService,
    private otp: OtpService,
    private push: PushService,
    private throttle: LoginThrottleService,
    private customers: CustomersService,
  ) {}

  private async issueToken(login: {
    id: string;
    tokenVersion: number;
    email: string;
    customer: { id: string; name: string; code: string };
  }) {
    const token = await this.jwt.signAsync({
      sub: login.id,
      // Yehi thappa staff ki strategy ko batata hai ke ye token us ka nahi.
      typ: CUSTOMER_TOKEN,
      v: login.tokenVersion,
    });
    return {
      token,
      grower: {
        id: login.customer.id,
        name: login.customer.name,
        code: login.customer.code,
        email: login.email,
      },
    };
  }

  async login(email: string, password: string, ip = '') {
    const e = email.toLowerCase().trim();
    // Ek hi email par baar baar ghalat password — rok yahin lag jati hai,
    // password check tak baat nahi pohnchti. Wohi nizam jo staff ka hai.
    this.throttle.guard(e, ip);

    const login = await this.prisma.customerLogin.findUnique({
      where: { email: e },
      include: { customer: { select: { id: true, name: true, code: true, status: true } } },
    });
    if (!login || !bcrypt.compareSync(password, login.passwordHash)) {
      this.throttle.fail(e, ip);
      // Jaan boojh kar ek hi jumla dono soorton mein: is se pata nahi chalta
      // ke ye email darj hai ya nahi.
      throw new UnauthorizedException('Invalid email or password');
    }
    this.throttle.pass(e);

    if (!login.active) {
      throw new UnauthorizedException(
        'This login has been turned off. Please contact the shop.',
      );
    }
    if (login.customer.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'This account is no longer active. Please contact the shop.',
      );
    }

    await this.prisma.customerLogin.update({
      where: { id: login.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issueToken(login);
  }

  /**
   * Grower ka poora khata — bilkul wohi jo staff ko dikhta hai.
   *
   * `CustomersService.findOne` hi chalayi jati hai, apni koi alag ginti nahi.
   * Wajah: do jagah alag hisaab ho to ek din dono ka jawab alag ho jata hai,
   * aur grower ko dikhne wala balance dukaan wale balance se na milne se bara
   * jhagra koi nahi. Sirf padhne ka kaam hai — portal par likhne ka koi
   * raasta hai hi nahi.
   */
  khata(customerId: string) {
    return this.customers.findOne(customerId);
  }

  async notifications(customerId: string, take = 60) {
    const [rows, unread] = await Promise.all([
      this.prisma.customerNotification.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        take,
      }),
      this.prisma.customerNotification.count({
        where: { customerId, unread: true },
      }),
    ]);
    return {
      unread,
      items: rows.map((n) => ({
        ...n,
        detail: n.detail ? (JSON.parse(n.detail) as { l: string; v: string }[]) : [],
      })),
    };
  }

  async markRead(customerId: string, id?: string) {
    await this.prisma.customerNotification.updateMany({
      // `customerId` hamesha shart mein rehta hai — id token se nahi aati,
      // is liye kisi doosre ki notification par haath nahi par sakta.
      where: { customerId, ...(id ? { id } : { unread: true }) },
      data: { unread: false },
    });
    return { ok: true };
  }

  async changePassword(loginId: string, current: string, password: string) {
    const login = await this.prisma.customerLogin.findUnique({
      where: { id: loginId },
    });
    if (!login) throw new UnauthorizedException();
    if (!bcrypt.compareSync(current, login.passwordHash)) {
      throw new BadRequestException('The current password is not correct.');
    }
    await this.prisma.customerLogin.update({
      where: { id: loginId },
      data: {
        passwordHash: bcrypt.hashSync(password, 10),
        // Purane token usi lamhe bekaar — baqi har device se logout.
        tokenVersion: { increment: 1 },
      },
    });
    return { ok: true };
  }

  /** Bhoola hua password — code grower ke apne Gmail par jata hai. */
  async forgotPassword(email: string) {
    const e = email.toLowerCase().trim();
    const login = await this.prisma.customerLogin.findUnique({
      where: { email: e },
      include: { customer: { select: { name: true } } },
    });
    // Na milne par bhi wohi jawab. Warna ye safha bata deta ke kaun sa email
    // dukaan ke record mein hai aur kaun sa nahi.
    if (!login || !login.active) {
      return { ok: true, sent: false, expiresInMinutes: 5 };
    }
    const otp = this.otp.issue(e, PORTAL_RESET);
    const sent = await this.mail.sendOtp(e, otp, login.customer.name);
    return { ok: true, sent, expiresInMinutes: 5 };
  }

  async resetPassword(email: string, otp: string, password: string) {
    const e = email.toLowerCase().trim();
    this.otp.verify(e, PORTAL_RESET, otp);
    const login = await this.prisma.customerLogin.findUnique({
      where: { email: e },
    });
    if (!login) throw new BadRequestException('No account was found for this email address.');
    await this.prisma.customerLogin.update({
      where: { id: login.id },
      data: {
        passwordHash: bcrypt.hashSync(password, 10),
        tokenVersion: { increment: 1 },
      },
    });
    return { ok: true };
  }

  registerDevice(customerId: string, token: string, platform = 'android') {
    return this.push.registerCustomerToken(token, customerId, platform);
  }

  removeDevice(token: string) {
    return this.push.removeToken(token);
  }
}
