import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECK, Session, decideBot } from '../../engine/src/index.ts';
import type { LogEntry, Seat } from '../../engine/src/index.ts';
import { TIME, Table, cleanName } from '../src/table.ts';
import type { Message, Sync } from '../src/table.ts';

const tok = (i: number) => String(i).repeat(32);
class World {
  now = 1000; log: LogEntry[] = []; last = new Map<string, Sync>(); events = 0; table: Table; live = new Set<string>();
  constructor() { this.table = this.make(Table.fresh('ABCDEFGH', this.now)); }
  make(d: Table['d']): Table { return new Table(d, e => { if (e) this.events++; for (const t of this.live) { const s = this.table.sync(t, e, this.now); this.last.set(t, JSON.parse(JSON.stringify(s))); this.leak(t, s); } }, (_, e) => { if (e) this.log.push(e); else this.log = []; }); }
  /** لا تصل أي ورقة مستورة ولا رمز أي شخص */
  leak(t: string, s: Sync): void {
    if (s.spy) { assert.ok(this.table.player(t)!.cheat); s = { ...s }; delete s.spy; } // ما عداه يبقى تحت الفحص نفسه
    const txt = JSON.stringify(s), g = this.table.d.state; for (const p of this.table.d.players) assert.ok(!txt.includes(p.token));
    if (!g?.exposed || !s.view) { if (!s.view) for (const c of DECK) assert.ok(!txt.includes(`"${c}"`)); return; }
    const open = new Set([...g.hands[this.table.player(t)!.seat!], g.exposed, ...g.record.tricks.flatMap(x => x.plays.map(p => p.card)), ...g.record.declarations.flatMap(d => d.revealed ?? []), ...(g.record.sawa?.cards ?? []), ...g.claims.flatMap(c => c.verdict.evidence)]);
    for (const c of DECK) if (!open.has(c)) assert.ok(!txt.includes(`"${c}"`), `leak ${c}`);
    assert.ok(!txt.includes('audit'));
  }
  join(i: number, name = `p${i}`) { this.live.add(tok(i)); return this.table.join(tok(i), name, this.now); }
  do(i: number, m: Message) { return this.table.handle(tok(i), m, this.now); }
  gone(i: number) { this.live.delete(tok(i)); this.table.gone(tok(i), this.now); }
  /** يقدّم الساعة إلى الموعد التالي، كما يفعل المنبه */
  step(): boolean { const at = this.table.due(); if (at === null) return false; this.now = Math.max(this.now, at); this.table.tick(this.now); return true; }
  /** لاعب بشري يقرر من شاشته المدارة فقط */
  human(i: number): boolean {
    const s = this.last.get(tok(i)); if (!s?.view) return false; const v = s.view;
    if ((v.phase === 'round_end' || v.phase === 'last_window') && !s.you.ready) { this.now += 300; return this.do(i, { t: 'ready' }) === null; }
    assert.equal(v.me, 0); const a = decideBot(v, 'intermediate'); if (!a) return false;
    this.now += 700; assert.equal(this.do(i, { t: 'act', id: `${this.now}`, turnId: v.turnId, action: a }), null, JSON.stringify(a)); return true;
  }
}
test('الأسماء تُنظف وتُقصر', () => { assert.equal(cleanName('  أبو\u202e  فهد\n '), 'أبو فهد'); assert.equal(cleanName('س'.repeat(50)).length, 12); assert.equal(cleanName({}), ''); });
test('الجلوس: معه أو ضده، والمشغول ما ينأخذ، والمضيف وحده يبدأ', () => {
  const w = new World(); assert.equal(w.join(1, ''), 'name'); w.join(1); w.join(2); w.join(3);
  assert.deepEqual(w.last.get(tok(2))!.seats.map(s => s?.name ?? null), ['p1', null, null, null]);
  assert.equal(w.do(2, { t: 'sit', seat: 0 }), 'taken'); assert.equal(w.do(2, { t: 'sit', seat: 2 }), null); assert.equal(w.do(3, { t: 'sit', seat: 1 }), null);
  assert.equal(w.do(2, { t: 'start' }), 'not_host'); assert.equal(w.do(2, { t: 'cfg', level: 'beginner' }), 'not_host');
  assert.equal(w.do(1, { t: 'cfg', level: 'advanced', slips: false }), null); assert.equal(w.do(1, { t: 'start' }), null);
  assert.equal(w.last.get(tok(1))!.view!.hand.length, 5);
  assert.equal(w.do(2, { t: 'sit', seat: 3 }), 'locked', 'ما يبدل مقعده وسط الصكة');
  w.do(2, { t: 'leave' }); w.join(2); assert.equal(w.do(2, { t: 'sit', seat: 3 }), 'locked'); assert.equal(w.do(2, { t: 'sit', seat: 2 }), null);
});
for (const humans of [1, 2, 3, 4]) test(`صكة كاملة: ${humans} بشر والباقي كمبيوتر، والسجل يعيدها نفسها`, () => {
  const w = new World(), seats: Seat[] = [0, 2, 1, 3]; for (let i = 1; i <= humans; i++) { w.join(i); w.do(i, { t: 'sit', seat: seats[i - 1] }); }
  w.do(1, { t: 'start' }); let guard = 0;
  while (w.table.d.state!.phase !== 'match_end') {
    assert.ok(guard++ < 9000); let acted = false;
    for (let i = 1; i <= humans && !acted; i++) acted = w.human(i);
    if (!acted) assert.ok(w.step());
  }
  assert.deepEqual(Session.replay(w.table.d.dealer === undefined ? 0 : w.table.d.dealer, {}, w.log).state, w.table.d.state);
  const a = w.last.get(tok(1))!.view!; if (humans > 2) { const b = w.last.get(tok(3))!.view!; assert.deepEqual(a.scores, [...b.scores].reverse()); assert.equal(a.winner, 1 - b.winner!); }
  assert.equal(w.do(humans, { t: 'start' }), null);
});
test('الانقطاع: يكمل الكمبيوتر بعد المهلة، ويرجع لمقعده وورقه، والطاولة تقف إذا ما بقي أحد', () => {
  const w = new World(); w.join(1); w.join(2); w.do(2, { t: 'sit', seat: 1 }); w.do(1, { t: 'start' });
  w.gone(2); const t0 = w.now, n0 = w.table.d.n;
  while (w.now < t0 + TIME.grace + 5000) { if (!w.human(1)) w.step(); }
  assert.ok(w.table.auto(1, w.now)); assert.ok(w.table.d.n > n0);
  w.join(2); assert.ok(!w.table.auto(1, w.now)); assert.deepEqual([...w.last.get(tok(2))!.view!.hand].sort(), [...w.table.d.state!.hands[1]].sort());
  w.gone(1); w.gone(2); assert.equal(w.table.due(), null); const n = w.table.d.n; w.now += 3_600_000; w.table.tick(w.now); assert.equal(w.table.d.n, n);
  // تخزين ثم قراءة: نفس الحالة
  w.table = w.make(JSON.parse(JSON.stringify(w.table.d))); w.join(1); assert.ok(w.table.due()! > w.now); for (let i = 0; i < 50; i++) if (!w.human(1)) w.step(); assert.ok(w.table.d.n > n);
});
test('من سها عن دوره يلعب عنه الكمبيوتر حتى يلمس الشاشة، ولا تتعلق الطاولة', () => {
  const w = new World(); w.join(1); w.do(1, { t: 'start' }); let away = false;
  for (let i = 0; i < 4000 && w.table.d.state!.phase !== 'match_end'; i++) { w.step(); away ||= w.last.get(tok(1))!.you.away; }
  assert.ok(away); assert.equal(w.table.d.state!.phase, 'match_end');
});
test('كشف الورق ثم الاختفاء: لا تتعلق، ويثبت قيد', () => {
  const w = new World(); w.join(1); w.do(1, { t: 'start' });
  for (let i = 0; i < 3000; i++) { const v = w.last.get(tok(1))!.view!; if (v.phase === 'play' && v.waiting[0] === 0 && v.record.tricks.length > 2) break; if (!w.human(1)) w.step(); }
  assert.equal(w.do(1, { t: 'act', id: 'x', turnId: 0, action: { type: 'open_claim' } }), null); w.gone(1); w.join(1);
  assert.equal(w.table.d.state!.phase, 'claiming'); const c = w.table.d.state!.claims.length; for (let i = 0; i < 9 && w.table.d.state!.phase === 'claiming'; i++) w.step(); assert.equal(w.table.d.state!.claims.length, c + 1);
});
test('مدخلات مشوهة وتكرار: ترفض ولا تكسر', () => {
  const w = new World(); w.join(1); w.do(1, { t: 'start' }); const n = w.table.d.n;
  for (const m of [{ t: 'act' }, { t: 'act', id: 'a', turnId: 1, action: null }, { t: 'act', id: 'a', turnId: 1, action: { type: 'deal', deck: DECK } }, { t: 'act', id: 'a', turnId: 1, action: { type: 'claim', claim: { accused: '1' } } }, { t: 'act', id: 'a', turnId: 1, action: { type: 'close_window' } }, { t: 'sit', seat: '__proto__' }, { t: 'zz' }, { t: 'ready' }]) assert.notEqual(w.do(1, m as never), null, JSON.stringify(m));
  assert.equal(w.table.d.n, n); assert.equal(w.table.handle(tok(9), { t: 'start' }, w.now), 'hello');
});
test('الغش: ورق الكل لصاحبه وحده مدارًا على مقعده، ولا أثر له عند غيره، ويقف إذا وقفه', () => {
  const w = new World(); w.join(1); w.join(2); w.do(2, { t: 'sit', seat: 1 }); w.do(1, { t: 'start' });
  const other = JSON.stringify(w.table.sync(tok(1), null, w.now)); assert.equal(w.table.cheat(tok(9), true, null), 'hello'); assert.equal(w.table.cheat(tok(2), true, 'sun'), null);
  assert.equal(JSON.stringify(w.table.sync(tok(1), null, w.now)), other); assert.ok(!other.includes('spy'));
  const s = w.table.sync(tok(2), null, w.now), g = w.table.d.state!; assert.deepEqual(s.spy!.hands, [g.hands[1], g.hands[2], g.hands[3], g.hands[0]]); assert.deepEqual(s.spy!.hands[0], s.view!.hand); assert.equal(s.spy!.deck.length, 11);
  assert.equal(w.do(2, { t: 'cheat' } as Message), 'malformed'); w.table.cheat(tok(2), false, null); assert.equal(w.table.sync(tok(2), null, w.now).spy, undefined);
});
test('رص الورق في الجلسة: للتوزيعة الجاية مرة وحدة', () => {
  const w = new World(); w.join(1); w.join(2); w.do(2, { t: 'sit', seat: 3 }); w.table.cheat(tok(2), true, null, [['AS', 'AH', 'AC', 'AD', 'KS', 'x'], [], ['JH'], [], ['7D']]); w.do(1, { t: 'start' });
  assert.deepEqual([...w.table.d.state!.hands[3]].sort(), ['AC', 'AD', 'AH', 'AS', 'KS']); assert.ok(w.table.d.state!.hands[1].includes('JH')); assert.equal(w.table.d.state!.exposed, '7D'); assert.deepEqual(w.table.player(tok(2))!.cheat!.stack, []);
});
