import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, sawaBreaker, sureSawa, view } from '../src/index.ts';
import type { Card, GameState, Seat } from '../src/index.ts';
import { code, sun0 } from './helpers.ts';
const h = (s: string) => s.split(' ').filter(Boolean) as Card[];

test('صن: الأعلى من كل نوع يكفي، والكبيرة عند غيره تكسره', () => {
  const S = 'AS TS AH', [a, b] = ['KS 7S 8H', 'QS 9H JH'];
  assert.equal(sawaBreaker(h(S), [h(a), h(b), h('7D 8D 9D')], null), null);
  assert.equal(sawaBreaker(h('AS KS'), [h('TS 7S'), h('7D 8D'), h('9D JD')], null), 'TS');
  assert.equal(sawaBreaker(h('AS KS'), [h('TS 7D'), h('7H 8D'), h('9D JD')], null), null, 'العشرة وحيدة تنزل تحت الإكة');
});
test('حكم: الحكم الباقي عند غيره يكسره إلا إذا انسحب', () => {
  assert.equal(sawaBreaker(h('AH KH'), [h('7S 8D'), h('7D 9D'), h('TD JD')], 'S'), '7S');
  assert.equal(sawaBreaker(h('JS AH'), [h('7S 8D'), h('7D 9D'), h('TD JD')], 'S'), null);
  assert.equal(sawaBreaker(h('JS AH'), [h('7S 8S'), h('7D 9D'), h('TD JD')], 'S'), '8S');
  assert.equal(sawaBreaker(h('JS AH'), [h('7S 8D'), h('7D 9D'), h('TD JD')], 'S', true), '7S', 'المقفول ما يسحب الحكم');
});
test('المضمون يبقى صحيحًا مهما توزع الباقي', () => {
  const D = h('AS TS KS QS JS 9S 8S 7S AH TH KH QH JH 9H 8H 7H AD TD KD QD JD 9D 8D 7D AC TC KC QC JC 9C 8C 7C'); let sure = 0;
  let x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 20000; i++) {
    const d = [...D].sort(() => rnd() - 0.5), n = 2 + Math.floor(rnd() * 3), trump = ([null, 'S', 'H'] as const)[i % 3], locked = i % 2 === 0;
    const mine = d.slice(0, n), rest = d.slice(n, n * 4);
    if (!sureSawa(mine, rest, trump, locked)) continue;
    sure++;
    for (let k = 0; k < 5; k++) { const r = [...rest].sort(() => rnd() - 0.5); assert.equal(sawaBreaker(mine, [r.slice(0, n), r.slice(n, 2 * n), r.slice(2 * n)], trump, locked), null); }
  }
  assert.ok(sure > 100, String(sure));
});

// ───────── داخل اللعب
/** المقعد 0 اشترى صن، ويفتح بالأوراق المعطاة والباقون يتبعون النوع */
function lead(hands: string[], leads: string): GameState {
  let s = sun0(hands);
  for (const c of h(leads)) {
    s = apply(s, 0, { type: 'play', card: c });
    for (const p of [1, 2, 3] as Seat[]) { const f = s.hands[p].filter(x => x[1] === c[1]); s = apply(s, p, { type: 'play', card: (f.length ? f : s.hands[p]).at(-1)! }); }
  }
  return s;
}
const GOOD = ['AS TS KS AH TH AD TD AC', 'QS JS 9S KH QH KD QD KC', '8S 7S JH 9H JD 9D TC QC', '8H 7H 8D 7D JC 9C 8C 7C'];
const BAD = ['AS TS KS AH TH AD TD 7C', 'QS JS 9S KH QH KD QD KC', '8S 7S JH 9H JD 9D TC QC', '8H 7H 8D 7D JC 9C 8C AC'];
test('السوا: من الأكلة الرابعة، وللي عليه يفتح فقط', () => {
  assert.equal(code(() => apply(lead(GOOD, 'AS TS'), 0, { type: 'sawa' })), 'not_available');
  const s = lead(GOOD, 'AS TS KS');
  assert.equal(code(() => apply(s, 1, { type: 'sawa' })), 'not_your_turn');
  assert.equal(code(() => apply(apply(s, 0, { type: 'play', card: 'AH' }), 1, { type: 'sawa' })), 'not_available');
});
test('سوا صحيح: ياخذ الباقي والأرض، وورق غيره يبقى مستورًا، والقيد عليه ينقلب', () => {
  const s = apply(lead(GOOD, 'AS TS KS'), 0, { type: 'sawa' });
  assert.equal(s.phase, 'last_window'); assert.equal(s.audit.length, 0);
  assert.deepEqual([...view(s, 1).record.sawa!.cards].sort(), h('AC AD AH TD TH')); assert.ok(!JSON.stringify(view(s, 1).record).includes('JC"'));
  assert.equal(apply(s, 'system', { type: 'close_window' }).result!.reason, 'kaboot');
  const c = apply(s, 1, { type: 'claim', claim: { category: 'false_sawa', accused: 0, trick: 3 } });
  assert.equal(c.claims[0].verdict.valid, false); assert.equal(c.claims[0].decider, 0);
});
test('سوا غلط: الطاولة تقبله ساكتة، والقيد يثبت بالورقة اللي تكسره', () => {
  const s = apply(lead(BAD, 'AS TS KS'), 0, { type: 'sawa' });
  assert.equal(s.phase, 'last_window'); assert.equal(s.audit[0].category, 'false_sawa');
  assert.equal(apply(s, 'system', { type: 'close_window' }).scores[0] > 0, true, 'إذا سكتوا تمشي');
  const c = apply(s, 1, { type: 'claim', claim: { category: 'false_sawa', accused: 0, trick: 3 } });
  assert.equal(c.claims[0].verdict.valid, true); assert.equal(c.claims[0].verdict.evidence.length, 1);
  const e = apply(c, 1, { type: 'decide', choice: 'record' }); assert.equal(e.result!.reason, 'qaid'); assert.ok(e.scores[1] > 0 && e.scores[0] === 0);
  assert.equal(code(() => apply(s, 1, { type: 'claim', claim: { category: 'false_sawa', accused: 2, trick: 3 } })), 'malformed');
  assert.equal(code(() => apply(s, 1, { type: 'claim', claim: { category: 'false_sawa', accused: 0, trick: 2 } })), 'malformed');
});
test('السوا يعطي نفس حساب اللعب للآخر', () => {
  let s = lead(GOOD, 'AS TS KS'); const by = apply(apply(s, 0, { type: 'sawa' }), 'system', { type: 'close_window' });
  for (const c of h('AH TH AD TD AC')) { s = apply(s, 0, { type: 'play', card: c }); for (const p of [1, 2, 3] as Seat[]) { const f = s.hands[p].filter(x => x[1] === c[1]); s = apply(s, p, { type: 'play', card: (f.length ? f : s.hands[p])[0] }); } }
  assert.deepEqual(apply(s, 'system', { type: 'close_window' }).result, by.result);
});
