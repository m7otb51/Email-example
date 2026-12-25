import { DECK, Rejected, apply, newGame, order } from '../src/index.ts';
import type { Action, Card, GameState, Rules, Seat } from '../src/index.ts';

export function prng(seed: number): () => number {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
}
export const cards = (t: string): Card[] => t.split(' ').filter(Boolean) as Card[];
/** يبني رزمة تنتج هذه الأيدي بالضبط. المكشوفة هي الورقة السادسة في يد آخذها. */
export function deckFor(hands: Card[][], dealer: Seat, taker: Seat): Card[] {
  const o = order(dealer);
  const d = [...o.flatMap(p => hands[p].slice(0, 3)), ...o.flatMap(p => hands[p].slice(3, 5)), hands[taker][5], ...o.flatMap(p => hands[p].slice(p === taker ? 6 : 5))];
  if (new Set(d).size !== 32) throw new Error('bad test hands: ' + DECK.filter(c => !d.includes(c)));
  return d;
}
export function run(s: GameState, ...steps: [Seat, Action][]): GameState { for (const [p, a] of steps) s = apply(s, p, a); return s; }
export const plays = (lead: number, t: string): [Seat, Action][] => cards(t).map((card, i) => [((lead + i) % 4) as Seat, { type: 'play', card }]);
export const bids = (from: number, t: string): [Seat, Action][] => t.split(' ').map((c, i) => [((from + i) % 4) as Seat, { type: 'bid', call: c } as Action]);
export const dealt = (hands: string[], taker: Seat, rules: Partial<Rules> = {}, dealer: Seat = 3): GameState =>
  apply(newGame(dealer, rules), 'system', { type: 'deal', deck: deckFor(hands.map(cards), dealer, taker) });
/** الموزع 3، فالمقعد 0 يبدأ. المقعد 0 يشتري حكم، ولا أحد يدبل. */
export function hokm0(hands: string[], rules: Partial<Rules> = {}): GameState {
  return run(dealt(hands, 0, rules), ...bids(0, 'hokm pass pass pass'), [0, { type: 'confirm', mode: 'hokm' }], [1, { type: 'pass' }], [3, { type: 'pass' }]);
}
export function sun0(hands: string[], rules: Partial<Rules> = {}): GameState { return run(dealt(hands, 0, rules), ...bids(0, 'sun')); }
export const code = (f: () => unknown): string => { try { f(); } catch (e) { if (!(e instanceof Rejected)) throw e; return e.code; } return 'accepted'; };
