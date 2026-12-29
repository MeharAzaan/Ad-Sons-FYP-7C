/**
 * Kai cheezon ko ek chhoti si satar mein.
 *
 * Bank ki entry, notification aur activity — in sab par sirf ek line ki
 * gunjaish hoti hai. Ek ya do naam poore likh dete hain; us se zyada par
 * pehla naam aur baqi ki ginti, warna satar itni lambi ho jati hai ke
 * padhi hi nahi jati.
 */
export function itemSummary(names: (string | null | undefined)[]): string {
  const list = names.map((n) => (n ?? '').trim()).filter(Boolean);
  if (list.length === 0) return 'No items';
  if (list.length <= 2) return list.join(', ');
  return `${list[0]} + ${list.length - 1} more`;
}
