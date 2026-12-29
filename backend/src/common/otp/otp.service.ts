import { BadRequestException, Injectable } from '@nestjs/common';

/**
 * Purpose-scoped one-time codes for sensitive actions.
 *
 * Each code is bound to an email AND a purpose, so a code issued for one
 * action can never be replayed against another (a password-reset code cannot
 * close a season, for example).
 *
 * Codes live in memory only and expire after 5 minutes. A server restart
 * invalidates every pending code, which is the safe failure mode.
 */
@Injectable()
export class OtpService {
  private readonly store = new Map<
    string,
    { otp: string; expiresAt: number; attempts: number }
  >();

  private static readonly TTL_MS = 5 * 60 * 1000;
  private static readonly MAX_ATTEMPTS = 5;

  private key(email: string, purpose: string) {
    return `${purpose}:${email.trim().toLowerCase()}`;
  }

  /** Generate and store a fresh 6-digit code. */
  issue(email: string, purpose: string): string {
    const otp = String(Math.floor(100000 + Math.random() * 900000));
    this.store.set(this.key(email, purpose), {
      otp,
      expiresAt: Date.now() + OtpService.TTL_MS,
      attempts: 0,
    });
    return otp;
  }

  /**
   * Check a code and consume it on success. Throws a clear message when the
   * code is missing, expired, wrong, or has been guessed at too many times.
   */
  verify(email: string, purpose: string, otp: string): void {
    const k = this.key(email, purpose);
    const rec = this.store.get(k);
    if (!rec) {
      throw new BadRequestException(
        'No verification code was requested. Please request a new code.',
      );
    }
    if (Date.now() > rec.expiresAt) {
      this.store.delete(k);
      throw new BadRequestException(
        'This verification code has expired. Please request a new one.',
      );
    }
    if (rec.otp !== (otp || '').trim()) {
      rec.attempts += 1;
      if (rec.attempts >= OtpService.MAX_ATTEMPTS) {
        this.store.delete(k);
        throw new BadRequestException(
          'Too many incorrect attempts. Please request a new code.',
        );
      }
      throw new BadRequestException('Incorrect verification code.');
    }
    this.store.delete(k);
  }
}
