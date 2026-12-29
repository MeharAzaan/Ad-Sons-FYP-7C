import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Role, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../common/prisma/prisma.service';
import { MailService } from '../common/mail/mail.service';
import { OtpService } from '../common/otp/otp.service';
import { LoginThrottleService } from './login-throttle.service';
import { initialsFor } from '../common/util/format';

/**
 * Software ke login ka apna maqsad — is code se koi doosra kaam nahi ho sakta
 * (na password reset, na season close). OtpService har code ko maqsad se
 * bandh deti hai.
 */
const DESKTOP_LOGIN = 'desktop-login';

interface OtpRecord {
  otp: string;
  expiresAt: number;
  attempts: number;
}

@Injectable()
export class AuthService {
  // email -> OTP record (in-memory, 5-minute expiry)
  private readonly otpStore = new Map<string, OtpRecord>();

  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private mail: MailService,
    private otp: OtpService,
    private throttle: LoginThrottleService,
  ) {}

  async requestPasswordReset(email: string) {
    const e = email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({ where: { email: e } });
    if (!user) {
      throw new BadRequestException('No account was found for this email address.');
    }
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    this.otpStore.set(e, {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });
    const sent = await this.mail.sendOtp(e, otp, user.name);
    return { ok: true, sent, expiresInMinutes: 5 };
  }

  private checkOtp(email: string, otp: string): OtpRecord {
    const e = email.toLowerCase().trim();
    const rec = this.otpStore.get(e);
    if (!rec || rec.expiresAt < Date.now()) {
      this.otpStore.delete(e);
      throw new BadRequestException('This code has expired. Please request a new one.');
    }
    if (rec.otp !== otp) {
      rec.attempts += 1;
      if (rec.attempts >= 5) {
        this.otpStore.delete(e);
        throw new BadRequestException('Too many incorrect attempts. Please request a new code.');
      }
      throw new BadRequestException('Incorrect verification code.');
    }
    return rec;
  }

  verifyOtp(email: string, otp: string) {
    this.checkOtp(email, otp);
    return { ok: true };
  }

  async resetPassword(email: string, otp: string, newPassword: string) {
    const e = email.toLowerCase().trim();
    this.checkOtp(e, otp);
    await this.prisma.user.update({
      where: { email: e },
      data: {
        passwordHash: bcrypt.hashSync(newPassword, 10),
        tokenVersion: { increment: 1 },
      },
    });
    this.otpStore.delete(e);
    return { ok: true };
  }

  /** Email + password jaanch — dono login raaste yahin se guzarte hain. */
  private async checkCredentials(email: string, password: string, ip = '') {
    // Rok lagi ho to yahin ruk jao — password check tak baat na pohnche
    this.throttle.guard(email, ip);
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
      this.throttle.fail(email, ip);
      throw new UnauthorizedException('Invalid email or password');
    }
    this.throttle.pass(email);
    // CEO ne is admin ko inactive kar diya ho to login block — 403 (not 401) so the
    // message surfaces on the login form instead of triggering a redirect.
    if (user.status === 'INACTIVE') {
      throw new ForbiddenException('Your account has been deactivated. Please contact the CEO.');
    }
    return user;
  }

  private async issueToken(user: { id: string; role: Role; tokenVersion?: number }) {
    // Ginti token ke andar — 'sign out everywhere' par ye badal jati hai aur
    // purane token us lamhe bekaar ho jate hain
    const token = await this.jwt.signAsync({
      sub: user.id,
      role: user.role,
      v: user.tokenVersion ?? 0,
    });
    return { token, user: this.publicUser(user as never) };
  }

  /**
   * Login.
   *
   * Website par pehle jaisa — password sahi hua to token mil gaya.
   *
   * Dukaan ke software par ek qadam aur: password ke baad email par code jata
   * hai, aur token us code ki tasdeeq ke baad milta hai. Wajah ye ke software
   * counter par khula rehta hai jahan se koi bhi guzar sakta hai; wahan sirf
   * password kaafi nahi.
   */
  async login(
    email: string,
    password: string,
    fromDesktop = false,
    ip = '',
    device?: { id?: string; name?: string },
  ) {
    const user = await this.checkCredentials(email, password, ip);

    /*
     * Code kis soorat mein maanga jaye.
     *
     * POS par HAR DAFA — wo counter par khula rehta hai jahan se koi bhi
     * guzar sakta hai, aur wahan device yaad rakhna rok kamzor kar deta.
     *
     * Phone par sirf NAYE device par. Ek dafa guzar jane ke baad wo device
     * yaad rakha jata hai aur fingerprint se kaam chalta rehta hai — warna
     * har dafa code maangna itna bhaari ho jata ke banda fingerprint band
     * hi kar deta, aur asal hifazat wohi thi.
     *
     * Website par nishan hota hi nahi (browser ka koi mustaqil id nahi), is
     * liye wahan purana tareeqa jyon ka tyon.
     */
    const deviceId = device?.id?.trim() || '';
    const known = deviceId
      ? await this.prisma.trustedDevice.findUnique({
          where: { userId_deviceId: { userId: user.id, deviceId } },
          select: { id: true },
        })
      : null;
    const needsOtp = fromDesktop || (!!deviceId && !known);

    if (!needsOtp) {
      // Jana pehchana device — aakhri dafa kab dikha, wo likh do
      if (known) {
        await this.prisma.trustedDevice.update({
          where: { id: known.id },
          data: { lastSeenAt: new Date() },
        });
      }
      return this.issueToken(user);
    }

    const otp = this.otp.issue(user.email, DESKTOP_LOGIN);
    const sent = await this.mail.sendActionOtp(
      user.email,
      otp,
      fromDesktop ? 'Sign in to the shop software' : 'Sign in on a new device',
      user.name,
    );
    return {
      otpRequired: true,
      email: user.email,
      /** Naya device hai — code ke baad ye yaad rakh liya jayega */
      newDevice: !fromDesktop,
      // Mail ka intezaam na ho to code server ke log mein hota hai — us soorat
      // mein banda phansa na rahe, saaf bata do
      emailSent: sent,
    };
  }

  /**
   * Software ka doosra qadam — code ki tasdeeq ke baad token.
   *
   * Password yahan dobara jaancha jata hai. Sirf code par bharosa karte to
   * jis ke paas email ka pata ho wo chhe hindson par haath maar sakta tha;
   * password ke saath ye waqai doosri chaabi ban jati hai.
   */
  async loginVerify(
    email: string,
    password: string,
    otp: string,
    ip = '',
    device?: { id?: string; name?: string },
  ) {
    const user = await this.checkCredentials(email, password, ip);
    this.otp.verify(user.email, DESKTOP_LOGIN, otp);

    /*
     * Code guzar gaya — ab ye device yaad rakh lo.
     *
     * Sirf tab jab app ne apna nishan bheja ho. POS nishan bhejta hi nahi,
     * aur yehi wajah hai ke wahan har dafa code aata hai.
     */
    const deviceId = device?.id?.trim() || '';
    if (deviceId) {
      const label = (device?.name ?? '').trim().slice(0, 80);
      await this.prisma.trustedDevice.upsert({
        where: { userId_deviceId: { userId: user.id, deviceId } },
        create: { userId: user.id, deviceId, label },
        update: { lastSeenAt: new Date(), ...(label ? { label } : {}) },
      });
    }
    return this.issueToken(user);
  }

  /** Jo device is waqt yaad rakhe hue hain — apne account par nazar rakhne ke liye */
  async devices(userId: string) {
    const rows = await this.prisma.trustedDevice.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
      select: { id: true, label: true, lastSeenAt: true, createdAt: true },
    });
    return { devices: rows };
  }

  /**
   * Ek device ka bharosa wapas le lena.
   *
   * Phone gum ho jaye to yehi pehla qadam hai: us par agli dafa login karne
   * wale ko email ka code chahiye hoga. Token alag cheez hai — us ke liye
   * "sign out everywhere" hai, aur wo bhi ab har device ka bharosa utaar
   * deta hai.
   */
  async forgetDevice(userId: string, id: string) {
    await this.prisma.trustedDevice.deleteMany({ where: { id, userId } });
    return this.devices(userId);
  }

  /**
   * Har jagah se sign out — ginti barha do.
   *
   * Isi ek qadam se har purana token bekaar ho jata hai: website ka, app ka,
   * software ka, aur wo bhi jo kisi ne chura liya ho.
   */
  async signOutEverywhere(userId: string) {
    const u = await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
    /*
     * Har device ka bharosa bhi saath jata hai.
     *
     * Ye qadam us waqt uthaya jata hai jab shak ho ke kisi aur ke paas
     * pohnch hai. Sirf token bekaar karna aadha kaam hota: us bande ke paas
     * email aur password ho to wo usi device se dobara andar aa jata, aur
     * device yaad hone ki wajah se code bhi na maanga jata.
     */
    await this.prisma.trustedDevice.deleteMany({ where: { userId } });
    return { ok: true, signedOut: true, user: this.publicUser(u) };
  }

  async updateProfile(
    userId: string,
    dto: { name?: string; phone?: string },
  ) {
    const u = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined
          ? { name: dto.name, initials: initialsFor(dto.name) }
          : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      },
    });
    return this.publicUser(u);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u || !bcrypt.compareSync(currentPassword, u.passwordHash)) {
      throw new BadRequestException('Your current password is incorrect.');
    }
    // Password badla to purane token bhi maren — warna jis ke paas purana
    // token hai wo password badalne ke baad bhi andar hi rehta hai
    const fresh = await this.prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: bcrypt.hashSync(newPassword, 10),
        tokenVersion: { increment: 1 },
      },
    });
    // Purane token mein se apna wala bhi mar gaya — is liye naya saath hi de
    // do, warna banda apna password badal kar khud bahar ho jata hai
    const { token } = await this.issueToken(fresh);
    return { ok: true, token };
  }

  async team() {
    const users = await this.prisma.user.findMany({
      orderBy: [{ role: 'asc' }, { name: 'asc' }],
    });
    return users.map((u) => ({
      id: u.id,
      name: u.name,
      initials: u.initials,
      av: u.avatarGradient,
      role: u.role,
      status: u.status,
    }));
  }

  publicUser(u: User) {
    return {
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      initials: u.initials,
      avatarGradient: u.avatarGradient,
      status: u.status,
      phone: u.phone,
    };
  }
}
