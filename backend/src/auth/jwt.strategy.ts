import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { PrismaService } from '../common/prisma/prisma.service';

function parseDevice(ua = ''): string {
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iOS/.test(ua)
        ? 'iOS'
        : /Macintosh|Mac OS/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown';
  const br = /Edg/.test(ua)
    ? 'Edge'
    : /Chrome/.test(ua)
      ? 'Chrome'
      : /Firefox/.test(ua)
        ? 'Firefox'
        : /Safari/.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${br} · ${os}`;
}

/**
 * Entry kahan se hui — "App" ya "Chrome Web" / "Safari Web" waghera.
 *
 * Mobile app ek Flutter WebView hai, is liye uska User-Agent bilkul Android
 * Chrome jaisa lagta hai. Do tarah pehchante hain:
 *  1. App khud `X-Client-Source: app` header bhejti hai (sab se pukhta) —
 *     WebView page load par localStorage flag set karti hai, frontend usay
 *     har API call par bhej deta hai.
 *  2. Fallback: Android WebView ke UA mein `; wv)` token hota hai.
 */
export function parseSource(ua = '', clientHeader = ''): string {
  const client = clientHeader.trim().toLowerCase();
  if (client === 'app') return 'App';
  // Shop ka POS (Electron) — uske requests main process se aate hain, jinka
  // User-Agent browser jaisa nahi hota, is liye header hi pehchan hai.
  if (client === 'desktop') return 'Desktop';
  if (/;\s*wv\)/.test(ua) || /\bwv\b/.test(ua)) return 'App';
  const br = /Edg/.test(ua)
    ? 'Edge'
    : /OPR|Opera/.test(ua)
      ? 'Opera'
      : /Chrome/.test(ua)
        ? 'Chrome'
        : /Firefox/.test(ua)
          ? 'Firefox'
          : /Safari/.test(ua)
            ? 'Safari'
            : '';
  return br ? `${br} Web` : 'Web';
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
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
  ) {
    /*
     * Customer ka koi bhi token yahan bilkul na chale.
     *
     * Sab token ek hi JWT_SECRET se bante hain, is liye customer ka token is
     * strategy mein sahi tasdeeq ho jata. Bachao sirf itna hai ke us ka
     * `sub` kisi aur table ki id hai, User ki nahi — aur wo id kabhi kisi
     * User se mil hi nahi sakti (sab cuid hain). Magar ye ittefaq par
     * bharosa hai, taala nahi.
     *
     * Is liye qaida ULTA likha hai: staff ke token par koi 'typ' hota hi
     * nahi, aur jis par kuch bhi likha ho wo yahan rad. Fehrist banane se
     * (jaise "customer ko rok do") har nayi kism par ye jagah badalni parti,
     * aur ek dafa bhoolne par wo kism poore staff backend par chal jati.
     */
    if (payload.typ) throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user) throw new UnauthorizedException();
    // Agar CEO ne is user ko inactive kar diya ho to pehle se logged-in session bhi
    // block ho jaye — har request par status re-check hota hai.
    if (user.status === 'INACTIVE') {
      throw new UnauthorizedException('Your account has been deactivated. Please contact the CEO.');
    }
    // Token ke andar wali ginti user ki mojooda ginti se milni chahiye. "Sign
    // out everywhere" ginti barha deta hai, jis se us waqt tak ke saare token
    // — chura hue bhi — usi lamhe bekaar ho jate hain.
    if ((payload.v ?? 0) !== user.tokenVersion) {
      throw new UnauthorizedException('This session has been signed out. Please sign in again.');
    }
    const fwd = (req.headers['x-forwarded-for'] as string) || '';
    const ip = (fwd.split(',')[0] || req.ip || '').replace('::ffff:', '') || '—';
    const ua = (req.headers['user-agent'] as string) || '';
    const device = parseDevice(ua);
    const source = parseSource(ua, (req.headers['x-client-source'] as string) || '');
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      initials: user.initials,
      avatarGradient: user.avatarGradient,
      status: user.status,
      ip,
      device,
      source,
    };
  }
}
