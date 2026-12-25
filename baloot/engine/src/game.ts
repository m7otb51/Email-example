import { SEATS, isCard, next, other, partner, points, rankOf, suitOf, teamOf } from './cards.ts';
import type { Card, Mode, Rank, Seat, Suit, Team } from './cards.ts';
import { DEFAULT_RULES } from './config.ts';
import type { Rules } from './config.ts';
import { CLAIM_CATEGORIES, balootGenuine, balootSwallowed, categoriesFor, claimKey, judge } from './claims.ts';
import type { Claim, ClaimCategory, PublicRecord, Verdict } from './claims.ts';
import { violationOf, winning } from './play.ts';
import { SAWA_FROM } from './sawa.ts';
import { KINDS, RAW, VALUE, classify, rankProject } from './projects.ts';
import type { Kind } from './projects.ts';
import { matchWinner, scoreQaid, scoreRound } from './scoring.ts';
import type { Level, Pair, ScoreResult } from './scoring.ts';

export type Phase = 'await_deal' | 'bid1' | 'bid2' | 'confirm' | 'doubling' | 'play' | 'compare' | 'last_window' | 'claiming' | 'decision' | 'round_end' | 'match_end';
export type BidCall = 'pass' | 'hokm' | 'sun' | 'ashkal';
export interface Contract { mode: Mode; trump: Suit | null; buyer: Seat; /** من يأخذ المكشوفة */ taker: Seat; ashkal: boolean }

export type Action =
  | { type: 'bid'; call: BidCall; suit?: Suit }
  | { type: 'kawesh' }
  | { type: 'confirm'; mode: Mode }
  | { type: 'raise'; open?: boolean }
  | { type: 'pass' }
  | { type: 'declare'; kind: Kind }
  | { type: 'state'; quad: boolean; top: Rank }
  | { type: 'reveal'; declaration: number; cards: Card[] }
  | { type: 'play'; card: Card; akka?: boolean; baloot?: boolean }
  /** باقي الأكلات لي: يكشف ورقه وينتهي اللعب. لا تتحقق الطاولة منه، والخصم يقيّد إذا كان غلط */
  | { type: 'sawa' }
  /** يكشف كل ما نزل للمدّعي، ويلزمه بعدها تثبيت قيد */
  | { type: 'open_claim' }
  | { type: 'claim'; claim: Claim }
  | { type: 'decide'; choice: 'record' | 'continue' };
/** أوامر السيرفر نفسه، لا تُقبل من لاعب */
export type SystemAction = { type: 'deal'; deck: Card[] } | { type: 'close_window' };

export interface ClaimRecord { by: Seat; claim: Claim; verdict: Verdict; decider: Seat | null; choice?: 'record' | 'continue' }
/** سجل سري: لا يخرج من السيرفر أثناء اللعب */
export interface AuditEntry { category: ClaimCategory; seat: Seat; trick?: number; declaration?: number }

export interface GameState {
  rules: Rules; phase: Phase; round: number; dealer: Seat; scores: Pair; winner: Team | null; turnId: number;
  deck: Card[]; exposed: Card | null; hands: Card[][]; original: Card[][];
  queue: Seat[]; bids: { seat: Seat; round: 1 | 2; call: BidCall; suit?: Suit }[];
  bid: { seat: Seat; call: 'hokm' | 'sun' | 'ashkal'; suit: Suit | null } | null; priority: boolean;
  contract: Contract | null; level: Level; doubler: Seat | null; locked: boolean;
  record: PublicRecord; turn: Seat | null;
  contested: number[]; projectTeam: Team | null; strongest: number | null;
  claims: ClaimRecord[]; resume: Phase | null; claimant: Seat | null; audit: AuditEntry[];
  result: ScoreResult | null; history: { round: number; contract: Contract | null; level: Level; result: ScoreResult | null }[];
}
export type Rejection = 'not_your_turn' | 'wrong_phase' | 'not_your_card' | 'not_available' | 'already_claimed' | 'malformed';
export class Rejected extends Error { readonly code: Rejection; constructor(code: Rejection) { super(code); this.code = code; } }
const deny = (code: Rejection): never => { throw new Rejected(code); };

const emptyRecord = (): PublicRecord => ({ mode: 'sun', trump: null, locked: false, tricks: [], declarations: [] });
export function newGame(dealer: Seat, rules: Partial<Rules> = {}): GameState {
  return {
    rules: { ...DEFAULT_RULES, ...rules }, phase: 'await_deal', round: 1, dealer, scores: [0, 0], winner: null, turnId: 0,
    deck: [], exposed: null, hands: [[], [], [], []], original: [[], [], [], []], queue: [], bids: [], bid: null, priority: false,
    contract: null, level: 1, doubler: null, locked: false, record: emptyRecord(), turn: null, contested: [], projectTeam: null, strongest: null,
    claims: [], resume: null, claimant: null, audit: [], result: null, history: []
  };
}
/** ترتيب الدور من يمين الموزع إلى الموزع */
export const order = (dealer: Seat): Seat[] => { const a = next(dealer), b = next(a), c = next(b); return [a, b, c, dealer]; };
export const ashkalEligible = (s: Pick<GameState, 'dealer' | 'exposed' | 'rules' | 'phase'>, seat: Seat): boolean =>
  order(s.dealer).indexOf(seat) >= 2 && (s.phase === 'bid1' || s.rules.ashkalSecondRound) && (s.rules.ashkalOnAce || rankOf(s.exposed!) !== 'A');
export const kaweshEligible = (five: readonly Card[], exposed: Card, rules: Rules): boolean =>
  five.length === 5 && five.every(c => '789'.includes(rankOf(c))) &&
  (rules.kaweshWithBackedNine || !(five.includes(`9${suitOf(exposed)}` as Card) && five.filter(c => suitOf(c) === suitOf(exposed)).length > 1));
/** آخر أكلة (من 0) يُسمح فيها بكشف المشروع قبل ورقة صاحبه */
export const revealLimit = (s: Pick<GameState, 'strongest'>, declaration: number): number => (declaration === s.strongest ? 1 : 2);

/** دالة نقية: لا تغيّر الحالة الممررة، وترمي Rejected إذا كان الأمر غير ممكن تقنيًا. */
export function apply(prev: GameState, seat: Seat | 'system', a: Action | SystemAction): GameState {
  if (!a || typeof a !== 'object') deny('malformed');
  const s = structuredClone(prev);
  if (seat === 'system') {
    if (a.type === 'deal') deal(s, a.deck);
    else if (a.type === 'close_window') { if (s.phase !== 'last_window') deny('wrong_phase'); finish(s); }
    else deny('malformed');
    return s;
  }
  if (!SEATS.includes(seat)) deny('malformed');
  switch (a.type) {
    case 'bid': bid(s, seat, a.call, a.suit); break;
    case 'kawesh': kawesh(s, seat); break;
    case 'confirm': confirm(s, seat, a.mode); break;
    case 'raise': raise(s, seat, a.open); break;
    case 'pass': passDouble(s, seat); break;
    case 'declare': declare(s, seat, a.kind); break;
    case 'state': stateProject(s, seat, a.quad, a.top); break;
    case 'reveal': reveal(s, seat, a.declaration, a.cards); break;
    case 'play': play(s, seat, a.card, !!a.akka, !!a.baloot); break;
    case 'sawa': sawa(s, seat); break;
    case 'open_claim': openClaim(s, seat); break;
    case 'claim': claim(s, seat, a.claim); break;
    case 'decide': decide(s, seat, a.choice); break;
    default: deny('malformed'); // ومنها أوامر السيرفر إذا أرسلها لاعب
  }
  return s;
}

// ───────── التوزيع
function deal(s: GameState, deck: Card[]): void {
  if (s.phase === 'round_end') s.round++;
  else if (s.phase !== 'await_deal') deny('wrong_phase');
  if (deck.length !== 32 || new Set(deck).size !== 32 || !deck.every(isCard)) deny('malformed');
  s.hands = [[], [], [], []];
  let i = 0;
  for (const n of [3, 2]) for (const p of order(s.dealer)) { s.hands[p].push(...deck.slice(i, i + n)); i += n; }
  s.exposed = deck[i++]; s.deck = deck.slice(i); s.original = [[], [], [], []];
  Object.assign(s, { phase: 'bid1', queue: order(s.dealer), bids: [], bid: null, priority: false, contract: null, level: 1, doubler: null, locked: false,
    record: emptyRecord(), turn: null, contested: [], projectTeam: null, strongest: null, claims: [], resume: null, claimant: null, audit: [], result: null });
  s.turnId++;
}
function redeal(s: GameState, dealer: Seat): void { s.phase = 'await_deal'; s.dealer = dealer; s.queue = []; s.turnId++; }

// ───────── الشراء
function bid(s: GameState, seat: Seat, call: BidCall, suit?: Suit): void {
  if (s.phase !== 'bid1' && s.phase !== 'bid2') deny('wrong_phase');
  if (s.queue[0] !== seat) deny('not_your_turn');
  const second = s.phase === 'bid2', ord = order(s.dealer), up = suitOf(s.exposed!);
  if (!['pass', 'hokm', 'sun', 'ashkal'].includes(call)) deny('malformed');
  if (call === 'hokm') {
    if (s.bid) deny('not_available'); // ما يجي حكم فوق حكم
    if (second && (!suit || !'SHCD'.includes(suit) || suit === up)) deny('malformed');
  }
  // أشكل ممن لا يحق له: يلزمه ويتحول صن عاديًا
  const real = call === 'ashkal' && !ashkalEligible(s, seat) ? 'sun' : call;
  s.bids.push({ seat, round: second ? 2 : 1, call, ...(call === 'hokm' ? { suit: second ? suit : up } : {}) });
  s.queue.shift(); s.turnId++;
  if (real === 'hokm') {
    s.bid = { seat, call: 'hokm', suit: second ? suit! : up };
    if (!second && s.rules.aceFlip && rankOf(s.exposed!) === 'A') s.queue.push(...ord.slice(0, ord.indexOf(seat)));
  } else if (real !== 'pass') {
    s.bid = { seat, call: real, suit: null };
    if (second || s.priority) return settle(s, 'sun');
    s.priority = true; // الأولوية للي قبله في الدور، الأقرب لبداية الدور أولًا
    s.queue = ord.slice(0, ord.indexOf(seat));
  }
  if (s.queue.length) return;
  if (s.bid) { if (s.bid.call === 'hokm') s.phase = 'confirm'; else settle(s, 'sun'); }
  else if (!second) { s.phase = 'bid2'; s.queue = ord; }
  else redeal(s, next(s.dealer));
}
function kawesh(s: GameState, seat: Seat): void {
  if (!['bid1', 'bid2', 'confirm'].includes(s.phase)) deny('wrong_phase');
  if (!kaweshEligible(s.hands[seat], s.exposed!, s.rules)) deny('not_available');
  redeal(s, s.bid ? next(s.dealer) : s.dealer);
}
function confirm(s: GameState, seat: Seat, mode: Mode): void {
  if (s.phase !== 'confirm') deny('wrong_phase');
  if (s.bid!.seat !== seat) deny('not_your_turn');
  if (mode !== 'sun' && mode !== 'hokm') deny('malformed');
  s.turnId++; settle(s, mode);
}
function settle(s: GameState, mode: Mode): void {
  const b = s.bid!, ashkal = b.call === 'ashkal';
  s.contract = { mode, trump: mode === 'hokm' ? b.suit : null, buyer: b.seat, taker: ashkal ? partner(b.seat) : b.seat, ashkal };
  s.phase = 'doubling';
  s.queue = order(s.dealer).filter(p => teamOf(p) !== teamOf(b.seat));
  const them = other(teamOf(b.seat));
  if (mode === 'sun' && s.rules.sunDoubleNeeds100 && !(s.scores[them] < 100 && s.scores[teamOf(b.seat)] >= 100)) dealRest(s);
}

// ───────── الدبل. queue = من يحق له الرد الآن (الخصمان معًا في البداية)
function raise(s: GameState, seat: Seat, open?: boolean): void {
  if (s.phase !== 'doubling') deny('wrong_phase');
  if (!s.queue.includes(seat)) deny('not_your_turn');
  if (s.level === 1) s.doubler = seat;
  s.level = (s.level + 1) as Level; s.turnId++;
  s.locked = s.contract!.mode === 'hokm' && (s.level === 2 || s.level === 4) && !open; // الثري والقهوة مفتوحة دائمًا
  if (s.contract!.mode === 'sun' || s.level === 5) return dealRest(s);
  s.queue = [s.level % 2 === 0 ? s.contract!.buyer : s.doubler!];
}
function passDouble(s: GameState, seat: Seat): void {
  if (s.phase !== 'doubling') deny('wrong_phase');
  if (!s.queue.includes(seat)) deny('not_your_turn');
  s.queue = s.queue.filter(x => x !== seat);
  if (!s.queue.length) { s.turnId++; dealRest(s); }
}
function dealRest(s: GameState): void {
  const c = s.contract!;
  let i = 0;
  for (const p of order(s.dealer)) {
    const n = p === c.taker ? 2 : 3;
    if (p === c.taker) s.hands[p].push(s.exposed!);
    s.hands[p].push(...s.deck.slice(i, i + n)); i += n;
  }
  s.deck = []; s.queue = []; s.original = s.hands.map(h => [...h]);
  s.turn = next(s.dealer); s.phase = 'play';
  s.record = { mode: c.mode, trump: c.trump, locked: s.locked, tricks: [{ lead: s.turn, plays: [], winner: null }], declarations: [] };
}

// ───────── المشاريع
const trickNo = (s: GameState): number => s.record.tricks.length - 1;
const played = (s: GameState, seat: Seat, trick: number): boolean => !!s.record.tricks[trick]?.plays.some(p => p.seat === seat);

function declare(s: GameState, seat: Seat, kind: Kind): void {
  if (s.phase !== 'play' || trickNo(s) !== 0 || played(s, seat, 0)) deny('wrong_phase');
  if (!KINDS.includes(kind)) deny('malformed');
  if ((kind === 'fourhundred' && s.record.mode === 'hokm') || s.record.declarations.filter(d => d.seat === seat).length >= 2) deny('not_available');
  s.record.declarations.push({ seat, kind });
}
function openComparison(s: GameState): void {
  const best = [0, 1].map(t => Math.max(-1, ...s.record.declarations.filter(d => teamOf(d.seat) === t).map(d => KINDS.indexOf(d.kind))));
  if (best[0] < 0 && best[1] < 0) return;
  if (best[0] === best[1]) {
    s.contested = s.record.declarations.flatMap((d, i) => (KINDS.indexOf(d.kind) === best[0] ? [i] : []));
    s.phase = 'compare';
  } else closeComparison(s);
}
/** المشارحة: كل صاحب مشروع متنازع يقول أعلى ورقة عنده بنفسه */
function stateProject(s: GameState, seat: Seat, quad: boolean, top: Rank): void {
  if (s.phase !== 'compare') deny('wrong_phase');
  const d = s.record.declarations[s.contested[0]];
  if (d.seat !== seat) deny('not_your_turn');
  if (typeof quad !== 'boolean' || !isCard(`${top}S`)) deny('malformed');
  d.stated = { quad, top }; s.contested.shift(); s.turnId++;
  if (!s.contested.length) { s.phase = 'play'; closeComparison(s); }
}
function closeComparison(s: GameState): void {
  const ord = order(s.dealer);
  const ranked = s.record.declarations.map((d, i) => ({ i, d, r: rankProject({ kind: d.kind, ...d.stated }) }))
    .sort((x, y) => KINDS.indexOf(y.d.kind) - KINDS.indexOf(x.d.kind) || y.r - x.r || ord.indexOf(x.d.seat) - ord.indexOf(y.d.seat));
  s.strongest = ranked[0].i; s.projectTeam = teamOf(ranked[0].d.seat);
}
/** ما نزّله اللاعب من مشروعه قبل الفرش مكشوف أصلًا، فيُضم وحده إذا كان يكمل المشروع المعلن. ترتيب الأوراق لا يهم */
function completed(s: GameState, seat: Seat, kind: Kind, cards: Card[]): Card[] {
  const fits = (c: Card[]): boolean => classify(c, s.record.mode)?.kind === kind;
  if (fits(cards)) return cards;
  const down = s.record.tricks.flatMap(t => t.plays.filter(p => p.seat === seat && !cards.includes(p.card)).map(p => p.card));
  return [...down.map(c => [...cards, c]), [...cards, ...down]].find(fits) ?? cards;
}
function reveal(s: GameState, seat: Seat, n: number, picked: Card[]): void {
  const d = s.record.declarations[n], t = trickNo(s);
  if (!Number.isInteger(n) || !d || d.seat !== seat || !Array.isArray(picked) || picked.length > 8) deny('malformed');
  if (s.phase !== 'play' || t < 1 || t > revealLimit(s, n) || played(s, seat, t)) deny('wrong_phase');
  if (d.revealed || teamOf(seat) !== s.projectTeam) deny('not_available');
  const cards = completed(s, seat, d.kind, picked);
  if (cards.length < 3 || new Set(cards).size !== cards.length) deny('malformed');
  if (!cards.every(c => s.original[seat].includes(c))) deny('not_your_card'); // تشمل ورقة نزلت في الأكلة الأولى
  d.revealed = [...cards];
}

// ───────── اللعب
function play(s: GameState, seat: Seat, card: Card, akka: boolean, baloot: boolean): void {
  if (s.phase !== 'play') deny('wrong_phase');
  if (s.turn !== seat) deny('not_your_turn');
  if (!s.hands[seat].includes(card)) deny('not_your_card');
  const { trump, mode } = s.record, t = s.record.tricks[trickNo(s)];
  // هذه الشروط عن الوضع العلني فقط، فلا يكشف رفضها شيئًا عن الورق
  if (akka && (mode === 'sun' || t.plays.length > 0 || suitOf(card) === trump)) deny('not_available');
  if (baloot && mode === 'sun') deny('not_available');
  const v = violationOf(s.hands[seat], card, t.plays, seat, { trump, locked: s.locked, ruffOverPartner: s.rules.ruffOverPartner });
  if (v) s.audit.push({ category: v, seat, trick: trickNo(s) }); // يُسجّل بصمت ولا يُمنع
  s.hands[seat] = s.hands[seat].filter(c => c !== card);
  t.plays.push({ seat, card, ...(akka ? { akka } : {}), ...(baloot ? { baloot } : {}) });
  s.turnId++;
  if (t.plays.length < 4) { s.turn = next(seat); return; }
  t.winner = winning(t.plays, trump).seat; s.turn = t.winner;
  if (s.record.tricks.length === 8) { s.phase = 'last_window'; s.turn = null; return; }
  s.record.tricks.push({ lead: t.winner, plays: [], winner: null });
  if (s.record.tricks.length === 2) openComparison(s);
}

export const canSawa = (s: Pick<GameState, 'phase' | 'record' | 'turn'>, seat: Seat): boolean =>
  s.phase === 'play' && s.turn === seat && s.record.tricks.length > SAWA_FROM && !s.record.tricks.at(-1)!.plays.length;
function sawa(s: GameState, seat: Seat): void {
  if (s.phase !== 'play') deny('wrong_phase');
  if (s.turn !== seat) deny('not_your_turn');
  if (!canSawa(s, seat)) deny('not_available');
  const trick = trickNo(s); s.record.sawa = { seat, trick, cards: [...s.hands[seat]] };
  if (judge(s.record, s.original as unknown as Record<Seat, Card[]>, { category: 'false_sawa', accused: seat, trick }, s.rules).valid) s.audit.push({ category: 'false_sawa', seat, trick });
  s.phase = 'last_window'; s.turn = null; s.turnId++;
}

// ───────── القيد
/** هل بقي شيء يمكن القيد عليه؟ حتى لا يُلزَم المدّعي بقيد غير ممكن */
export function canClaim(s: Pick<GameState, 'record' | 'claims'>, seat: Seat): boolean {
  const done = new Set(s.claims.map(r => claimKey(r.claim))), foe = (x: Seat) => teamOf(x) !== teamOf(seat), cats = categoriesFor(s.record.mode);
  const w = s.record.sawa; if (w && foe(w.seat) && !done.has(claimKey({ category: 'false_sawa', accused: w.seat, trick: w.trick }))) return true;
  return s.record.declarations.some((d, declaration) => foe(d.seat) && !done.has(claimKey({ category: 'false_project', accused: d.seat, declaration }))) ||
    s.record.tricks.some((t, trick) => t.plays.some(p => foe(p.seat) && cats.some(category => category !== 'false_project' && !done.has(claimKey({ category, accused: p.seat, trick })))));
}
function openClaim(s: GameState, seat: Seat): void {
  if (!['play', 'compare', 'last_window'].includes(s.phase)) deny('wrong_phase');
  if (!canClaim(s, seat)) deny('not_available');
  s.resume = s.phase; s.phase = 'claiming'; s.claimant = seat; s.turnId++;
}
function claim(s: GameState, seat: Seat, c: Claim): void {
  if (!['play', 'compare', 'last_window', 'claiming'].includes(s.phase)) deny('wrong_phase');
  if (s.phase === 'claiming' && s.claimant !== seat) deny('not_your_turn');
  if (!c || !CLAIM_CATEGORIES.includes(c.category) || !SEATS.includes(c.accused)) deny('malformed');
  if (!Number.isInteger(c.category === 'false_project' ? c.declaration : c.trick)) deny('malformed');
  if (teamOf(c.accused) === teamOf(seat)) deny('not_available');
  if (c.category === 'false_sawa') { if (s.record.sawa?.seat !== c.accused || s.record.sawa.trick !== c.trick) deny('malformed'); }
  else if (c.category === 'false_project' ? s.record.declarations[c.declaration ?? -1]?.seat !== c.accused : !played(s, c.accused, c.trick ?? -1)) deny('malformed');
  if (c.proof !== undefined && !s.record.tricks.some(t => t.plays.some(p => p.seat === c.accused && p.card === c.proof))) deny('malformed');
  if (s.claims.some(r => claimKey(r.claim) === claimKey(c))) deny('already_claimed');
  const verdict = judge(s.record, s.original as unknown as Record<Seat, Card[]>, c, s.rules);
  const decider = verdict.valid ? (verdict.penalty === 'qaid' ? seat : null) : c.accused; // القيد الغلط ينقلب
  s.claims.push({ by: seat, claim: { category: c.category, accused: c.accused, ...(c.category === 'false_project' ? { declaration: c.declaration }     : { trick: c.trick }), ...(c.proof ? { proof: c.proof } : {}) }, verdict, decider });
  const back = s.phase === 'claiming' ? s.resume : s.phase;
  s.claimant = null; s.turnId++;
  if (decider !== null) { s.resume = back; s.phase = 'decision'; } else { s.phase = back!; s.resume = null; }
}
function decide(s: GameState, seat: Seat, choice: 'record' | 'continue'): void {
  if (s.phase !== 'decision') deny('wrong_phase');
  const r = s.claims.at(-1)!;
  if (r.decider !== seat) deny('not_your_turn');
  if (choice !== 'record' && choice !== 'continue') deny('malformed');
  r.choice = choice; s.turnId++;
  if (choice === 'continue') { s.phase = s.resume!; s.resume = null; return; }
  const { projects, baloots } = credits(s);
  close(s, scoreQaid(teamOf(seat), { mode: s.record.mode, level: s.level, projects, baloots }, s.rules));
}

// ───────── الحساب
export function credits(s: GameState): { projects: Pair; projectRaw: Pair; baloots: Pair } {
  const projects: Pair = [0, 0], projectRaw: Pair = [0, 0], baloots: Pair = [0, 0];
  const used = new Set<Card>();
  for (const d of s.record.declarations) {
    if (!d.revealed || classify(d.revealed, s.record.mode)?.kind !== d.kind || d.revealed.some(c => used.has(c))) continue;
    d.revealed.forEach(c => used.add(c));
    projects[teamOf(d.seat)] += VALUE[s.record.mode][d.kind]; projectRaw[teamOf(d.seat)] += RAW[d.kind];
  }
  s.record.tricks.forEach((t, n) => t.plays.forEach(p => {
    if (p.baloot && balootGenuine(s.record, p.seat, n) && !balootSwallowed(s.record, p.seat, s.rules)) baloots[teamOf(p.seat)]++;
  }));
  return { projects, projectRaw, baloots };
}
function finish(s: GameState): void {
  const { trump, mode, tricks } = s.record, raw: Pair = [0, 0], won: Pair = [0, 0], c = s.contract!;
  for (const t of tricks) if (t.winner !== null) { const w = teamOf(t.winner); won[w]++; raw[w] += t.plays.reduce((n, p) => n + points(p.card, trump), 0); }
  const w = s.record.sawa;
  if (w) { const t = teamOf(w.seat); won[t] += 8 - w.trick; raw[t] += s.hands.flat().reduce((n, c) => n + points(c, trump), 0); }
  raw[teamOf(w ? w.seat : tricks[7].winner!)] += 10; // الأرض
  close(s, scoreRound({
    mode, level: s.level, buyer: teamOf(c.buyer), doubler: s.doubler === null ? null : teamOf(s.doubler), raw, tricks: won, ...credits(s),
    reverseEligible: c.buyer === next(s.dealer) && s.original[c.buyer].some(x => rankOf(x) === 'A')
  }, s.rules));
}
function close(s: GameState, r: ScoreResult): void {
  s.result = r; s.scores = [s.scores[0] + r.points[0], s.scores[1] + r.points[1]];
  s.history.push({ round: s.round, contract: s.contract, level: s.level, result: r });
  s.winner = r.wholeMatch ? r.winner : matchWinner(s.scores, s.rules.target);
  s.phase = s.winner === null ? 'round_end' : 'match_end';
  s.turn = null; s.resume = null; s.dealer = next(s.dealer); s.turnId++;
}
