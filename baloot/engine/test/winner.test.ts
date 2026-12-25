import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECK, SUITS, winning } from '../src/index.ts';
import type { Seat } from '../src/index.ts';

// مرجع مستقل عن المحرك: جدولان مكتوبان باليد من الأقوى إلى الأضعف
const HOKM = 'J 9 A T K Q 8 7'.split(' '), SUN = 'A T K Q J 9 8 7'.split(' ');
test('الفائز بكل أكلة ممكنة: 863,040 ترتيبًا × الصن وأربعة أحكام', () => {
  let n = 0;
  for (const trump of [null, ...SUITS]) {
    const force = new Map(DECK.map(c => [c, c[1] === trump ? 100 - HOKM.indexOf(c[0]) : 50 - SUN.indexOf(c[0])]));
    for (const a of DECK) for (const b of DECK) if (b !== a) for (const c of DECK) if (c !== a && c !== b) for (const d of DECK) if (d !== a && d !== b && d !== c) {
      const t = [a, b, c, d]; let best = 0;
      for (let i = 1; i < 4; i++) if ((t[i][1] === a[1] || t[i][1] === trump) && force.get(t[i])! > force.get(t[best])!) best = i;
      const w = winning(t.map((card, i) => ({ seat: i as Seat, card })), trump).seat;
      if (w !== best) assert.fail(`${t} trump=${trump}: ${w} != ${best}`);
      n++;
    }
  }
  assert.equal(n, 863040 * 5);
});
