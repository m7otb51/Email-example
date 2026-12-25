import { SUITS, strength, suitOf } from './cards.ts';
import type { Card, Suit } from './cards.ts';

/** لا تُقال قبل الأكلة الرابعة: أي 5 أوراق أو أقل (U-29)، وتكون كل المشاريع انفرشت */
export const SAWA_FROM = 3;
/**
 * هل كل ورقة في اليد تاكل مهما لعب الباقون؟ يفتح القائل كل أكلة بالأقوى فالأقوى من كل نوع،
 * والباقون ينزلون أصغر ما عندهم ويحتفظون بالأكبر. يعيد الورقة التي تكسر السوا، أو null إذا كان صحيحًا.
 * ورق الخوي يُحسب مع الباقين: الشرط أن ورق القائل نفسه كله فائز (U-30).
 */
export function sawaBreaker(hand: readonly Card[], others: readonly (readonly Card[])[], trump: Suit | null, locked = false): Card | null {
  const of = (h: readonly Card[], s: Suit) => h.filter(c => suitOf(c) === s).sort((a, b) => strength(b, trump) - strength(a, trump));
  const trumps = trump ? of(hand, trump).length : 0;
  for (const s of SUITS) {
    const mine = of(hand, s);
    for (let i = 0; i < mine.length; i++) for (const o of others) {
      const theirs = of(o, s);
      if (theirs.length > i) { if (strength(theirs[0], trump) > strength(mine[i], trump)) return theirs[0]; continue; }
      if (!trump || s === trump) continue;
      // خلص النوع عنده: يدق إذا بقي معه حكم بعد سحب حكمه. وفي المقفول ما يقدر القائل يسحب الحكم أول
      const ruff = of(o, trump); if (ruff.length > (locked ? 0 : trumps)) return ruff[0];
    }
  }
  return null;
}
/** مضمون مهما توزع الورق المستور. unseen = كل ما لم ينزل ولا هو في اليد */
export function sureSawa(hand: readonly Card[], unseen: readonly Card[], trump: Suit | null, locked = false): boolean {
  if (sawaBreaker(hand, [unseen], trump, locked)) return false;
  if (!trump || hand.every(c => suitOf(c) === trump)) return true;
  return unseen.filter(c => suitOf(c) === trump).length <= (locked ? 0 : hand.filter(c => suitOf(c) === trump).length);
}
