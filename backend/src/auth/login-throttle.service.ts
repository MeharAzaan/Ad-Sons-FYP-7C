import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

/**
 * Login par rok — password ka andaza lagane walon ke liye.
 *
 * Pehle koi rok nahi thi: jise kisi ka email pata ho, wo machine se hazaron
 * password aazma sakta tha aur har dafa sirf "ghalat password" milta. Yehi is
 * nizam ka wo hissa tha jahan se bahar ka banda andar aa sakta tha.
 *
 * Do taraf se rokte hain:
 *
 *   1. Ek EMAIL par baar baar ghalat password — us email par rok. Is se ek
 *      account ko nishana banana band ho jata hai.
 *   2. Ek PATE (IP) se bohat si nakaam koshishen — us pate par rok. Is se
 *      "har email par thora thora" wali chaal band hoti hai.
 *
 * Ginti yaad-dasht mein rehti hai. Server dobara chale to sab saaf — aur wo
 * theek hai: nuqsan sirf itna ke us lamhe ki rok khatam ho jati hai, aur ye
 * server dukaan ke apne haath mein hai, koi bahar se restart nahi kar sakta.
 */
@Injectable()
export class LoginThrottleService {
  private readonly byEmail = new Map<string, { fails: number; until: number }>();
  private readonly byIp = new Map<string, { fails: number; until: number }>();

  // Ek email par 5 ghalat koshishen -> 5 minute rok
  private static readonly EMAIL_MAX = 5;
  private static readonly EMAIL_BLOCK_MS = 5 * 60 * 1000;
  // Ek pate se 20 nakaam koshishen -> 15 minute rok
  private static readonly IP_MAX = 20;
  private static readonly IP_BLOCK_MS = 15 * 60 * 1000;
  // Itni der khamoshi ke baad ginti khud saaf
  private static readonly FORGET_MS = 15 * 60 * 1000;

  /**
   * Pata qabil-e-bharosa hai ya nahi.
   *
   * Backend nginx ke peeche chalta hai. Agar nginx `X-Forwarded-For` na bhejay
   * to har request ka pata `127.0.0.1` nazar aata hai — yani sab ki ginti ek
   * hi khaate mein. Us soorat mein 20 nakaam koshishon par POORI dukaan 15
   * minute ke liye bahar ho jati, aur wajah kisi ko samajh na aati.
   *
   * Is liye aise pate par IP wali rok lagti hi nahi. Email wali rok apni jagah
   * chalti rehti hai — asal kaam wahi karti hai.
   */
  private usableIp(ip: string): boolean {
    const v = (ip || '').trim();
    return !!v && v !== '127.0.0.1' && v !== '::1' && v !== 'localhost';
  }

  private check(
    map: Map<string, { fails: number; until: number }>,
    key: string,
  ): number {
    const rec = map.get(key);
    if (!rec) return 0;
    if (rec.until > Date.now()) return Math.ceil((rec.until - Date.now()) / 1000);
    // Rok khatam ho chuki — ginti bhi bhula do
    if (rec.until && rec.until <= Date.now()) map.delete(key);
    return 0;
  }

  /** Login se PEHLE — rok lagi ho to yahin ruk jao. */
  guard(email: string, ip: string) {
    const e = (email || '').trim().toLowerCase();
    const left = Math.max(
      this.check(this.byEmail, e),
      this.usableIp(ip) ? this.check(this.byIp, ip) : 0,
    );
    if (left > 0) {
      const mins = Math.ceil(left / 60);
      // Baqi API ki tarah shakal — warna login form message parh hi nahi pata
      // aur banda ko sirf "kuch ghalat hua" nazar aata hai
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: `Too many sign-in attempts. Please wait ${mins} minute${mins > 1 ? 's' : ''} and try again.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private bump(
    map: Map<string, { fails: number; until: number }>,
    key: string,
    max: number,
    blockMs: number,
  ) {
    if (!key) return;
    const rec = map.get(key) ?? { fails: 0, until: 0 };
    rec.fails += 1;
    if (rec.fails >= max) {
      rec.until = Date.now() + blockMs;
      rec.fails = 0;
    } else {
      // Ginti hamesha ke liye na rahe — thori der khamoshi par bhul jao
      rec.until = 0;
    }
    map.set(key, rec);
    setTimeout(() => {
      const cur = map.get(key);
      if (cur && !cur.until) map.delete(key);
    }, LoginThrottleService.FORGET_MS).unref?.();
  }

  /** Password ghalat nikla. */
  fail(email: string, ip: string) {
    this.bump(
      this.byEmail,
      (email || '').trim().toLowerCase(),
      LoginThrottleService.EMAIL_MAX,
      LoginThrottleService.EMAIL_BLOCK_MS,
    );
    if (this.usableIp(ip)) {
      this.bump(this.byIp, ip, LoginThrottleService.IP_MAX, LoginThrottleService.IP_BLOCK_MS);
    }
  }

  /** Login kamyab — us email ki ginti saaf. */
  pass(email: string) {
    this.byEmail.delete((email || '').trim().toLowerCase());
  }
}
