/**
 * Graph ke liye mahinon ka khaka.
 *
 * Har graph ko un mahinon ki bhi zaroorat hoti hai jin mein kuch nahi hua —
 * warna khali mahina graph se ghayab ho jata hai aur do mahine jurh kar ek
 * lagte hain. Is liye pehle khali khane bante hain, phir un mein hindse
 * daale jate hain.
 */
export interface MonthBucket {
  y: number;
  m: number;
  label: string;
  value: number;
}

/** Aaj tak ke pichhle `n` mahine — purana pehle, aaj wala aakhir mein. */
export function lastMonths(n: number, now: Date = new Date()): MonthBucket[] {
  const out: MonthBucket[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push({
      y: d.getFullYear(),
      m: d.getMonth(),
      label: d.toLocaleString('en-US', { month: 'short' }),
      value: 0,
    });
  }
  return out;
}

/** `n` mahine pehle wale mahine ki pehli tareekh — query ki hadd ke liye. */
export function monthsAgoStart(n: number, now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth() - n, 1);
}
