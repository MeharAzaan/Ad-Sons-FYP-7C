import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { LoginThrottleService } from '../auth/login-throttle.service';
import { ShopCustomersService } from '../shop-customers/shop-customers.service';
import { SHOP_CUSTOMER_TOKEN } from './shop-customer-jwt.strategy';

/**
 * Dukaan ke apne customer ka hissa.
 *
 * Yahan koi raasta khate mein kuch LIKHTA nahi. Customer sirf dekh sakta hai;
 * badalne wali sirf ek cheez hai — us ka apna password.
 */
@Injectable()
export class ShopPortalService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private throttle: LoginThrottleService,
    private customers: ShopCustomersService,
  ) {}

  private async issueToken(login: {
    id: string;
    tokenVersion: number;
    email: string;
    passwordSet: boolean;
    customer: { id: string; name: string; code: string };
  }) {
    const token = await this.jwt.signAsync({
      sub: login.id,
      // Yehi thappa baqi dono strategies ko batata hai ke ye token un ka nahi.
      typ: SHOP_CUSTOMER_TOKEN,
      v: login.tokenVersion,
    });
    return {
      token,
      customer: {
        id: login.customer.id,
        name: login.customer.name,
        code: login.customer.code,
        email: login.email,
      },
      /*
       * Abhi tak dukaan wala password hi chal raha hai.
       *
       * Screen ise dekh kar yaad dilati hai. Bina is ke wo yaad dihani kabhi
       * nahi hoti, aur sab ke khate ek hi lafz par khule rehte hain.
       */
      passwordSet: login.passwordSet,
    };
  }

  async login(email: string, password: string, ip = '') {
    const e = email.toLowerCase().trim();
    // Ek hi email par baar baar ghalat password — rok yahin lag jati hai,
    // password check tak baat nahi pohnchti. Wohi nizam jo staff ka hai.
    this.throttle.guard(e, ip);

    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { email: e },
      include: {
        customer: { select: { id: true, name: true, code: true, active: true } },
      },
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
    if (!login.customer.active) {
      throw new UnauthorizedException(
        'This account is no longer active. Please contact the shop.',
      );
    }

    await this.prisma.shopCustomerLogin.update({
      where: { id: login.id },
      data: { lastLoginAt: new Date() },
    });
    return this.issueToken(login);
  }

  /**
   * Customer ki apni itla — sirf us ke apne khate ki.
   *
   * `customerId` token se aata hai, request se nahi. Kisi aur ki itla
   * maangne ka koi rasta hai hi nahi.
   */
  async notifications(customerId: string) {
    const [items, unread] = await Promise.all([
      this.prisma.shopCustomerNotification.findMany({
        where: { customerId },
        orderBy: { createdAt: 'desc' },
        /*
         * Pachaas kaafi hain.
         *
         * Us se purani baat khate par khud mojood hoti hai, aur ye fehrist
         * itni lambi karne ka koi faida nahi ke phone par kholte hi ruk
         * jaye.
         */
        take: 50,
      }),
      this.prisma.shopCustomerNotification.count({
        where: { customerId, unread: true },
      }),
    ]);
    return { items, unread };
  }

  /**
   * Parhi hui likhna.
   *
   * `customerId` shart mein isi liye hai ke koi doosre ki itla par nishan
   * na laga sake — id maloom ho jane par bhi.
   */
  async markRead(customerId: string, id?: string) {
    await this.prisma.shopCustomerNotification.updateMany({
      where: { customerId, ...(id ? { id } : {}), unread: true },
      data: { unread: false },
    });
    return this.notifications(customerId);
  }

  /**
   * Customer ka poora khata — bilkul wohi jo counter par dikhta hai.
   *
   * `ShopCustomersService.findOne` hi chalayi jati hai, apni koi alag ginti
   * nahi. Wajah: do jagah alag hisaab ho to ek din dono ka jawab alag ho jata
   * hai — aur us din customer aur dukaan ke saamne do alag hindse hote hain.
   * Us jhagre ki koi qeemat nahi.
   */
  async khata(customerId: string) {
    const d = (await this.customers.findOne(customerId)) as {
      customer: Record<string, unknown>;
      ledger: Record<string, unknown>[];
      summary: unknown;
    };

    /*
     * Jo customer ka apna nahi, wo yahan se nikal diya jata hai.
     *
     * Kaun si entry kis ne ki, kis machine se, aur dukaan ka apna note —
     * counter par ye sab kaam ki tafseel hai, magar customer ke liye ye us ki
     * apni cheez nahi.
     *
     * Kam bhejna hamesha behtar hai: jo bheja hi na jaye wo ghalti se dikh bhi
     * nahi sakta — na kisi screen par, na kisi log mein, na browser ke apne
     * record mein.
     */
    const {
      byUserId: _b,
      byName: _n,
      source: _s,
      note: _note,
      ...customer
    } = d.customer;

    return {
      customer,
      ledger: d.ledger.map(({ byName: _bn, source: _sr, ...row }) => row),
      summary: d.summary,
    };
  }

  /**
   * Password badalna — wohi ek cheez jo customer khud badal sakta hai.
   *
   * Purana password poochha jata hai. Bina us ke koi khula hua phone uthakar
   * password badal sakta hai, aur us ke baad asli malik apne hi khate se
   * bahar ho jata hai.
   */
  async changePassword(loginId: string, current: string, next: string) {
    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { id: loginId },
    });
    if (!login) throw new UnauthorizedException();

    if (!bcrypt.compareSync(current, login.passwordHash)) {
      throw new BadRequestException('The current password is not right.');
    }
    if (current === next) {
      throw new BadRequestException('The new password is the same as the old one.');
    }

    await this.prisma.shopCustomerLogin.update({
      where: { id: loginId },
      data: {
        passwordHash: bcrypt.hashSync(next, 10),
        passwordSet: true,
        /*
         * Ginti barhte hi purane token bekaar.
         *
         * Password isi liye badla jata hai ke kisi aur ke paas pohnch gaya ho.
         * Us soorat mein us ka khula hua session bhi usi lamhe band hona
         * chahiye, warna password badalne ka faida hi kuch nahi.
         */
        tokenVersion: { increment: 1 },
      },
    });
    return { ok: true };
  }
}
