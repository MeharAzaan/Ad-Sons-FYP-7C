// Shared helpers mirroring the design's formatting & avatar logic.

const GRADIENTS = [
  'linear-gradient(150deg,#1c7a4f,#0b3623)',
  'linear-gradient(150deg,#2c9466,#15643f)',
  'linear-gradient(150deg,#a9831f,#6e5210)',
  'linear-gradient(150deg,#2a6aa6,#173f63)',
  'linear-gradient(150deg,#7a4fae,#3f2a63)',
  'linear-gradient(150deg,#b0563b,#6e2e1f)',
];

export function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return GRADIENTS[h % GRADIENTS.length];
}

export function initialsFor(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function money(n: number): string {
  return 'Rs ' + Math.round(n || 0).toLocaleString('en-US');
}
