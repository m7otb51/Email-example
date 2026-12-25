import { SUITS, partner, points, rankOf, strength, suitOf, teamOf } from './cards.ts';
import type { Card, Seat, Suit } from './cards.ts';
import type { Trick } from './claims.ts';

/**
 * التهريب والبرقية: قراءة علنية لما رماه لاعب وخويه آكل الأكلة.
 * اصطلاح بين الأخوياء وليس قانونًا، فلا يغيّر ما يجوز لعبه ولا يُقيَّد به أحد (U-27).
 */
export interface Signal { /** موجب: يبي النوع. سالب: ما يبيه */ want: Record<Suit, number>; /** برقية لم يُرجع لها خويه بعد */ call: Suit | null }

/** ترمي هاص تبي ديمن، وترمي سبيت تبي شريا، والعكس */
export const mirror = (s: Suit): Suit => ({ H: 'D', D: 'H', S: 'C', C: 'S' } as const)[s];
export const noSignal = (): Signal => ({ want: { S: 0, H: 0, C: 0, D: 0 }, call: null });

export function readSignal(tricks: readonly Trick[], seat: Seat, trump: Suit | null): Signal {
  const out = noSignal(), first: Partial<Record<Suit, Card>> = {};
  for (const t of tricks) {
    if (!t.plays.length) continue;
    // رجع له خويه بالنوع، أو فتحه هو بنفسه: انتهت البرقية
    if (teamOf(t.lead) === teamOf(seat) && suitOf(t.plays[0].card) === out.call) out.call = null;
    const card = t.plays.find(p => p.seat === seat)?.card;
    if (!card || t.winner !== partner(seat)) continue;
    const s = suitOf(card);
    if (s === suitOf(t.plays[0].card) || s === trump) continue;
    if (rankOf(card) === 'A') { if (!trump) { out.call = s; out.want[s] = 4; } continue; }
    const old = first[s], m = mirror(s);
    if (!old) { first[s] = card; out.want[s] -= 2; if (m !== trump) out.want[m] += 2; }
    else if (strength(card, trump) > strength(old, trump)) { out.want[s] = 3; if (m !== trump) out.want[m] = Math.min(out.want[m], 0); } // من صغير لكبير: يبيه
    else out.want[s] = -3;
  }
  return out;
}
/** ما أبيه من خويي أن يفتح: نوع لي فيه إكة، أو عشرة محمية */
export function wish(hand: readonly Card[], trump: Suit | null, isTop: (c: Card) => boolean): Suit | null {
  let best: Suit | null = null, top = 0;
  for (const s of SUITS) if (s !== trump) {
    const mine = hand.filter(c => suitOf(c) === s), tops = mine.filter(isTop).length;
    const n = tops ? 3 + tops + mine.length * 0.3 : mine.length > 1 && mine.some(c => rankOf(c) === 'T') ? 2 + mine.length * 0.2 : 0;
    if (n > top) { top = n; best = s; }
  }
  return best;
}
/** اختيار ورقة التهريب وخويي آكل ولا ألزم بنوع */
export function smuggle(opts: readonly Card[], hand: readonly Card[], mine: Signal, trump: Suit | null, isTop: (c: Card) => boolean): Card | null {
  const free = opts.filter(c => suitOf(c) !== trump); if (!free.length) return null;
  // برقية: كل ورقي ياكل
  if (!trump && hand.length > 2 && hand.every(isTop)) {
    const aces = free.filter(c => rankOf(c) === 'A' && hand.some(x => x !== c && suitOf(x) === suitOf(c)));
    if (aces.length) return aces[0];
  }
  const w = wish(hand, trump, isTop), held = (s: Suit) => hand.filter(c => suitOf(c) === s).length;
  const score = (c: Card): number => {
    const s = suitOf(c); let n = points(c, trump) - (isTop(c) ? 14 : 0) - (rankOf(c) === 'T' && held(s) > 1 ? 7 : 0);
    if (w) n += s === mirror(w) ? 5 : s === w ? -6 : mine.want[w] > 0 ? 1 : 0;
    return n;
  };
  return free.reduce((a, b) => (score(b) > score(a) ? b : a));
}
