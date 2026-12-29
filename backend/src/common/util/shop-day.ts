/**
 * Dukaan ka din.
 *
 * Server VPS par UTC ke hisaab se chalta hai, aur dukaan Pakistan mein hai.
 * Pehle "aaj" server ke apne waqt se ginti thi — nateeja ye ke raat 12 baje
 * se subah 5 baje tak Pakistan mein naya din shuru ho chuka hota tha magar
 * server ke liye purana din chal raha hota. Us paanch ghante mein "aaj ki
 * bikri", "aaj ka nafa", "aaj ke kharche" — sab khali aate the, aur us waqt
 * ki bikri agle din ke khaate mein gir jati thi.
 *
 * Is liye din yahan se ginta hai, server ke timezone se nahi.
 *
 * Pakistan par saal bhar UTC+5 rehta hai — na daylight saving, na koi
 * tabdeeli — is liye ek pakka number kaafi hai aur kisi timezone library ki
 * zaroorat nahi.
 */
export const SHOP_OFFSET_MIN = 5 * 60;

const MS_DAY = 86_400_000;

/** Dukaan ke waqt ke mutabiq abhi ki tareekh — "YYYY-MM-DD". */
export function shopToday(now: Date = new Date()): string {
  return new Date(now.getTime() + SHOP_OFFSET_MIN * 60_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * Us din ki subah 12 baje ka theek lamha.
 *
 * `Date` ko seedha `new Date("2026-08-07")` se banana ghalat hai — JS usay
 * UTC ki aadhi raat parhta hai, jo Pakistan mein us din ki subah 5 baje
 * banti hai. Is liye hindse alag kar ke khud jorte hain.
 */
export function shopDayStart(ymd: string): Date {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - SHOP_OFFSET_MIN * 60_000);
}

/** Us din ki raat ka aakhir — yani agle din ki subah 12 baje. */
export function shopDayEnd(ymd: string): Date {
  return new Date(shopDayStart(ymd).getTime() + MS_DAY);
}

/** Aaj ki subah 12 baje (dukaan ke waqt se). */
export function shopTodayStart(now: Date = new Date()): Date {
  return shopDayStart(shopToday(now));
}

/** Is mahine ki pehli tareekh ki subah 12 baje (dukaan ke waqt se). */
export function shopMonthStart(now: Date = new Date()): Date {
  return shopDayStart(shopToday(now).slice(0, 7) + '-01');
}

/**
 * Din ka naam — "2026-10-07" se "7 Oct".
 *
 * YE `shopDayStart()` SE NAHI BANTA, aur yehi is khane ki poori wajah hai.
 *
 * `shopDayStart("2026-10-07")` wo LAMHA deta hai jab dukaan ka din shuru hota
 * hai — aur Pakistan UTC se paanch ghante aage hai, is liye wo lamha UTC ke
 * hisaab se 6 October ki shaam 7 baje para hai. Us lamhe ko tareekh ki tarah
 * likh dene se naam EK DIN PEECHE chala jata hai:
 *
 *     din          2026-10-07
 *     shuru hone ka lamha   2026-10-06T19:00:00Z
 *     likha hua naam        "6 Oct"      <- ghalat
 *
 * Profit ke rozana khane par theek yehi hua tha. Hindse sahi din par the (chhanni
 * `day` par chalti hai), magar HAR lakeer ka naam ek din peeche likha tha. Aaj ki
 * bikri kal ke naam ke neeche nazar aati, aur aaj wali lakeer khali — yani screen
 * dekh kar lagta tha ke kuch update hi nahi ho raha.
 *
 * Is liye naam seedha tareekh ke hindson se banta hai, bina kisi offset ke. Yahan
 * `Date.UTC` sirf mahine aur din ka naam nikalne ke liye hai, waqt ke liye nahi.
 */
function ymdParts(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** "2026-10-07" se "7 Oct" — rozana khanon ke liye. */
export function shopDayLabel(ymd: string): string {
  const d = ymdParts(ymd);
  return `${d.getUTCDate()} ${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}`;
}

/** "2026-10-07" se "Wed 7" — sutoon ke neeche isi qadar jagah hai. */
export function shopDayShort(ymd: string): string {
  const d = ymdParts(ymd);
  return `${d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })} ${d.getUTCDate()}`;
}

/** Sahi shakl ki tareekh hai ya nahi — "2026-08-07". */
export function isYmd(s?: string): s is string {
  return !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(+shopDayStart(s));
}

/**
 * Waqt aur tareekh, dukaan ke waqt se — "14 Aug 2026, 7:59 PM".
 *
 * Ye sirf wahan chahiye jahan server KHUD likhaayi banata hai aur wo seedha
 * kisi banday tak jati hai — yani WhatsApp ka message. Website aur app par
 * tareekh browser banata hai, jo pehle hi Pakistan ke waqt par hota hai.
 *
 * `timeZone: 'UTC'` lazmi hai. Waqt pehle paanch ghante aage kar liya jata
 * hai; agar yahan UTC na likha jaye to `toLocaleString` server ka apna
 * timezone DOBARA laga deta hai. VPS par server UTC par chalta hai, is liye
 * ghalti pakri nahi jati — magar kisi din server kahin aur chala jaye to waqt
 * chup chaap dus ghante aage nikal jata.
 */
export function shopTimeText(d: Date): string {
  return new Date(d.getTime() + SHOP_OFFSET_MIN * 60_000)
    .toLocaleString('en-GB', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: 'numeric', minute: '2-digit', hour12: true,
      timeZone: 'UTC',
    })
    // `en-GB` chhote huroof mein "am/pm" deta hai. Baray huroof aam hain aur
    // tareekh ke sath behtar baithte hain.
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}
