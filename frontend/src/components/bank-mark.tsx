'use client';

import { useEffect, useState } from 'react';
import { Icon } from '@/lib/icons';

/**
 * Bank ka nishan — logo, aur na ho to bank ke apne rang ka monogram.
 *
 * PEHLE YE NAQSHA NAU FILE MEIN DOHRAYA HUA THA, aur teen kharabiyan saath
 * laata tha:
 *
 *   1. Jis account par logo na laga ho, us par saada slaiti sa bank ka nishan
 *      aata tha. Chhe account ki qatar mein do teen aise ho jayen to screen
 *      adhoori lagti hai — aur banda samajhta hai ke software ne logo kho
 *      diya, halanke laga hi nahi tha.
 *
 *   2. Logo ka naam likha ho magar file server par na ho, to `<img>` khali
 *      ya toota hua dabba dikhata tha. Ye sab se bura hai: jagah gheri hui
 *      hai aur us mein kuch bhi nahi.
 *
 *   3. Kisi ne koi bhi tasveer laga di ho — jaise imarat ki dhundli photo —
 *      to wo bhi wahin chipki rehti thi.
 *
 * Ab teenon ka ek hi ilaj hai. Logo ho aur chal jaye to wohi; warna bank ke
 * naam se bana monogram — us ke apne rang mein. Ye adhoora nahi lagta, jaan
 * boojh kar banaya hua lagta hai.
 *
 * SAB MACHINON PAR EK JAISA. Monogram naam se BANTA hai, kisi file se nahi
 * aata. Is liye jo HBL ek computer par nazar aata hai, wohi doosre par bhi —
 * chahe us machine par kabhi koi upload hua hi na ho.
 */

/**
 * Jaane pehchane bank aur un ka rang.
 *
 * Milan naam ke ANDAR se hota hai, poore naam se nahi — dukaan "HBL", "H.B.L"
 * ya "HBL Bank" kuch bhi likh sakti hai. Chhoti fehrist hai aur jaan boojh kar
 * chhoti rakhi gayi: jo yahan na ho us ka rang naam se khud ban jata hai, is
 * liye kisi bank ka chhoot jana kharabi nahi.
 */
const KNOWN: [string, string][] = [
  ['al habib', '#00693C'],
  ['habib metro', '#0B4DA2'],
  ['hbl', '#00936F'],
  ['ubl', '#1B3A6B'],
  ['mcb', '#00A651'],
  ['punjab', '#0E7C7B'],
  ['alfalah', '#9E1B32'],
  ['meezan', '#00563F'],
  ['askari', '#0C3C60'],
  ['faysal', '#1C7A4F'],
  ['allied', '#951C22'],
  ['soneri', '#7B1E3A'],
  ['summit', '#E36A1E'],
  ['silk', '#7A3B8F'],
  ['js bank', '#12395B'],
  ['sindh', '#0F6E3F'],
  ['baraka', '#0B6E4F'],
  ['national bank', '#154734'],
  ['nbp', '#154734'],
  ['standard chartered', '#0473EA'],
  ['easypaisa', '#5DBB46'],
  ['jazz', '#C8102E'],
  ['sadapay', '#111111'],
  ['nayapay', '#5B2D8E'],
];

/**
 * Anjaan bank ka rang — naam se, taake har dafa wohi nikle.
 *
 * Bila-tarteeb rang chunna yahan ghalat hota: har dafa safha khulne par bank
 * ka rang badalta, aur nazar us ko pehchan-na chhor deti. Naam se ginne par wo
 * hamesha wohi rehta hai — is machine par bhi aur us par bhi.
 *
 * Rang ki gehrai aur chamak bandhi hui hai (`40% 45%`) taake safed harf har
 * rang par parha ja sake; sirf rangat badalti hai.
 */
function hueOf(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 40% 38%)`;
}

const colorOf = (name: string) => {
  const s = name.toLowerCase();
  return KNOWN.find(([k]) => s.includes(k))?.[1] ?? hueOf(name);
};

/**
 * Naam ke harf — teen se zyada nahi.
 *
 * Ek lafz ka naam poora chhota kar diya jata hai ("HBL"), aur kai lafzon ke
 * naam ka har lafz apna pehla harf deta hai ("Bank Al Habib" -> "BAH").
 */
function initialsOf(name: string): string {
  const words = name.trim().split(/[\s.\-_]+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase();
}

export function BankMark({
  name,
  logoUrl,
  media,
  size = 46,
  radius,
}: {
  name: string;
  logoUrl?: string | null;
  /** Uploaded logo ka poora pata banane wala — website par `mediaUrl` */
  media: (u: string) => string;
  size?: number;
  radius?: number;
}) {
  /*
   * Tasveer na chal sake to us par ateke rehne ka koi faida nahi.
   *
   * `onError` us waqt chalta hai jab file server par mojood na ho ya kharab
   * ho. Us soorat mein monogram par chala jata hai — khali dabba chhorne se
   * behtar hai, kyunki khali dabba batata kuch nahi.
   */
  const [broken, setBroken] = useState(false);

  // Naya logo lagne par purani nakami bhool jani chahiye, warna theek ki hui
  // tasveer bhi nazar nahi aati
  useEffect(() => { setBroken(false); }, [logoUrl]);

  const r = radius ?? Math.round(size * 0.28);
  const src = logoUrl ? media(logoUrl) : '';

  const box: React.CSSProperties = {
    width: size, height: size, flex: 'none', borderRadius: r,
    overflow: 'hidden', display: 'grid', placeItems: 'center',
  };

  if (src && !broken) {
    return (
      <span
        style={{
          ...box,
          background: 'var(--surface2)',
          border: '1px solid var(--line2)',
          color: 'var(--text3)',
        }}
      >
        <img
          src={src}
          alt=""
          onError={() => setBroken(true)}
          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
        />
      </span>
    );
  }

  const initials = initialsOf(name);
  return (
    <span
      style={{ ...box, background: colorOf(name), color: '#fff' }}
      title={name}
    >
      {initials === '?' ? (
        <Icon name="bank" size={Math.round(size * 0.45)} />
      ) : (
        <span
          style={{
            // Teen harf do se tang hote hain — naap harfon ke sath badalti hai
            fontSize: Math.round(size * (initials.length > 2 ? 0.3 : 0.36)),
            fontWeight: 800,
            letterSpacing: initials.length > 2 ? '-.02em' : '.01em',
            lineHeight: 1,
          }}
        >
          {initials}
        </span>
      )}
    </span>
  );
}
