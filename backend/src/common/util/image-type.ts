/**
 * Tasveer ki qism — file ke naam se nahi, us ke andar se.
 *
 * Pehle sirf extension dekha jata tha (`.jpg`, `.png`, `.webp`). Do masle the:
 *
 *  1. **Theek tasveerein rad ho jati thin.** Windows, Chrome aur WhatsApp
 *     aksar JPEG ko `.jfif` naam se mehfooz karte hain. Andar se wo bilkul
 *     JPEG hoti hai, magar naam dekh kar server mana kar deta tha — aur
 *     banda hairan hota tha ke tasveer to theek hai, jaa kyun nahi rahi.
 *
 *  2. **Naam se kuch sabit nahi hota.** Koi bhi file `.png` naam rakh kar
 *     bheji ja sakti thi. Ab har file ke pehle chand bytes parh kar asal qism
 *     pehchani jati hai, aur usi ke mutabiq extension diya jata hai — is liye
 *     browser ko sahi `Content-Type` milta hai aur tasveer khulti hai.
 *
 * Sirf wo qismein qubool hain jo browser waqai dikha sakta hai. Jo nahi dikha
 * sakta (iPhone ki HEIC, ya TIFF) unhen pehchan kar saaf wajah bata di jati
 * hai — chup chaap qubool kar ke khali dabba dikhane se behtar hai.
 */

export interface ImageKind {
  ext: string;
  mime: string;
}

/** Browser in sab ko dikha leta hai. */
const KNOWN: { ext: string; mime: string; is: (b: Buffer) => boolean }[] = [
  {
    ext: '.jpg',
    mime: 'image/jpeg',
    // JPEG — har shakl (.jpg, .jpeg, .jfif, .pjpeg) ka aaghaz yehi hai
    is: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    ext: '.png',
    mime: 'image/png',
    // APNG bhi isi mein aa jati hai — wo PNG hi hai
    is: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    ext: '.gif',
    mime: 'image/gif',
    is: (b) => b.length > 5 && b.toString('ascii', 0, 4) === 'GIF8',
  },
  {
    ext: '.webp',
    mime: 'image/webp',
    is: (b) =>
      b.length > 12 &&
      b.toString('ascii', 0, 4) === 'RIFF' &&
      b.toString('ascii', 8, 12) === 'WEBP',
  },
  {
    ext: '.bmp',
    mime: 'image/bmp',
    is: (b) => b.length > 2 && b[0] === 0x42 && b[1] === 0x4d,
  },
  {
    ext: '.avif',
    mime: 'image/avif',
    is: (b) =>
      b.length > 12 &&
      b.toString('ascii', 4, 8) === 'ftyp' &&
      ['avif', 'avis'].includes(b.toString('ascii', 8, 12)),
  },
  {
    ext: '.ico',
    mime: 'image/x-icon',
    is: (b) => b.length > 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
  },
];

/**
 * Jo qismein pehchani to jati hain magar browser dikha nahi sakta.
 *
 * Inhen alag se pakarna is liye zaroori hai ke banda ko wajah pata chale.
 * "Ye tasveer nahi hai" kehna ghalat bhi hota aur gumrah kun bhi.
 */
const UNSUPPORTED: { label: string; hint: string; is: (b: Buffer) => boolean }[] = [
  {
    label: 'HEIC/HEIF',
    hint: 'iPhone ki tasveerein aksar HEIC hoti hain. Phone mein Settings → Camera → Formats → "Most Compatible" kar dein, ya tasveer ko JPG bana kar bhejein.',
    is: (b) =>
      b.length > 12 &&
      b.toString('ascii', 4, 8) === 'ftyp' &&
      ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(
        b.toString('ascii', 8, 12),
      ),
  },
  {
    label: 'TIFF',
    hint: 'TIFF browser mein nahi khulti. JPG ya PNG bana kar bhejein.',
    is: (b) =>
      b.length > 4 &&
      ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) ||
        (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)),
  },
  {
    label: 'PDF',
    hint: 'Ye tasveer nahi, PDF hai. Us mein se tasveer nikaal kar bhejein.',
    is: (b) => b.length > 4 && b.toString('ascii', 0, 4) === '%PDF',
  },
  {
    label: 'SVG',
    // SVG jaan boojh kar qubool nahi ki jati: us ke andar script ho sakti hai,
    // aur wo isi website ke naam se chalti hai. Product ki tasveer waise bhi
    // photo hoti hai, naqsha nahi.
    hint: 'SVG qubool nahi ki jati. Product ki tasveer JPG ya PNG mein bhejein.',
    is: (b) => {
      const head = b.toString('utf8', 0, Math.min(b.length, 300)).trimStart();
      return head.startsWith('<?xml') || head.startsWith('<svg');
    },
  },
];

/** Browser ko dikhane laiq qismon ke naam — error message aur UI ke liye. */
export const SUPPORTED_LABEL = 'JPG, PNG, GIF, WEBP, BMP, AVIF or ICO';

/**
 * File ke pehle bytes se qism pehchano.
 *
 * `null` ka matlab: qubool nahi. `reason` mein wajah hoti hai, jo seedha
 * bande ko dikhai ja sakti hai.
 */
export function sniffImage(buf: Buffer): { kind: ImageKind | null; reason?: string } {
  if (!buf || buf.length < 12) {
    return { kind: null, reason: 'That file is empty or too small to be an image.' };
  }
  for (const k of KNOWN) {
    if (k.is(buf)) return { kind: { ext: k.ext, mime: k.mime } };
  }
  for (const u of UNSUPPORTED) {
    if (u.is(buf)) {
      return { kind: null, reason: `${u.label} images cannot be shown. ${u.hint}` };
    }
  }
  return {
    kind: null,
    reason: `That file is not an image the app can show. Use ${SUPPORTED_LABEL}.`,
  };
}
