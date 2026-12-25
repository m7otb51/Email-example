import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heuristic, noSignal, readSignal } from '../src/index.ts';
import type { Card, Seat, Signal, Suit, Trick } from '../src/index.ts';
import { cards } from './helpers.ts';
const trick = (lead: number, winner: number, t: string): Trick => ({ lead: lead as Seat, winner: winner as Seat, plays: cards(t).map((card, i) => ({ seat: ((lead + i) % 4) as Seat, card })) });
const ctx = (trump: Suit | null) => ({ trump, locked: false, ruffOverPartner: true });
const sig = (p: Partial<Signal>): Signal[] => [noSignal(), noSignal(), { ...noSignal(), ...p }, noSignal()];

test('قراءة التهريب: عكس النوع بنفس اللون، ومن صغير لكبير يبيه', () => {
  // 0 يفتح ويأكل، و2 مقطوع في سبيت
  const a = readSignal([trick(0, 0, 'AS 7S QH 8S')], 2, null); assert.ok(a.want.D > 0 && a.want.H < 0 && a.want.C === 0);
  assert.ok(readSignal([trick(0, 0, 'AS 7S KC 8S')], 2, null).want.S > 0);
  const up = readSignal([trick(0, 0, 'AS 7S 8H 8S'), trick(0, 0, 'TS 9S QH JS')], 2, null); assert.ok(up.want.H > 0 && up.want.D <= 0);
  const down = readSignal([trick(0, 0, 'AS 7S QH 8S'), trick(0, 0, 'TS 9S 8H JS')], 2, null); assert.ok(down.want.H < 0 && down.want.D > 0);
});
test('ما هو تهريب: اتباع النوع، والدق، والخصم آكل', () => {
  for (const s of [readSignal([trick(0, 0, 'AS 7S QS 8S')], 2, null), readSignal([trick(0, 2, 'KS 7S 7H 8S')], 2, 'H'), readSignal([trick(0, 1, 'KS AS QH 8S')], 2, null)]) assert.deepEqual(s, noSignal());
});
test('البرقية: يرجع لخويه، وتنتهي إذا رجع، ولا يرجع إذا كل ورقه ياكل', () => {
  const t = [trick(0, 0, 'AS 7S AH 8S')]; assert.equal(readSignal(t, 2, null).call, 'H');
  assert.equal(readSignal([...t, trick(0, 2, '7H 8H TH 9H')], 2, null).call, null);
  assert.equal(readSignal(t, 2, 'C').call, null, 'في الحكم قد تكون تكبيرًا');
  const s = sig({ call: 'H' });
  assert.equal(heuristic(cards('AC KD 7H'), [], 0, ctx(null), new Set(cards('AS')), 0, s), '7H');
  assert.equal(heuristic(cards('AC TC AD'), [], 0, ctx(null), new Set(cards('AS')), 0, s)[0], 'A');
});
test('الفتح باللي يبيه خويي، والتهريب من عكس اللي أبيه', () => {
  const s = sig({}); s[2].want = { S: 0, H: -2, C: 0, D: 2 };
  assert.equal(heuristic(cards('8H 9D 7C'), [], 0, ctx(null), new Set(), 0, s), '9D');
  const none = sig({}), before = [{ seat: 0 as Seat, card: 'AS' as Card }, { seat: 1 as Seat, card: '7S' as Card }];
  assert.equal(heuristic(cards('AD TD QH KC 8C'), before, 2, ctx(null), new Set(), 0, none), 'QH', 'يبي ديمن فيرمي هاص');
  assert.equal(heuristic(cards('AD TD KD'), before, 2, ctx(null), new Set(), 0, none), 'AD', 'برقية: كل ورقه ياكل');
});
