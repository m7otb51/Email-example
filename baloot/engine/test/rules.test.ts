import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECK, DEFAULT_RULES, allProjects, apply, canHold, classify, convert, matchWinner, newGame, points, rankProject, scoreQaid, scoreRound, shuffledDeck, strength, suitOf, violationOf, winning } from '../src/index.ts';
import type { Card, Pair, Play, ScoreInput, Seat } from '../src/index.ts';
import { bids, cards, code, dealt, run } from './helpers.ts';

const H = ['JS 9S AS 7H 8H TS KH QH', 'AH TH JH 9H AC 7S 8S TC', 'KC QC JC 9C 8C KS QS 7C', 'AD TD KD QD JD 9D 8D 7D'];

test('الورق: 32 ورقة، ومجموع الأبناط 152 حكم و120 صن قبل الأرض', () => {
  assert.equal(new Set(DECK).size, 32);
  assert.equal(DECK.reduce((n, c) => n + points(c, 'S'), 0), 152);
  assert.equal(DECK.reduce((n, c) => n + points(c, null), 0), 120);
  const by = (t: 'S' | null) => cards('7S 8S 9S TS JS QS KS AS').sort((a, b) => strength(b, t) - strength(a, t)).join(' ');
  assert.equal(by('S'), 'JS 9S AS TS KS QS 8S 7S'); assert.equal(by(null), 'AS TS KS QS JS 9S 8S 7S');
});
test('الخلط: رزمة كاملة وتوزيع متساوٍ تقريبًا', () => {
  const pos = new Array(32).fill(0);
  for (let i = 0; i < 6400; i++) { const d = shuffledDeck(); if (i === 0) assert.equal(new Set(d).size, 32); pos[d.indexOf('AS')]++; }
  assert.ok(pos.every(n => n > 120 && n < 290), String(pos));
});
test('التوزيع: خمس ثم ثمان، والمشتري يأخذ المكشوفة', () => {
  let s = dealt(H, 0); assert.deepEqual(s.hands.map(h => h.length), [5, 5, 5, 5]); assert.equal(s.exposed, 'TS');
  s = run(s, ...bids(0, 'sun')); assert.equal(s.phase, 'play'); assert.equal(s.turn, 0);
  assert.deepEqual(s.hands.map(h => [...h].sort()), H.map(h => cards(h).sort()));
  assert.equal(code(() => apply(newGame(0), 'system', { type: 'deal', deck: DECK.slice(1) })), 'malformed');
  assert.equal(code(() => apply(newGame(0), 1, { type: 'deal', deck: [...DECK] } as never)), 'malformed');
});
test('الشراء: الجولتان، إعادة التوزيع، ومنع حكم فوق حكم ونوع المكشوفة', () => {
  let s = dealt(H, 0);
  assert.equal(code(() => run(s, ...bids(1, 'pass'))), 'not_your_turn');
  assert.equal(code(() => run(s, ...bids(0, 'hokm hokm'))), 'not_available');
  s = run(s, ...bids(0, 'pass pass pass pass')); assert.equal(s.phase, 'bid2');
  assert.equal(code(() => run(s, [0, { type: 'bid', call: 'hokm', suit: 'S' }])), 'malformed');
  const h2 = run(s, [0, { type: 'bid', call: 'hokm', suit: 'H' }], ...bids(1, 'pass pass pass')); assert.equal(h2.phase, 'confirm');
  assert.equal(run(h2, [0, { type: 'confirm', mode: 'hokm' }]).contract!.trump, 'H');
  assert.equal(run(s, ...bids(0, 'pass sun')).contract!.buyer, 1, 'صن الثاني يقفل فورًا');
  s = run(s, ...bids(0, 'pass pass pass pass')); assert.equal(s.phase, 'await_deal'); assert.equal(s.dealer, 0); assert.deepEqual(s.scores, [0, 0]);
});
test('الصن فوق الحكم، والأولوية للأسبق في الدور', () => {
  const s = run(dealt(H, 0), ...bids(0, 'hokm pass sun'));
  assert.deepEqual(s.queue, [0, 1]);
  assert.equal(run(s, ...bids(0, 'pass sun')).contract!.buyer, 1);
  assert.equal(run(s, ...bids(0, 'sun')).contract!.buyer, 0);
  assert.equal(run(s, ...bids(0, 'pass pass')).contract!.buyer, 2);
});
test('أشكل: للثالث والموزع، الخوي يأخذ المكشوفة، وغير المستحق يلزمه صن', () => {
  const a = run(dealt(H, 0), ...bids(0, 'pass pass ashkal'), ...bids(0, 'pass pass'));
  assert.deepEqual([a.contract!.buyer, a.contract!.taker, a.contract!.mode], [2, 0, 'sun']); assert.ok(a.hands[0].includes('TS'));
  const b = run(dealt(H, 1), ...bids(0, 'pass ashkal'), ...bids(0, 'pass'));
  assert.deepEqual([b.contract!.buyer, b.contract!.taker, b.contract!.ashkal], [1, 1, false]);
});
test('التكويش: كل الخمس 7 و8 و9 فقط، والموزع نفسه يعيد', () => {
  const K = ['7S 8S 9H 7H 8H JS KH QH', 'AH TH JH 9S AC AS TS TC', 'KC QC JC 9C 8C KS QS 7C', H[3]];
  const s = run(dealt(K, 0), [0, { type: 'kawesh' }]); assert.equal(s.phase, 'await_deal'); assert.equal(s.dealer, 3);
  assert.equal(code(() => run(dealt(K, 0), [1, { type: 'kawesh' }])), 'not_available');
});
test('الدبل: السلسلة بين المشتري والمدبل فقط، والمقفول والمفتوح', () => {
  const s = run(dealt(H, 0), ...bids(0, 'hokm pass pass pass'), [0, { type: 'confirm', mode: 'hokm' }]);
  assert.equal(code(() => run(s, [2, { type: 'raise' }])), 'not_your_turn');
  const d = run(s, [3, { type: 'raise' }]); assert.deepEqual([d.level, d.locked, d.queue], [2, true, [0]]);
  assert.equal(run(s, [3, { type: 'raise', open: true }]).locked, false);
  assert.equal(code(() => run(d, [1, { type: 'raise' }])), 'not_your_turn');
  const t = run(d, [0, { type: 'raise' }]); assert.deepEqual([t.level, t.locked, t.queue], [3, false, [3]]);
  const f = run(t, [3, { type: 'raise' }]); assert.deepEqual([f.level, f.locked], [4, true]);
  const g = run(f, [0, { type: 'raise' }]); assert.deepEqual([g.level, g.locked, g.phase], [5, false, 'play']);
});
test('دبل الصن: مشروط بالمية ودبل واحد', () => {
  const s = dealt(H, 0); s.scores = [100, 99];
  const d = run(s, ...bids(0, 'sun')); assert.equal(d.phase, 'doubling');
  const x = run(d, [1, { type: 'raise' }]); assert.deepEqual([x.level, x.phase, x.locked], [2, 'play', false]);
  s.scores = [100, 100]; assert.equal(run(s, ...bids(0, 'sun')).phase, 'play');
});

const V = (hand: string, card: string, before: string, over: object = {}, seat: Seat = 2) => {
  const n = before.split(' ').filter(Boolean).length;
  const b = before.split(' ').filter(Boolean).map((c, i) => ({ seat: ((seat - n + i + 4) % 4) as Seat, card: c.slice(0, 2) as Card, akka: c.endsWith('!') })) as Play[];
  return violationOf(cards(hand), card as Card, b, seat, { trump: 'S', locked: false, ruffOverPartner: true, ...over });
};
test('التزام النوع والدق والتكبير حسب الموقع', () => {
  assert.equal(V('7H AS', 'AS', '8H'), 'revoke'); assert.equal(V('7H AS', '7H', '8H'), null);
  assert.equal(V('7H AC', 'AC', '8H', { trump: null }), 'revoke'); assert.equal(V('7D AC', 'AC', '8H', { trump: null }), null);
  assert.equal(V('7D 7S', '7D', '8H'), 'no_ruff'); assert.equal(V('7D 7S', '7S', '8H'), null);
  // الخصم دق
  assert.equal(V('7D JS 7S', '7S', '7H 9S'), 'no_raise'); assert.equal(V('7D JS', '7D', '7H 9S'), 'no_ruff');
  assert.equal(V('7D 7S', '7D', '7H 9S'), null, 'ما يقدر يكبر فينزل أي ورقة');
  // انفتح بالحكم
  assert.equal(V('7S JS', '7S', '9S'), 'no_raise'); assert.equal(V('7S 8S', '7S', '9S'), null); assert.equal(V('7S JS', '7S', '9S 8S'), null, 'الخوي آكل');
  // الثالث وخويه آكل
  assert.equal(V('7D 7S', '7D', 'KH 7H'), 'no_ruff'); assert.equal(V('7D 7S', '7D', 'AH 7H'), null); assert.equal(V('7D 7S', '7D', 'KH! 7H'), null);
  assert.equal(V('7D 7S', '7D', 'KH 7H', { ruffOverPartner: false }), null);
  // الرابع وخويه آكل
  assert.equal(V('7D 7S', '7D', '7H KH 8H'), null);
  // المقفول
  assert.equal(V('7D 7S', '7S', '', { locked: true }), 'locked_lead'); assert.equal(V('8S 7S', '7S', '', { locked: true }), null); assert.equal(V('7D 7S', '7S', ''), null);
});
test('الفائز بالأكلة', () => {
  const w = (t: string, trump: 'S' | null) => winning(cards(t).map((card, i) => ({ seat: i as Seat, card })), trump).seat;
  assert.equal(w('TH AH AS 7S', null), 1); assert.equal(w('TH AH AS 7S', 'S'), 2); assert.equal(w('AS 9S JS TS', 'S'), 2); assert.equal(w('7H AD AC AS', null), 0);
});
test('المشاريع: التصنيف والترتيب والتداخل', () => {
  const k = (t: string, m: 'sun' | 'hokm') => { const p = classify(cards(t), m); return p && `${p.kind}${p.quad ? 'Q' : ''}${p.top}`; };
  assert.equal(k('QH AH KH', 'sun'), 'siraA'); assert.equal(k('9S TS JS QS', 'hokm'), 'fiftyQ'); assert.equal(k('9S TS JS QS KS', 'hokm'), 'hundredK');
  assert.equal(k('AS AH AC AD', 'sun'), 'fourhundredQA'); assert.equal(k('AS AH AC AD', 'hokm'), 'hundredQA'); assert.equal(k('TS TH TC TD', 'sun'), 'hundredQT');
  assert.equal(k('9S 9H 9C 9D', 'sun'), null); assert.equal(k('AS KS JS', 'sun'), null); assert.equal(k('AS KH QS', 'sun'), null); assert.equal(k('AS AS AS', 'sun'), null);
  const seq = ['fourhundred', 'hundred', 'hundredQ', 'fifty', 'sira'].map(x => rankProject({ kind: x.replace('Q', '') as never, quad: x.endsWith('Q'), top: x === 'hundred' ? 'J' : 'A' }));
  assert.deepEqual(seq, [...seq].sort((a, b) => b - a));
  const eight = cards('AS KS QS JS TS 9S 8S 7S');
  assert.ok(canHold(eight, 'sun', [{ kind: 'hundred' }, { kind: 'sira' }])); assert.ok(!canHold(eight, 'sun', [{ kind: 'hundred' }, { kind: 'fifty' }]));
  assert.ok(!canHold(cards('AS KS QS KH KC KD 7H 8H'), 'sun', [{ kind: 'hundred' }, { kind: 'sira' }]), 'الشايب لا يدخل في مشروعين');
  assert.equal(allProjects(cards('7S 9S JS KS 7H 9H JH KH'), 'sun').length, 0);
});
test('التقريب: كل الجداول المنشورة، والمجموع ثابت لكل قيمة', () => {
  for (const [r, q] of [[34, 3], [35, 3], [36, 4], [75, 7], [76, 8], [84, 8], [65, 6], [66, 7]]) assert.equal(convert(r, 'hokm'), q);
  for (const [r, q] of [[34, 6], [35, 7], [36, 8], [64, 12], [65, 13], [66, 14]]) assert.equal(convert(r, 'sun'), q);
  for (let i = 0; i <= 162; i++) assert.ok(Number.isInteger(convert(i, 'hokm')) && convert(i, 'hokm') <= 16);
  for (let i = 0; i <= 130; i++) assert.ok(Number.isInteger(convert(i, 'sun')) && convert(i, 'sun') <= 26);
});

const score = (x: Partial<ScoreInput> & { opp: number }, rules = {}): Pair => {
  const mode = x.mode ?? 'hokm';
  return scoreRound({ mode, level: 1, buyer: 0, doubler: null, raw: [(mode === 'sun' ? 130 : 162) - x.opp, x.opp], tricks: [4, 4], projects: [0, 0], projectRaw: [0, 0], baloots: [0, 0], ...x }, { ...DEFAULT_RULES, ...rules }).points;
};
const sira = (t: 0 | 1, m: 'sun' | 'hokm') => ({ projects: (t ? [0, m === 'sun' ? 4 : 2] : [m === 'sun' ? 4 : 2, 0]) as Pair, projectRaw: (t ? [0, 20] : [20, 0]) as Pair });
test('الحساب: النجاح والتعادل والخسارة، والحسم قبل التقريب', () => {
  assert.deepEqual(score({ opp: 80 }), [8, 8]); assert.deepEqual(score({ opp: 81 }), [8, 8]); assert.deepEqual(score({ opp: 82 }), [0, 16]); assert.deepEqual(score({ opp: 84 }), [0, 16]);
  assert.deepEqual(score({ mode: 'sun', opp: 64 }), [14, 12]); assert.deepEqual(score({ mode: 'sun', opp: 65 }), [13, 13]); assert.deepEqual(score({ mode: 'sun', opp: 66 }), [0, 26]);
});
// صف «حكم + خمسين» في المصدر يقول ما فيه تعادل عند 56، والحساب يعطي 106–106. انظر U-20.
test('الحساب: جدول المشاريع المنشور', () => {
  for (const [mode, praw, val, made] of [['hokm', 20, 2, 71], ['sun', 20, 4, 55], ['hokm', 50, 5, 56], ['sun', 50, 10, 40], ['hokm', 100, 10, 31], ['sun', 100, 20, 15]] as const) {
    const x = { mode, projects: [0, val] as Pair, projectRaw: [0, praw] as Pair };
    assert.ok(score({ ...x, opp: made })[0] > 0, `${mode} ${praw} ${made}`); assert.equal(score({ ...x, opp: made + 1 })[0], 0);
  }
  assert.deepEqual(score({ opp: 72, ...sira(1, 'hokm') }), [0, 18]);
  assert.deepEqual(score({ opp: 82, baloots: [1, 0] }), [10, 8]);
  assert.deepEqual(score({ opp: 150, projects: [5, 0], projectRaw: [50, 0], baloots: [1, 0] }), [0, 23], 'مشاريع الخاسر وبلوته للخصم');
});
test('الحساب: الدبل ومضاعفاته، والبلوت ثابت، والتعادل على المدبل الأول', () => {
  assert.deepEqual(score({ opp: 50, level: 2, doubler: 1 }), [32, 0]); assert.deepEqual(score({ opp: 100, level: 3, doubler: 1 }), [0, 48]); assert.deepEqual(score({ opp: 50, level: 4, doubler: 1 }), [64, 0]);
  assert.deepEqual(score({ opp: 50, level: 2, doubler: 1, ...sira(0, 'hokm'), baloots: [1, 0] }), [38, 0]); assert.deepEqual(score({ mode: 'sun', opp: 20, level: 2, doubler: 1, ...sira(0, 'sun') }), [60, 0]);
  assert.deepEqual(score({ opp: 81, level: 3, doubler: 1 }), [48, 0]);
  const g = scoreRound({ mode: 'hokm', level: 5, buyer: 0, doubler: 1, raw: [81, 81], tricks: [4, 4], projects: [0, 0], projectRaw: [0, 0], baloots: [0, 0] }, DEFAULT_RULES);
  assert.ok(g.wholeMatch && g.winner === 0);
});
test('الحساب: الكبوت ومشاريعه والمقلوب', () => {
  const k = { opp: 0, tricks: [8, 0] as Pair };
  assert.deepEqual(score(k), [25, 0]); assert.deepEqual(score({ ...k, mode: 'sun' }), [44, 0]);
  assert.deepEqual(score({ ...k, ...sira(1, 'hokm'), baloots: [0, 1] }), [25, 0], 'مشاريع المكبوت تسقط');
  assert.deepEqual(score({ ...k, level: 2, doubler: 1, projects: [5, 0], projectRaw: [50, 0] }), [35, 0]);
  assert.deepEqual(score({ ...k, level: 2, doubler: 1 }, { kabootMultiplies: true }), [50, 0]);
  const r = { mode: 'sun' as const, opp: 130, tricks: [0, 8] as Pair, reverseEligible: true, ...sira(1, 'sun') };
  assert.deepEqual(score(r), [0, 48]); assert.deepEqual(score(r, { reverseKaboot: true }), [0, 92]);
});
test('القيد: قيمة اليد كاملة مع مشاريع الفائز، والمخالف صفر', () => {
  const q = (level: 1 | 2 | 5, mode: 'sun' | 'hokm', rules = {}) => scoreQaid(1, { mode, level, projects: [2, 5], baloots: [1, 1] }, { ...DEFAULT_RULES, ...rules });
  assert.deepEqual(q(1, 'hokm').points, [0, 23]); assert.deepEqual(q(2, 'hokm').points, [0, 44]); assert.ok(q(5, 'hokm').wholeMatch);
  assert.deepEqual(q(1, 'hokm', { qaidProjects: 'all' }).points, [0, 27]);
});
test('نهاية الصكة: 152، والأعلى عند وصول الفريقين، والتساوي يمدد', () => {
  assert.equal(matchWinner([151, 20], 152), null); assert.equal(matchWinner([152, 20], 152), 0); assert.equal(matchWinner([155, 160], 152), 1); assert.equal(matchWinner([160, 160], 152), null);
});
test('سلامة بيانات الاختبار', () => assert.ok(H.flatMap(cards).every(c => suitOf(c))));
