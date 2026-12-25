import { DECK } from './cards.ts';
import type { Card, Seat } from './cards.ts';

/** عدد عشوائي آمن بلا انحياز في [0, n) */
export function secureInt(n: number): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n, buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
}
/** Fisher–Yates. يُمرَّر مولّد حتمي في الاختبارات فقط. */
export function shuffledDeck(int: (n: number) => number = secureInt): Card[] {
  const d = [...DECK];
  for (let i = d.length - 1; i > 0; i--) { const j = int(i + 1); [d[i], d[j]] = [d[j], d[i]]; }
  return d;
}
export const randomDealer = (int: (n: number) => number = secureInt): Seat => int(4) as Seat;
