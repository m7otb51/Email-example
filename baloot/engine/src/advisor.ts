import { DECK, SUITS, next, points, rankOf, suitOf, teamOf } from './cards.ts';
import type { Card, Mode, Seat, Suit } from './cards.ts';
import { findClaim, heuristic, hokmStrength, lawful, sunStrength, bestProjects } from './bot.ts';
import type { Rng } from './bot.ts';
import type { Claim, PublicRecord } from './claims.ts';
import type { View } from './view.ts';
import { DEFAULT_RULES } from './config.ts';
import { order } from './game.ts';
import { winning } from './play.ts';
import type { Play } from './play.ts';
import { RAW, VALUE, rankProject } from './projects.ts';
import { scoreRound } from './scoring.ts';
import type { Level, Pair } from './scoring.ts';
import { shuffledDeck } from './shuffle.ts';

/** مستشار الغش: يرى كل الأيدي. لا يستدعيه اللاعب الآلي أبدًا. */
interface End { raw: Pair; won: Pair }
interface Spot { hands: Card[][]; tricks: number; before: Play[]; turn: Seat; gone: Set<Card>; raw: Pair; won: Pair; trump: Suit | null; locked: boolean; buyer: number }
type Plan = (hand: Card[], opts: Card[], n: number) => Card | null;

/** يكمل اليد: الكل بقواعد اللعب المعروفة، وأوراقي الأولى من الخطة. slip = نسبة لعبة غير متوقعة من غيري */
function playout(s: Spot, me: Seat, plan: Plan, slip: number, rng: Rng): End {
  const hands = s.hands.map(h => [...h]), gone = new Set(s.gone), raw: Pair = [...s.raw], won: Pair = [...s.won], ctx = { trump: s.trump, locked: s.locked, ruffOverPartner: true };
  let { turn, tricks } = s, before = [...s.before], mine = 0;
  for (;;) {
    const hand = hands[turn]; let c: Card | null = null;
    if (turn === me) c = plan(hand, lawful(hand, before, turn, ctx), mine++);
    else if (slip && rng() < slip) { const o = lawful(hand, before, turn, ctx); c = o[Math.floor(rng() * o.length)]; }
    c ??= heuristic(hand, before, turn, ctx, gone, s.buyer);
    hands[turn] = hand.filter(x => x !== c); before.push({ seat: turn, card: c }); gone.add(c);
    if (before.length < 4) { turn = next(turn); continue; }
    const w = winning(before, s.trump).seat, t = teamOf(w);
    won[t]++; raw[t] += before.reduce((n, p) => n + points(p.card, s.trump), 0) + (tricks === 8 ? 10 : 0);
    if (tricks++ === 8) return { raw, won };
    turn = w; before = [];
  }
}
export interface Table4 { hands: readonly (readonly Card[])[]; record: PublicRecord; locked: boolean; contract: { buyer: Seat } }
export interface CardAdvice { card: Card; /** كل الأكلات لنا في كل التجارب */ kaboot: boolean }
/** أفضل ورقة قانونية: يجرب كل ورقة ثم كل رد بعدها، وبعدها يكمل بالقواعد */
export function adviseCard(t: Table4, me: Seat, rng: Rng = Math.random): CardAdvice {
  const all = t.record.tricks, before = [...all.at(-1)!.plays], raw: Pair = [0, 0], won: Pair = [0, 0], my = teamOf(me), trump = t.record.trump, buyer = teamOf(t.contract.buyer);
  for (const x of all) if (x.winner !== null) { won[teamOf(x.winner)]++; raw[teamOf(x.winner)] += x.plays.reduce((n, p) => n + points(p.card, trump), 0); }
  const s: Spot = { hands: t.hands.map(h => [...h]), tricks: all.length, before, turn: me, gone: new Set(all.flatMap(x => x.plays.map(p => p.card))), raw, won, trump, locked: t.locked, buyer };
  const opts = lawful(s.hands[me], before, me, { trump, locked: t.locked, ruffOverPartner: true }), total = trump ? 162 : 130;
  const value = (e: End): number => {
    const mine = e.raw[my], half = total / 2, ok = my === buyer ? mine >= half : mine > half;
    return mine + (ok ? 45 : 0) + (e.won[my] === 8 ? 90 : e.won[my] === 0 ? -90 : 0);
  };
  let best = { card: opts[0], v: -Infinity, kaboot: false };
  for (const card of opts) {
    // الورقة الثانية: أجربها كلها وآخذ أحسنها، بلا سهو ثم مع سهو قليل من غيري
    const seconds: (Card | null)[] = s.hands[me].length > 1 ? s.hands[me].filter(c => c !== card) : [null];
    let v = -Infinity, sweep = false;
    for (const second of [null, ...seconds]) {
      const plan: Plan = (_h, o, n) => (n === 0 ? card : n === 1 && second && o.includes(second) ? second : null);
      const runs = [0, 0.12, 0.12].map(x => playout(s, me, plan, x, rng)), x = runs.reduce((n, e, i) => n + value(e) * (i ? 0.25 : 0.5), 0);
      if (x > v) { v = x; sweep = runs.every(e => e.won[my] === 8); }
    }
    if (v > best.v + 1e-9) best = { card, v, kaboot: sweep };
  }
  return { card: best.card, kaboot: best.kaboot };
}

/** أول مخالفة علي يقدر الخصم يثبتها من الأوراق الظاهرة وحدها */
export function provable(v: Pick<View, 'record' | 'contract' | 'exposed' | 'claims' | 'rules'>, me: Seat): Claim | null {
  const claims = [...v.claims];
  for (;;) {
    const c = findClaim({ ...v, me: next(me), hand: [], claims } as unknown as View, 'professional');
    if (!c || c.accused === me) return c;
    claims.push({ by: next(me), claim: c } as View['claims'][number]); // مخالفة خويي: تخطّها وكمّل البحث
  }
}
/** أوراقي التي لو نزلت الآن لصارت علي مخالفة مثبتة. فارغة إذا كنت مكشوفًا من قبل */
export function riskyCards(v: Pick<View, 'record' | 'contract' | 'exposed' | 'claims' | 'rules'>, me: Seat, hand: readonly Card[]): Card[] {
  if (provable(v, me)) return [];
  return hand.filter(card => { const tricks = v.record.tricks.map((t, i, a) => (i === a.length - 1 ? { ...t, plays: [...t.plays, { seat: me, card }] } : t)); return !!provable({ ...v, record: { ...v.record, tricks } }, me); });
}

export interface Bidding { hands: readonly (readonly Card[])[]; deck: readonly Card[]; exposed: Card; dealer: Seat }
/** الأيدي الثمان لو أخذ المكشوفة هذا المقعد */
export function finalHands(b: Bidding, taker: Seat): Card[][] {
  const out = b.hands.map(h => [...h]); if (!b.deck.length) return out; let i = 0;
  for (const p of order(b.dealer)) { const n = p === taker ? 2 : 3; if (p === taker) out[p].push(b.exposed); out[p].push(...b.deck.slice(i, i + n)); i += n; }
  return out;
}
export interface Outlook { /** نسبة نجاح المشتري */ win: number; /** متوسط النقاط لكل فريق */ points: Pair }
export function outlook(hands: Card[][], dealer: Seat, c: { mode: Mode; trump: Suit | null; buyer: Seat }, level: Level = 1, runs = 16, rng: Rng = Math.random): Outlook {
  const projects: Pair = [0, 0], projectRaw: Pair = [0, 0], baloots: Pair = [0, 0], top: Pair = [-1, -1], ord = order(dealer);
  const held = ord.map(s => ({ s, p: bestProjects(hands[s], c.mode) })); for (const { s, p } of held) for (const x of p) top[teamOf(s)] = Math.max(top[teamOf(s)], rankProject(x) * 10 + 4 - ord.indexOf(s));
  const lead = top[0] > top[1] ? 0 : 1;
  for (const { s, p } of held) { if (teamOf(s) === lead) for (const x of p) { projects[lead] += VALUE[c.mode][x.kind]; projectRaw[lead] += RAW[x.kind]; } if (c.trump && (['K', 'Q'] as const).every(r => hands[s].includes(`${r}${c.trump!}`))) baloots[teamOf(s)]++; }
  const spot: Spot = { hands, tricks: 1, before: [], turn: next(dealer), gone: new Set(), raw: [0, 0], won: [0, 0], trump: c.trump, locked: false, buyer: teamOf(c.buyer) }, sum: Pair = [0, 0]; let win = 0;
  for (let i = 0; i < runs; i++) {
    const e = playout(spot, 0, () => null, i ? 0.15 : 0, rng), r = scoreRound({ mode: c.mode, level, buyer: teamOf(c.buyer), doubler: level > 1 ? ((1 - teamOf(c.buyer)) as 0 | 1) : null, raw: e.raw, tricks: e.won, projects, projectRaw, baloots }, DEFAULT_RULES);
    if (r.winner === teamOf(c.buyer)) win++; sum[0] += r.points[0]; sum[1] += r.points[1];
  }
  return { win: win / runs, points: [Math.round(sum[0] / runs), Math.round(sum[1] / runs)] };
}
export type BidAdvice = { call: 'pass' } | ({ call: 'hokm' | 'sun'; suit: Suit | null } & Outlook);
/** يقارن كل شراء ممكن. ينصح بالشراء إذا نجح غالبًا وكسبنا أكثر منهم */
export function adviseBid(b: Bidding, me: Seat, suits: readonly Suit[], rng: Rng = Math.random): BidAdvice {
  const hands = finalHands(b, me), my = teamOf(me); let best: BidAdvice = { call: 'pass' }, gain = 0;
  for (const o of [...suits.map(s => ({ call: 'hokm' as const, suit: s as Suit | null })), { call: 'sun' as const, suit: null }]) {
    const r = outlook(hands, b.dealer, { mode: o.call, trump: o.suit, buyer: me }, 1, 16, rng), g = r.points[my] - r.points[1 - my];
    if (r.win >= 0.6 && g > gain) { gain = g; best = { ...o, ...r }; }
  }
  return best;
}
export type Luck = 'sun' | 'hokm' | 'project';
/** توزيعة عشوائية فعلًا، لكنها الأحسن لهذا المقعد من بين عدة خلطات، فلا تبدو غريبة */
export function luckyDeck(me: Seat, dealer: Seat, want: Luck, tries = 12, shuffle: () => Card[] = shuffledDeck): Card[] {
  let best: Card[] = [], top = -1; const at = order(dealer).indexOf(me);
  for (let i = 0; i < tries; i++) {
    const d = shuffle(), five = [...d.slice(at * 3, at * 3 + 3), ...d.slice(12 + at * 2, 14 + at * 2)], up = d[20], plus = [...five, up];
    const v = want === 'sun' ? sunStrength(plus) : want === 'hokm' ? Math.max(hokmStrength(plus, suitOf(up)), ...SUITS.map(s => hokmStrength(plus, s) - 0.6))
      : Math.max(0, ...bestProjects(five, 'sun').map(p => 2 + rankProject(p))) + plus.filter(c => rankOf(c) === 'A').length / 10;
    if (v > top) { top = v; best = d; }
  }
  return best;
}
/** رص الورق: خانة لكل لاعب من منظور صاحبها (0 أنا، 1 يميني، 2 خويي، 3 يساري)، والخامسة للمكشوفة */
export type Plan4 = Card[][];
export const HELD = 7;
export function cleanPlan(x: unknown): Plan4 {
  const seen = new Set<unknown>();
  return [0, 1, 2, 3, 4].map(i => { const l: unknown = Array.isArray(x) ? x[i] : null; return (Array.isArray(l) ? l.slice(0, 32) : []).filter((c): c is Card => DECK.includes(c as Card) && !seen.has(c) && !!seen.add(c)).slice(0, i === 4 ? 1 : HELD); });
}
/** أول خمس لكل لاعب في يده، والسادسة والسابعة له بعد الشراء أيًا كان المشتري. الباقي عشوائي */
export function stackedDeck(me: Seat, dealer: Seat, plan: Plan4, shuffle: () => Card[] = shuffledDeck): Card[] {
  const P = cleanPlan(plan), used = P.flat(), rest = shuffle().filter(c => !used.includes(c)), out: Card[] = Array(32);
  if (P[4][0]) out[20] = P[4][0];
  // 21 و22 بعد كل ثلاث: داخل نصيب اللاعب سواء اشترى هو أو من قبله أو من بعده
  order(dealer).forEach((s, at) => { const slots = [at * 3, at * 3 + 1, at * 3 + 2, 12 + at * 2, 13 + at * 2, 21 + at * 3, 22 + at * 3]; P[(s - me + 4) % 4].forEach((c, i) => { out[slots[i]] = c; }); });
  for (let i = 0; i < 32; i++) out[i] ??= rest.pop()!;
  return out;
}
