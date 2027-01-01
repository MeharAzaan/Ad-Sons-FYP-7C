import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { join } from 'path';
import { randomUUID } from 'crypto';
import { sniffImage } from '../common/util/image-type';

/**
 * Product ki tasveer saaf karwana — Gemini se.
 *
 * Counter par tasveerein phone se khinchi jati hain: tirchi, andheri, mez ka
 * kinara aur peeche dukaan ka saman. Un se product pehchanna mushkil hota
 * hai. Ye service tasveer Gemini ko bhejti hai aur us se ek saaf, chokor,
 * safed background wali tasveer maangti hai.
 *
 * MAGAR EK BAAT JAAN LENA ZAROORI HAI
 * Gemini tasveer ko "saaf" nahi karta — wo dekh kar NAYI banata hai. Bori par
 * likha "DAP 18-46", company ka logo, urdu ki likhaayi — ye wo cheezein hain
 * jo aisa model aksar badal deta hai ya ghalat likh deta hai. Aur counter par
 * banda tasveer dekh kar hi product uthata hai; ghalat tasveer dhundhli
 * tasveer se kahin zyada khatarnaak hai.
 *
 * Is liye do usool is service mein pukhta hain:
 *
 *  1. **Asal tasveer kabhi nahi mit-ti.** Nayi tasveer alag file banti hai;
 *     purani apni jagah rehti hai. Kuch bhi ghalat lage to wapas jana ek
 *     click ka kaam hai.
 *  2. **Ye khud kuch nahi lagati.** Sirf nayi tasveer bana kar deti hai.
 *     Kaun si lagegi, ye faisla screen par banda karta hai — dono saamne
 *     rakh kar.
 *
 * Prompt bhi isi soch se likha hai: model se kaha jata hai ke sirf background
 * aur roshni theek karo, likhaayi aur logo bilkul waise hi rakho.
 */

const UPLOAD_DIR = () => join(process.cwd(), 'uploads', 'products');

/**
 * Model ka naam `.env` se badla ja sakta hai.
 *
 * Ye jaan boojh kar hai: image banane wale model ke naam tezi se badalte
 * hain, aur naam badalne par poora feature band ho jata hai. Us soorat mein
 * ek lakeer `.env` mein badalni hogi, na ke naya build.
 */
const MODEL = () => process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

/**
 * Model ko kya karna hai.
 *
 * Zor is baat par hai ke likhaayi aur nishan HAATH NA LAGAYE. Model ko
 * "behtar banao" kehna sab se khatarnaak hidayat hai — wo apni marzi se bori
 * ka naam badal deta hai.
 */
const PROMPT = [
  'This is a photo of a product sold in a Pakistani agriculture shop',
  '(fertiliser bags, pesticide bottles, seed packets, tools).',
  '',
  'Produce a clean catalogue photo of THIS EXACT product:',
  '- Plain pure white background, nothing else in the frame.',
  '- The product centred, upright, filling most of the frame, square 1:1.',
  '- Even lighting, no harsh shadow, no glare, sharp and in focus.',
  '',
  'CRITICAL — do not change the product itself:',
  '- Keep every word, number, logo and colour on the packaging EXACTLY as it is.',
  '- Do not invent, translate, correct or re-typeset any text.',
  '- Do not change the brand, the shape, or the size of the pack.',
  '- If part of the label is unreadable in the photo, leave it as it is.',
  '  Do not guess what it says.',
  '',
  'Return only the image.',
].join('\n');

@Injectable()
export class ImageEnhanceService {
  private readonly log = new Logger('ImageEnhance');

  /** `.env` mein chaabi hai ya nahi — screen isay dekh kar button dikhati hai. */
  configured() {
    return !!process.env.GEMINI_API_KEY;
  }

  /**
   * Purani tasveer se nayi banao — aur purani ko haath na lagao.
   *
   * `url` wahi hai jo upload ke waqt mila tha ("/uploads/products/xxx.jpg").
   */
  async enhance(url: string): Promise<{ url: string; width?: number }> {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new BadRequestException(
        'AI clean-up is not set up on the server. Add GEMINI_API_KEY to the backend .env.',
      );
    }

    /*
     * Sirf apne hi folder ki file — bahar ka koi raasta na khule.
     *
     * Pehla pehra `pop()` hai: us ke baad naam mein `/` bacha hi nahi rehta,
     * is liye "../../etc/passwd" sirf "passwd" reh jata hai aur uploads ke
     * andar hi dhoonda jata hai. Doosra pehra harf ki jaanch hai, jo `\`
     * (Windows ka separator) aur `%2f` jaise chalak naam rok deti hai.
     *
     * Teesra pehra `.` aur `..` ke liye hai — wo dono jaanch se guzar jate
     * hain magar file nahi, FOLDER hain. Un par `readFileSync` chalta to
     * EISDIR phenkta aur banda ko 500 milta: koi khatra nahi, magar wajah
     * bilkul samajh na aati.
     */
    const name = (url || '').split('/').pop() ?? '';
    if (!/^[A-Za-z0-9._-]+$/.test(name) || name === '.' || name === '..') {
      throw new BadRequestException('That image path does not look right.');
    }
    const path = join(UPLOAD_DIR(), name);
    if (!existsSync(path) || !statSync(path).isFile()) {
      throw new BadRequestException('That image is no longer on the server.');
    }

    const buf = readFileSync(path);
    const { kind } = sniffImage(buf);
    if (!kind) throw new BadRequestException('That file is not an image the app can read.');

    let res: Response;
    try {
      res = await fetch(`${API}/${MODEL()}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inline_data: { mime_type: kind.mime, data: buf.toString('base64') } },
                { text: PROMPT },
              ],
            },
          ],
        }),
        // Tasveer banane mein waqt lagta hai, magar hamesha ke liye nahi —
        // warna counter par banda samajhta hai app phans gayi
        signal: AbortSignal.timeout(90_000),
      });
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      this.log.error(`Gemini tak pohnch nahi: ${why}`);
      throw new BadRequestException(
        why.includes('timed out') || why.includes('abort')
          ? 'The AI took too long. The original picture is untouched — try again.'
          : 'Could not reach the AI service. The original picture is untouched.',
      );
    }

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      this.log.error(`Gemini ne mana kiya (${res.status}): ${body.slice(0, 500)}`);
      throw new BadRequestException(this.refusal(res.status, body));
    }

    const json: any = await res.json().catch(() => null);
    const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
    // Jawab mein likhaayi aur tasveer dono ho sakti hain — hamein tasveer chahiye
    const img = parts.find((p) => p?.inlineData?.data || p?.inline_data?.data);
    const b64: string | undefined = img?.inlineData?.data ?? img?.inline_data?.data;
    if (!b64) {
      const said = parts.find((p) => p?.text)?.text;
      this.log.warn(`Gemini ne tasveer nahi bheji. Kaha: ${String(said ?? '').slice(0, 200)}`);
      throw new BadRequestException(
        'The AI did not return a picture. The original is untouched.',
      );
    }

    const out = Buffer.from(b64, 'base64');
    const sniffed = sniffImage(out);
    if (!sniffed.kind) {
      throw new BadRequestException('The AI returned something that is not an image.');
    }

    /*
     * Nayi file — purani ke saath, us ki jagah nahi.
     *
     * Naam mein `-ai` is liye ke server par baith kar bhi pata chale ke ye
     * kaunsi hai. Purani file waise ki waise rehti hai; agar banda nayi
     * qubool na kare to kuch bhi zaya nahi hua.
     */
    if (!existsSync(UPLOAD_DIR())) mkdirSync(UPLOAD_DIR(), { recursive: true });
    const filename = `${randomUUID()}-ai${sniffed.kind.ext}`;
    writeFileSync(join(UPLOAD_DIR(), filename), out);
    this.log.log(`Nayi tasveer bani: ${filename} (${Math.round(out.length / 1024)} KB)`);

    return { url: `/uploads/products/${filename}` };
  }

  /**
   * Google ne mana kiya — banda ko kya karna hai.
   *
   * Har soorat mein wajah screen par aani chahiye. Pehle sirf hindsa aata
   * tha ("could not make a picture (429)"), aur us se ye pata nahi chalta
   * tha ke ghalti kis ki hai aur karna kya hai — asal wajah sirf server ke
   * log mein reh jati thi, jahan dukaan par koi nahi dekhta.
   */
  private refusal(status: number, body: string): string {
    // Google apni wajah `error.message` mein bhejta hai — wohi sab se saaf hai
    let said = '';
    try {
      said = String(JSON.parse(body)?.error?.message ?? '').trim();
    } catch {
      /* jawab JSON na ho to hindsa hi kaafi hai */
    }
    const tail = said ? ` (${said.slice(0, 160)})` : '';

    if (status === 400 && /model/i.test(body)) {
      return `The AI model "${MODEL()}" was not accepted. Set GEMINI_IMAGE_MODEL in the backend .env.${tail}`;
    }
    if (status === 401 || status === 403) {
      return `The AI key was refused. Check GEMINI_API_KEY on the server.${tail}`;
    }
    if (status === 429) {
      /*
       * Do bilkul alag baatein, dono 429 hi hoti hain:
       *  - quota khatam (din bhar ki hadd, ya free plan par tasveer banane
       *    ki ijazat hi nahi) — intezar se kuch nahi hoga
       *  - bahut tez tez darkhwastein — ek minute ruk kar chal jayega
       */
      return /quota|resource[_ ]?exhausted|billing|free[_ ]?tier/i.test(body)
        ? `Google says the AI quota is finished. Image generation usually needs billing turned on in Google AI Studio. The original is untouched.${tail}`
        : `Too many AI requests just now. Wait a minute and try again. The original is untouched.${tail}`;
    }
    if (status >= 500) {
      return `Google’s AI is having trouble right now (${status}). Try again in a while. The original is untouched.${tail}`;
    }
    return `The AI could not make a picture (${status}). The original is untouched.${tail}`;
  }
}
