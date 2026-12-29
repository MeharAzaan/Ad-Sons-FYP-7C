import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';
import { parseSource } from '../auth/jwt.strategy';

/** Grower ke token par ye thappa hota hai. Staff ke token par kabhi nahi. */
export const CUSTOMER_TOKEN = 'customer';

export interface PortalUser {
  /** CustomerLogin ki id */
  loginId: string;
  /** Customer ki id — har query isi se bandhi jati hai */
  customerId: string;
  email: string;
  name: string;
  code: string;
  source?: string;
}

/**
 * Grower ke login ki tasdeeq.
 *
 * Ye `'customer-jwt'` ke naam se register hoti hai, `'jwt'` se alag. Portal ka
 * controller sirf isi ko istemal karta hai aur baqi poora backend sirf `'jwt'`
 * ko — is liye grower ka token kisi staff raaste par pohnch hi nahi sakta,
 * chahe wahan `@Roles` laga ho ya na ho. Yehi is poore feature ki asal hifazat
 * hai: taala har darwaze par lagane ke bajaye, grower ke paas sirf ek hi
 * darwaze ki chaabi hai.
 */
@Injectable()
export class CustomerJwtStrategy extends PassportStrategy(
  Strategy,
  'customer-jwt',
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
    req: Request,
    payload: { sub: string; v?: number; typ?: string },
  ): Promise<PortalUser> {
    // Staff ka token yahan na chale — ulta bachao, jaisa `jwt.strategy.ts`
    // mein grower ke token ke liye hai.
    if (payload.typ !== CUSTOMER_TOKEN) throw new UnauthorizedException();

    const login = await this.prisma.customerLogin.findUnique({
      where: { id: payload.sub },
      include: {
        customer: { select: { id: true, name: true, code: true, status: true } },
      },
    });
    if (!login) throw new UnauthorizedException();
    if (!login.active) {
      throw new UnauthorizedException(
        'This login has been turned off. Please contact the shop.',
      );
    }
    // Grower ka khata band kar diya gaya ho to pehle se khula session bhi
    // band ho jaye — har request par dekha jata hai.
    if (login.customer.status !== 'ACTIVE') {
      throw new UnauthorizedException(
        'This account is no longer active. Please contact the shop.',
      );
    }
    // Password badalte hi ginti barhti hai aur purane token usi lamhe mar
    // jate hain — wohi tareeqa jo staff ke "sign out everywhere" mein hai.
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
      source: parseSource(
        (req.headers['user-agent'] as string) || '',
        (req.headers['x-client-source'] as string) || '',
      ),
    };
  }
}
