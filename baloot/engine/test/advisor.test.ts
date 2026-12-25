import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DECK, Session, adviseBid, adviseCard, decideBot, finalHands, lawful, luckyDeck, outlook, riskyCards, provable, stackedDeck, cleanPlan, shuffledDeck, sunStrength, view } from '../src/index.ts';
import type { Card, Seat } from '../src/index.ts';
import { hokm0, plays, prng, run } from './helpers.ts';
const rngOf = (n: number) => { const r = prng(n); return { r, int: (k: number) => Math.floor(r() * k) }; };

test('finalHands يطابق توزيع المحرك', () => {
  const { r, int } = rngOf(5); let seen = 0;
  for (let i = 0; i < 60; i++) {
    const x = new Session(int(4) as Seat); x.system({ type: 'deal', deck: shuffledDeck(int) }); let id = 0, last = x.state;
    while (['bid1', 'bid2', 'confirm', 'doubling'].includes(x.state.phase)) { if (x.state.deck.length) last = x.state; for (const s of [0, 1, 2, 3] as Seat[]) { const a = decideBot(view(x.state, s), 'advanced', r); if (a) { x.submit(s, { id: String(id++), action: a }); break; } } }
    if (x.state.phase !== 'play') continue; seen++;
    const f = finalHands({ hands: last.hands, deck: last.deck, exposed: last.exposed!, dealer: last.dealer }, x.state.contract!.taker);
    f.forEach((h, s) => assert.deepEqual([...h].sort(), [...x.state.original[s]].sort()));
  }
  assert.ok(seen > 20);
});
test('المستشار يلعب قانونيًا، ويفوز أكثر من المتقدم بوضوح', () => {
  const { r, int } = rngOf(11), t0 = Date.now(); let us = 0, them = 0, worst = 0, sweeps = 0;
  for (let i = 0; i < 120 && Date.now() - t0 < 25000; i++) for (const cheat of [0, 1] as const) {
    const x = new Session((i % 4) as Seat); x.system({ type: 'deal', deck: shuffledDeck(int) }); let id = 0;
    while (!['round_end', 'match_end', 'await_deal'].includes(x.state.phase)) {
      const s = x.state; if (s.phase === 'last_window') { x.system({ type: 'close_window' }); continue; }
      for (const seat of [0, 1, 2, 3] as Seat[]) {
        const a = decideBot(view(s, seat), 'advanced', r); if (!a) continue;
        if (a.type === 'play' && seat === cheat) { const t = performance.now(), b = adviseCard({ hands: s.hands, record: s.record, locked: s.locked, contract: s.contract! }, seat, r); worst = Math.max(worst, performance.now() - t); if (b.kaboot) sweeps++;
          assert.ok(lawful(s.hands[seat], s.record.tricks.at(-1)!.plays, seat, { trump: s.record.trump, locked: s.locked, ruffOverPartner: true }).includes(b.card)); a.card = b.card; delete a.akka; delete a.baloot; }
        assert.ok(x.submit(seat, { id: String(id++), action: a }).ok); break;
      }
    }
    if (x.state.result) { us += x.state.result.points[cheat]; them += x.state.result.points[1 - cheat]; }
  }
  console.log(`# لنا ${us} لهم ${them}، أبطأ حساب ${worst.toFixed(0)}ms، كبوت متوقع ${sweeps}`); assert.ok(us > them * 1.25, `${us} ${them}`);
});
test('نصيحة الشراء والتوقع', () => {
  const { r, int } = rngOf(3), hand = 'JS 9S AS TS KS'.split(' ') as Card[];
  const rest = shuffledDeck(int).filter(c => !hand.includes(c)), hands = [hand, rest.slice(0, 5), rest.slice(5, 10), rest.slice(10, 15)], b = { hands, exposed: rest[15], deck: rest.slice(16), dealer: 3 as Seat };
  const a = adviseBid(b, 0, ['S'], r); assert.notEqual(a.call, 'pass');
  const weak = '7H 8H 7D 8D 7C'.split(' ') as Card[], left = [...hand, ...shuffledDeck(int).filter(c => !hand.includes(c) && !weak.includes(c))];
  assert.equal(adviseBid({ hands: [weak, left.slice(0, 5), left.slice(5, 10), left.slice(10, 15)], exposed: left[15], deck: left.slice(16), dealer: 3 }, 0, ['C'], r).call, 'pass');
  const o = outlook(finalHands(b, 0), 3, { mode: 'hokm', trump: 'S', buyer: 0 }, 1, 8, r); assert.ok(o.win > 0.9 && o.points[0] > o.points[1]);
});
test('التوزيعة المحظوظة: رزمة سليمة وأقوى من العادي', () => {
  const { int } = rngOf(9); let lucky = 0, plain = 0;
  for (let i = 0; i < 40; i++) { const d = luckyDeck(2, 1, 'sun', 40, () => shuffledDeck(int)), p = shuffledDeck(int); assert.deepEqual([...d].sort(), [...DECK].sort()); const v = (x: Card[]) => sunStrength([...x.slice(0, 3), ...x.slice(12, 14), x[20]]); lucky += v(d); plain += v(p); }
  assert.ok(lucky > plain * 1.5);
});
test('اقطع بأمان: القطعة ما تثبت حتى تنزل الورقة اللي تكشفها، وهي وحدها المعلّمة', () => {
  // المقعد 0 يقطع في الهاص ومعه تسعة هاص
  let s = hokm0(['JS 9S AS TS KS QS 9H 7C', 'AC TC AH TH 7H 8H 8C 9C', 'KH QH JH AD TD KD QD JD', '7S 8S 9D 8D 7D JC QC KC']);
  s = run(s, ...plays(0, '7C AC JD JC'), ...plays(1, 'AH JH 7S JS')); assert.equal(s.audit.length, 1); assert.equal(s.turn, 0);
  assert.equal(provable(s, 0), null); assert.deepEqual(riskyCards(s, 0, s.hands[0]), ['9H']);
  s = run(s, [0, { type: 'play', card: '9H' }]); assert.equal(provable(s, 0)?.category, 'revoke'); assert.deepEqual(riskyCards(s, 0, s.hands[0]), []);
});
test('رص الورق: يجي كل لاعب المطلوب بالضبط مهما كان الموزع والمشتري', () => {
  const plan = ['JS 9S AS TS AH KS QS', 'JH 9H TH KH QH 8H 7H', 'JC 9C AC TC KC QC 8C', 'JD 9D AD TD KD QD 8D', '7S'].map(t => t.split(' ') as Card[]);
  for (const me of [0, 1, 2, 3] as Seat[]) for (const dealer of [0, 1, 2, 3] as Seat[]) for (const p of [plan, plan.map((l, i) => (i % 2 ? [] : l)), [[], [], ['AS'], [], []] as Card[][]]) {
    const d = stackedDeck(me, dealer, p); assert.deepEqual([...d].sort(), [...DECK].sort());
    const x = new Session(dealer); assert.ok(x.system({ type: 'deal', deck: d }).ok); const s = x.state; if (p[4][0]) assert.equal(s.exposed, '7S');
    for (const r of [0, 1, 2, 3]) { const seat = (me + r) % 4; assert.ok(p[r].slice(0, 5).every(c => s.hands[seat].includes(c)));
      for (const taker of [0, 1, 2, 3] as Seat[]) assert.ok(p[r].every(c => finalHands({ hands: s.hands, deck: s.deck, exposed: s.exposed!, dealer }, taker)[seat].includes(c))); }
  }
  assert.deepEqual(cleanPlan([['AS', 'AS', 'ZZ', 5, null], ['AS', 'KH'], 'x', null, ['7H', '8H']]), [['AS'], ['KH'], [], [], ['7H']]); assert.deepEqual(cleanPlan('AS').flat(), []);
});
