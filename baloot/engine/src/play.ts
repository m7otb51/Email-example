import { beats, suitOf } from './cards.ts';
import type { Card, Seat, Suit } from './cards.ts';

export interface Play { seat: Seat; card: Card; akka?: boolean; baloot?: boolean }
export interface PlayContext { trump: Suit | null; locked: boolean; ruffOverPartner: boolean }
export type PlayViolation = 'revoke' | 'no_ruff' | 'no_raise' | 'locked_lead';

export function winning(plays: readonly Play[], trump: Suit | null): Play {
  return plays.reduce((w, p) => (beats(p.card, w.card, trump) ? p : w));
}

/**
 * يحدد المخالفة التي ارتكبها اللاعب بهذه الورقة، دون أن يمنعها.
 * hand هي اليد قبل نزول الورقة وتشملها.
 */
export function violationOf(hand: readonly Card[], card: Card, before: readonly Play[], seat: Seat, ctx: PlayContext): PlayViolation | null {
  const { trump } = ctx;
  if (before.length === 0)
    return ctx.locked && trump && suitOf(card) === trump && hand.some(c => suitOf(c) !== trump) ? 'locked_lead' : null;
  const led = suitOf(before[0].card);
  const win = winning(before, trump);
  const partnerWins = win.seat % 2 === seat % 2;
  const canBeat = hand.some(c => suitOf(c) === trump && beats(c, win.card, trump));

  if (hand.some(c => suitOf(c) === led)) {
    if (suitOf(card) !== led) return 'revoke';
    // انفتح بالحكم: التكبير لازم على الخصم فقط
    return led === trump && !partnerWins && canBeat && !beats(card, win.card, trump) ? 'no_raise' : null;
  }
  if (!trump || led === trump || !hand.some(c => suitOf(c) === trump)) return null;
  if (partnerWins) {
    // الرابع حر. الثالث يدق إلا إذا فتح خويه بإكة أو قال إيكة
    if (before.length === 3 || !ctx.ruffOverPartner || before[0].card[0] === 'A' || before[0].akka) return null;
    return suitOf(card) === trump ? null : 'no_ruff';
  }
  if (!canBeat) return null;
  if (suitOf(card) !== trump) return 'no_ruff';
  return beats(card, win.card, trump) ? null : 'no_raise';
}
