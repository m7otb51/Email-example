export type Suit = 'S' | 'H' | 'C' | 'D';
export type Rank = 'A' | 'K' | 'Q' | 'J' | 'T' | '9' | '8' | '7';
export type Card = `${Rank}${Suit}`;
export type Mode = 'sun' | 'hokm';
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;

export const SUITS: readonly Suit[] = ['S', 'H', 'C', 'D'];
/** ترتيب التسلسل في المشاريع، وهو مختلف عن ترتيب الأكل. */
export const SEQUENCE: readonly Rank[] = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7'];
export const SEATS: readonly Seat[] = [0, 1, 2, 3];
export const DECK: readonly Card[] = SUITS.flatMap(s => SEQUENCE.map(r => `${r}${s}` as Card));

const PLAIN: readonly Rank[] = ['7', '8', '9', 'J', 'Q', 'K', 'T', 'A'];
const TRUMP: readonly Rank[] = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'];
const PLAIN_POINTS: Record<Rank, number> = { A: 11, T: 10, K: 4, Q: 3, J: 2, '9': 0, '8': 0, '7': 0 };
const TRUMP_POINTS: Record<Rank, number> = { J: 20, '9': 14, A: 11, T: 10, K: 4, Q: 3, '8': 0, '7': 0 };

export const suitOf = (c: Card): Suit => c[1] as Suit;
export const rankOf = (c: Card): Rank => c[0] as Rank;
/** اللعب عكس عقارب الساعة: التالي هو من على يمين اللاعب. */
export const next = (s: Seat): Seat => ((s + 1) % 4) as Seat;
export const partner = (s: Seat): Seat => ((s + 2) % 4) as Seat;
export const teamOf = (s: Seat): Team => (s % 2) as Team;
export const other = (t: Team): Team => (1 - t) as Team;
export const isCard = (c: unknown): c is Card => (DECK as readonly unknown[]).includes(c);

export const strength = (c: Card, trump: Suit | null): number => (suitOf(c) === trump ? TRUMP : PLAIN).indexOf(rankOf(c));
export const points = (c: Card, trump: Suit | null): number => (suitOf(c) === trump ? TRUMP_POINTS : PLAIN_POINTS)[rankOf(c)];

/** هل تأكل a الورقة b؟ (b هي الآكلة حاليًا) */
export function beats(a: Card, b: Card, trump: Suit | null): boolean {
  if (suitOf(a) === suitOf(b)) return strength(a, trump) > strength(b, trump);
  return suitOf(a) === trump;
}
