import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';

/** Token par thappa — isi se pata chalta hai ke ye kis kism ka login hai. */
export const SHOP_CUSTOMER_TOKEN = 'shopCustomer';

export interface ShopPortalUser {
  loginId: string;
  customerId: string;
  email: string;
  name: string;
  code: string;
  /** Apna password bana liya ya abhi tak dukaan wala hi chal raha hai */
  passwordSet: boolean;
}

/**
 * Dukaan ke apne customer ke login ki tasdeeq.
 *
 * Ye `'shop-customer-jwt'` ke naam se register hoti hai — `'jwt'` (staff) aur
 * `'customer-jwt'` (grower) dono se alag. Shop portal ka controller sirf isi
 * ko istemal karta hai, aur baqi poora backend sirf apni apni strategy ko.
 *
 * Yehi is poore feature ki asal hifazat hai: taala har darwaze par lagane ke
 * bajaye, customer ke paas sirf EK darwaze ki chaabi hai. Ek nayi screen
 * banate waqt koi `@Roles` lagana bhool bhi jaye to customer wahan pohnch hi
 * nahi sakta.
 */
@Injectable()
export class ShopCustomerJwtStrategy extends PassportStrategy(
  Strategy,
  'shop-customer-jwt',
) {
  constructor(private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET || 'dev-secret',
      passReqToCallback: true,
    });
  }

  async validate(
    _req: Request,
    payload: { sub: string; v?: number; typ?: string },
  ): Promise<ShopPortalUser> {
    /*
     * Sirf shop customer ka thappa chalega.
     *
     * Staff aur grower ke token bhi isi JWT_SECRET se bante hain, is liye wo
     * yahan sahi tasdeeq ho jate. Thappa dekhe baghair ek grower is raaste se
     * kisi shop customer ka khata khol sakta tha — bas id mel kha jati.
     */
    if (payload.typ !== SHOP_CUSTOMER_TOKEN) throw new UnauthorizedException();

    const login = await this.prisma.shopCustomerLogin.findUnique({
      where: { id: payload.sub },
      include: {
        customer: { select: { id: true, name: true, code: true, active: true } },
      },
    });
    if (!login) throw new UnauthorizedException();
    if (!login.active) {
      throw new UnauthorizedException(
        'This login has been turned off. Please contact the shop.',
      );
    }
    // Khata band kar diya gaya ho to pehle se khula session bhi band ho jaye —
    // har request par dekha jata hai, sirf login ke waqt nahi.
    if (!login.customer.active) {
      throw new UnauthorizedException(
        'This account is no longer active. Please contact the shop.',
      );
    }
    // Password badalte hi ginti barhti hai aur purane token usi lamhe mar jate
    // hain — wohi tareeqa jo staff ke "sign out everywhere" mein hai.
    if ((payload.v ?? 0) !== login.tokenVersion) {
      throw new UnauthorizedException(
        'This session has been signed out. Please sign in again.',
      );
    }

    return {
      loginId: login.id,
      customerId: login.customer.id,
      email: login.email,
      name: login.customer.name,
      code: login.customer.code,
      passwordSet: login.passwordSet,
    };
  }
}
