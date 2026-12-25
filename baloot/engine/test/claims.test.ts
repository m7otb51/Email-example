import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Session, apply, view } from '../src/index.ts';
import type { Action, Card, ClaimCategory, GameState, Rules, Seat } from '../src/index.ts';
import { bids, cards, code, prng, dealt, hokm0, plays, run, sun0 } from './helpers.ts';

// الحكم سبيت، المشتري 0، والفريقان 0+2 ضد 1+3
const H = ['JS 9S AH 7H 8C TS KD QD', 'AS KS QS TH JH 9H AC TC', 'KH QH 8H KC QC JC 9C 7C', '8S 7S AD TD JD 9D 8D 7D'];
const claim = (category: ClaimCategory, accused: Seat, at: { trick?: number; declaration?: number }): Action => ({ type: 'claim', claim: { category, accused, ...at } });
const verdict = (s: GameState) => s.claims.at(-1)!.verdict;

test('القطع: يُقبل بصمت، لا يظهر للاعبين، ويثبت بالقيد', () => {
  // 0 يفتح AH، و1 عنده هاص ويرمي AC
  const s = run(hokm0(H), ...plays(0, 'AH AC'));
  assert.deepEqual(s.audit, [{ category: 'revoke', seat: 1, trick: 0 }]);
  for (const p of [0, 1, 2, 3] as Seat[]) assert.ok(!JSON.stringify(view(s, p)).includes('revoke'));
  assert.equal(code(() => run(s, [3, claim('revoke', 1, { trick: 0 })])), 'not_available', 'لا قيد على الخوي');
  const c = run(s, [2, claim('revoke', 1, { trick: 0 })]);
  assert.deepEqual([c.phase, verdict(c).valid, verdict(c).evidence], ['decision', true, ['TH']]);
  assert.equal(code(() => run(c, [0, { type: 'decide', choice: 'record' }])), 'not_your_turn');
  const r = run(c, [2, { type: 'decide', choice: 'record' }]); assert.deepEqual([r.scores, r.phase, r.result!.reason], [[16, 0], 'round_end', 'qaid']);
  const k = run(c, [2, { type: 'decide', choice: 'continue' }]); assert.deepEqual([k.phase, k.turn], ['play', 2]);
  assert.equal(code(() => run(k, [0, claim('revoke', 1, { trick: 0 })])), 'already_claimed');
});
test('القيد الغلط ينقلب، ولا يكشف ورقًا', () => {
  const s = run(hokm0(H), ...plays(0, 'AH TH'), [0, claim('revoke', 1, { trick: 0 })]);
  assert.deepEqual([verdict(s).valid, verdict(s).evidence, view(s, 0).waiting], [false, [], [1]]);
  assert.deepEqual(run(s, [1, { type: 'decide', choice: 'record' }]).scores, [0, 16]);
  assert.equal(run(s, [1, { type: 'decide', choice: 'continue' }]).phase, 'play');
});
test('كشف الأكلات يلزم بالقيد: لا تراجع ولا لعب ولا قيد من غيره', () => {
  const open: Action = { type: 'open_claim' };
  assert.equal(code(() => run(hokm0(H), ...plays(0, 'AH'), [0, open])), 'not_available', 'ما لعب أي خصم بعد');
  const s = run(hokm0(H), ...plays(0, 'AH AC'), [0, open]);
  assert.deepEqual([s.phase, view(s, 1).waiting, view(s, 1).claimant], ['claiming', [0], 0]);
  for (const [p, a] of [[2, { type: 'play', card: '8H' }], [0, open], [2, open], [0, { type: 'decide', choice: 'continue' }], [2, claim('revoke', 1, { trick: 0 })]] as [Seat, Action][]) assert.notEqual(code(() => run(s, [p, a])), 'accepted');
  const ok = run(s, [0, claim('revoke', 1, { trick: 0 })]); assert.deepEqual([ok.phase, ok.resume, ok.claimant], ['decision', 'play', null]);
  assert.equal(run(ok, [0, { type: 'decide', choice: 'continue' }]).phase, 'play');
  const bad = run(s, [0, claim('no_ruff', 1, { trick: 0 })]); assert.deepEqual(view(bad, 0).waiting, [1]);
});
test('ورقة الإثبات: تُعرض إذا كانت صحيحة، والخاطئة لا تغيّر الحكم', () => {
  const s = run(hokm0(H), ...plays(0, 'AH AC 8H 8S'), ...plays(3, '7D QD JH'));
  const v = (proof: Card) => verdict(run(s, [0, { type: 'claim', claim: { category: 'revoke', accused: 1, trick: 0, proof } }]));
  assert.deepEqual([v('JH').valid, v('JH').evidence], [true, ['JH']]); assert.deepEqual([v('AC').valid, v('AC').evidence], [true, ['TH']]);
  assert.equal(code(() => v('8S')), 'malformed');
});
test('نوع المخالفة أو اللاعب الخطأ يجعل القيد غلطًا', () => {
  const s = run(hokm0(H), ...plays(0, 'AH AC 8H 8S'));
  assert.equal(verdict(run(s, [0, claim('no_ruff', 1, { trick: 0 })])).valid, false);
  assert.equal(verdict(run(s, [0, claim('revoke', 3, { trick: 0 })])).valid, false);
  assert.equal(code(() => run(s, [0, claim('revoke', 1, { trick: 5 })])), 'malformed');
});
test('ما دق وما كبر', () => {
  // 0 يفتح AH وهو آكل، و3 مقطوع وعنده حكم فيرمي 7D
  const a = run(hokm0(H), ...plays(0, 'AH TH 8H 7D'));
  assert.deepEqual(a.audit, [{ category: 'no_ruff', seat: 3, trick: 0 }]);
  assert.deepEqual([verdict(run(a, [0, claim('no_ruff', 3, { trick: 0 })])).valid, a.turn], [true, 0]);
  // 0 يفتح TS و1 عنده AS وينزل QS
  const b = run(hokm0(H), ...plays(0, 'TS QS'));
  const v = verdict(run(b, [2, claim('no_raise', 1, { trick: 0 })])); assert.deepEqual([v.valid, v.evidence], [true, ['AS']]);
});
test('فتح الحكم في المقفول', () => {
  const base = run(dealt(H, 0), ...bids(0, 'hokm pass pass pass'), [0, { type: 'confirm', mode: 'hokm' }]);
  const lead = (open: boolean) => run(base, [1, { type: 'raise', open }], [0, { type: 'pass' }], ...plays(0, 'JS'), [1, claim('locked_lead', 0, { trick: 0 })]);
  assert.equal(verdict(lead(false)).valid, true); assert.equal(verdict(lead(true)).valid, false);
  assert.deepEqual(run(lead(false), [1, { type: 'decide', choice: 'record' }]).scores, [0, 32], 'القيد يتبع الدبل');
});
test('إيكة غلط: تُقبل وتُقيّد، والصحيحة لا', () => {
  const bad = run(hokm0(H), [0, { type: 'play', card: 'KD', akka: true }]);
  const v = verdict(run(bad, [1, claim('false_akka', 0, { trick: 0 })])); assert.deepEqual([v.valid, v.evidence], [true, ['AD']]);
  const good = run(hokm0(H), [0, { type: 'play', card: 'AH', akka: true }]);
  assert.equal(verdict(run(good, [1, claim('false_akka', 0, { trick: 0 })])).valid, false);
  assert.equal(code(() => run(hokm0(H), [0, { type: 'play', card: 'JS', akka: true }])), 'not_available');
});

// صن: 0 عنده سرا إكة هاص، و1 عنده سرا ولد شريا، و2 عنده خمسين ديمن
const P = ['AH KH QH 7S 8S 9S JD KC', 'JC TC 9C AS TH 7H KS 7D', 'AD KD QD 8D 9D TD 8H JH', 'AC QC 8C 7C JS QS TS 9H'];
const S = ['AH KH QH 7S 8S AD 9D KC', 'JC TC 9C AS TH 7H KS 7D', '8D KD QD JD TD 9S 8H JH', 'AC QC 8C 7C JS QS TS 9H'];
const decl = (kind: 'sira' | 'fifty' | 'hundred' | 'fourhundred'): Action => ({ type: 'declare', kind });
const show = (declaration: number, t: string): Action => ({ type: 'reveal', declaration, cards: cards(t) });
const T1 = '7S AS 9S TS'; // يفوز 1 بالأولى
test('المشاريع: مية ضد سرا، الكشف قبل الورقة الثانية، والأضعف لا يُكشف', () => {
  let s = sun0(S);
  s = run(s, [0, decl('sira')], ...plays(0, '7S'), [1, decl('sira')], ...plays(1, 'AS'), [2, decl('hundred')], ...plays(2, '9S TS'));
  assert.deepEqual([s.phase, s.projectTeam, s.strongest], ['play', 0, 2]);
  assert.equal(code(() => run(s, [1, show(1, 'JC TC 9C')])), 'not_available');
  s = run(s, ...plays(1, 'KS'), [2, show(2, 'KD QD JD TD')]);
  assert.equal(verdict(run(s, [1, claim('false_project', 2, { declaration: 2 })])).valid, true, 'كشف خمسين بدل المية');
  let g = sun0(S);
  g = run(g, [0, decl('sira')], ...plays(0, '7S'), [1, decl('sira')], ...plays(1, 'AS'), [2, decl('fifty')], ...plays(2, '9S TS'), ...plays(1, 'KS'), [2, show(2, 'KD QD JD TD')], ...plays(2, '8H JS'));
  g = run(g, [0, show(0, 'AH KH QH')], ...plays(0, '8S'));
  assert.equal(g.record.declarations.filter(d => d.revealed).length, 2, 'سرا الخوي ينكشف حتى الأكلة الثالثة');
});
test('المشاريع: فوات الوقت، والمنسي لا يُحتسب، والإعلان بعد الورقة مرفوض', () => {
  let s = run(sun0(S), [0, decl('sira')], ...plays(0, T1));
  assert.equal(code(() => run(s, [0, decl('sira')])), 'wrong_phase');
  assert.equal(s.strongest, 0);
  s = run(s, ...plays(1, 'KS 8H JS 8S'));
  assert.equal(code(() => run(s, [0, show(0, 'AH KH QH')])), 'wrong_phase', 'الأقوى يُكشف في الثانية فقط');
  assert.equal(code(() => run(sun0(S), ...plays(0, '7S'), [0, decl('sira')])), 'wrong_phase');
  assert.equal(verdict(run(s, [1, claim('false_project', 0, { declaration: 0 })])).valid, false, 'نسيان الكشف ليس قيدًا');
});
test('المشاريع: ورقة نزلت في الأولى تدخل في الكشف، وورقة ليست له ترفض', () => {
  const s = run(sun0(S), [0, decl('sira')], ...plays(0, 'QH TH 8H 9H'));
  assert.equal(s.turn, 1);
  assert.ok(run(s, [0, show(0, 'AH KH QH')]).record.declarations[0].revealed);
  assert.equal(code(() => run(s, [0, show(0, 'JC TC 9C')])), 'not_your_card');
});
test('الفرش: الترتيب لا يهم، والورقة اللي نزلت قبل تنضم وحدها ولا يتقيد عليها', () => {
  const H = ['AH AS AC AD 7S 8S 9S KC', 'JC TC 9C TS TH 7H KS 7D', '8D KD QD JD TD KH 8H JH', '9H QC 8C 7C JS QS QH 9D'], ok = (g: GameState, d = 0) => !verdict(run(g, [1, claim('false_project', 0, { declaration: d })])).valid;
  const s = run(sun0(H), [0, decl('fourhundred')], ...plays(0, 'AS TS KH JS')); assert.equal(s.turn, 0);
  for (const t of ['AD AH AC', 'AC AD AH', 'AS AC AH AD', 'AH AD AS AC']) { const g = run(s, [0, show(0, t)]); assert.deepEqual([...g.record.declarations[0].revealed!].sort(), cards('AC AD AH AS')); assert.ok(ok(g), t); }
  for (const t of ['7S 8S 9S', 'AH AC 7S']) assert.ok(!ok(run(s, [0, show(0, t)])), 'فرش غلط يبقى غلطًا: ' + t);
  assert.equal(code(() => run(s, [0, show(0, 'AH')])), 'malformed');
  // سرا: ورقتان في اليد وواحدة نزلت، وخمسين ناقصها اللي نزلت
  const q = run(sun0(S), [0, decl('sira')], ...plays(0, 'QH TH 8H 9H')); assert.ok(ok(run(q, [0, show(0, 'KH AH')]))); assert.equal(code(() => run(q, [0, show(0, 'KH 7S')])), 'malformed');
});
test('المشارحة اليدوية: كل لاعب يقول ورقته، والأعلى يفوز، والتساوي للأقرب', () => {
  const s = run(sun0(S), [0, decl('sira')], ...plays(0, '7S'), [1, decl('sira')], ...plays(1, 'AS 9S TS'));
  assert.deepEqual([s.phase, view(s, 3).waiting], ['compare', [0]]);
  assert.equal(code(() => run(s, ...plays(1, 'KS'))), 'wrong_phase');
  const say = (p: Seat, top: 'A' | 'J'): [Seat, Action] => [p, { type: 'state', quad: false, top }];
  assert.equal(run(s, say(0, 'A'), say(1, 'J')).projectTeam, 0);
  assert.equal(run(s, say(0, 'J'), say(1, 'A')).projectTeam, 1);
  assert.equal(run(s, say(0, 'A'), say(1, 'A')).projectTeam, 0);
  const lie = run(s, say(0, 'J'), say(1, 'A'));
  assert.equal(verdict(run(lie, [0, claim('false_project', 1, { declaration: 1 })])).valid, true, 'كذب في ورقة المشارحة');
});
test('المشاريع: إعلان ما ليس معه مسموح ويُقيّد', () => {
  const s = run(sun0(P), [0, decl('fourhundred')], ...plays(0, '7S'));
  assert.equal(verdict(run(s, [1, claim('false_project', 0, { declaration: 0 })])).valid, true);
  assert.equal(code(() => run(hokm0(H), [0, decl('fourhundred')])), 'not_available');
  assert.equal(code(() => run(sun0(P), [0, decl('sira')], [0, decl('sira')], [0, decl('sira')])), 'not_available');
});

// بلوت: 0 يملك شايب وبنت السبيت
const B = ['KS QS AS 7H 8H JS KH QH', 'AH TH JH 9H AC 7S 8S TC', 'KC QC JC 9C 8C 9S TS 7C', 'AD TD KD QD JD 9D 8D 7D'];
const baloots = (first: string, second: { card: Card; baloot?: boolean }, rules: Partial<Rules> = {}) => {
  // الأولى يأكلها 0 بالولد، والثانية يفتح بالشايب
  let s = run(hokm0(B, rules), ...plays(0, 'JS 7S 9S 7D'));
  s = run(s, [0, { type: 'play', card: first as Card }], ...plays(1, '8S TS 8D'));
  return run(s, ...(s.turn === 2 ? plays(2, 'KC 9D') : []), [0, { type: 'play', ...second }]);
};
test('البلوت: مع الثانية فقط، والمتأخر والغلط بلا نقاط', async () => {
  const { credits } = await import('../src/index.ts');
  assert.deepEqual(credits(baloots('KS', { card: 'QS', baloot: true })).baloots, [1, 0]);
  assert.deepEqual(credits(baloots('KS', { card: 'QS' })).baloots, [0, 0]);
  const wrong = baloots('KS', { card: '7H', baloot: true }); assert.deepEqual(credits(wrong).baloots, [0, 0]);
  const v = run(wrong, [1, claim('false_baloot', 0, { trick: 2 })]); assert.deepEqual([verdict(v).valid, verdict(v).penalty], [true, 'void']); assert.notEqual(v.phase, 'decision');
  const q = run(baloots('KS', { card: '7H', baloot: true }, { falseBaloot: 'qaid' }), [1, claim('false_baloot', 0, { trick: 2 })]); assert.equal(q.phase, 'decision');
  assert.equal(code(() => run(sun0(P), [0, { type: 'play', card: 'AH', baloot: true }])), 'not_available');
});
test('البلوت داخل مية مكشوفة ومحتسبة يسقط وإعلانه قيد', async () => {
  const { credits } = await import('../src/index.ts');
  const M = ['KS QS AS JS TS 9S 7H 8H', 'AH TH JH 9H AC 7S 8S TC', 'KC QC JC 9C 8C KH QH 7C', 'AD TD KD QD JD 9D 8D 7D'];
  let s = run(hokm0(M), [0, decl('hundred')], ...plays(0, 'JS 7S 7C 7D'), [0, show(0, 'AS KS QS JS TS')], ...plays(0, '9S 8S 8C 8D KS TC 9C 9D'));
  s = run(s, [0, { type: 'play', card: 'QS', baloot: true }]);
  const c = credits(s); assert.deepEqual([c.baloots, c.projects], [[0, 0], [10, 0]]);
  assert.equal(verdict(run(s, [1, claim('false_baloot', 0, { trick: 3 })])).penalty, 'qaid');
});

test('نافذة ما بعد آخر ورقة ثم الحساب', () => {
  const X = ['AH TH KH QH JH AC TC KC', '9H 8H 7H QC JC 9C 8C 7C', 'AS TS KS QS JS 9S 8S 7S', 'AD TD KD QD JD 9D 8D 7D'];
  let s = sun0(X);
  s = run(s, ...plays(0, 'AH 9H 7S 7D TH 8H 8S 8D KH 7H 9S 9D QH 7C JS JD JH 8C QS QD AC 9C KS KD TC JC TS TD KC QC AS AD'));
  assert.equal(s.phase, 'last_window'); assert.equal(s.audit.length, 0);
  assert.equal(run(s, [1, claim('revoke', 0, { trick: 7 })]).phase, 'decision');
  s = apply(s, 'system', { type: 'close_window' });
  assert.deepEqual([s.phase, s.scores, s.result!.reason, s.dealer], ['round_end', [44, 0], 'kaboot', 0]);
  assert.equal(code(() => run(s, [1, claim('revoke', 0, { trick: 7 })])), 'wrong_phase');
});
test('الجلسة: منع التكرار والأوامر القديمة، وورقة ليست له', () => {
  const x = new Session(3);
  x.system({ type: 'deal', deck: dealt(H, 0).deck.length ? deck() : [] });
  function deck(): Card[] { const s = dealt(H, 0); return [...[0, 1, 2, 3].flatMap(p => s.hands[p].slice(0, 3)), ...[0, 1, 2, 3].flatMap(p => s.hands[p].slice(3, 5)), s.exposed!, ...s.deck]; }
  const t = x.state.turnId, cmd = { id: 'a', turnId: t, action: { type: 'bid', call: 'sun' } as Action };
  assert.deepEqual(x.submit(0, cmd), { ok: true, seq: 1 }); assert.deepEqual(x.submit(0, cmd), { ok: true, seq: 1, duplicate: true });
  assert.deepEqual(x.submit(0, { id: 'b', turnId: t, action: { type: 'play', card: 'AH' } }), { ok: false, code: 'stale' });
  assert.deepEqual(x.submit(0, { id: 'c', action: { type: 'play', card: 'AS' } }), { ok: false, code: 'not_your_card' });
  assert.deepEqual(x.submit(0, { id: 'd', action: { type: 'close_window' } as never }), { ok: false, code: 'malformed' });
  assert.deepEqual(x.submit(0, { id: 'e', action: null as never }).ok, false);
});
test('مدخلات عشوائية مشوهة: رفض نظيف ولا تعطل', () => {
  const rng = prng(5), pick = <T,>(xs: T[]): T => xs[Math.floor(rng() * xs.length)];
  const junk = [null, undefined, -1, 0, 1, 2, 7, 99, 1.5, '0', '__proto__', 'constructor', 'AS', 'KH', 'sun', 'hokm', 'sira', 'hundred', 'S', 'A', true, [], {}, ['AS', 'KS', 'QS'], [null], { category: 'revoke', accused: 1, trick: '__proto__' }, { category: 'false_project', accused: 1, declaration: '__proto__' }, { category: 'revoke', accused: 1, trick: 0 }];
  const types = ['bid', 'kawesh', 'confirm', 'raise', 'pass', 'declare', 'state', 'reveal', 'play', 'claim', 'decide', 'deal', 'close_window', 'toString'];
  const keys = ['call', 'suit', 'mode', 'open', 'kind', 'quad', 'top', 'declaration', 'cards', 'card', 'akka', 'baloot', 'claim', 'choice', 'deck'];
  const states = [dealt(H, 0), hokm0(H), run(sun0(S), [0, decl('sira')], ...plays(0, '7S'), [1, decl('sira')], ...plays(1, 'AS 9S TS')), run(hokm0(H), ...plays(0, 'AH AC'), [2, claim('revoke', 1, { trick: 0 })])];
  let rejected = 0;
  for (let i = 0; i < 6000; i++) {
    const a = { type: pick(types), ...Object.fromEntries(keys.map(k => [k, pick(junk)])) };
    if (code(() => apply(pick(states), Math.floor(rng() * 4) as Seat, a as never)) !== 'accepted') rejected++;
  }
  assert.ok(rejected > 4000);
});
