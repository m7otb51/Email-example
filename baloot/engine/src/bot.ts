import { DECK, SEATS, SEQUENCE, SUITS, beats, next, partner, points, rankOf, strength, suitOf, teamOf } from './cards.ts';
import type { Card, Seat, Suit } from './cards.ts';
import { claimKey, judge } from './claims.ts';
import type { Claim, ClaimCategory } from './claims.ts';
import { ashkalEligible, canSawa, kaweshEligible, revealLimit } from './game.ts';
import type { Action } from './game.ts';
import { violationOf, winning } from './play.ts';
import type { Play, PlayContext } from './play.ts';
import { allProjects, rankProject } from './projects.ts';
import type { Project } from './projects.ts';
import { readSignal, smuggle } from './signals.ts';
import type { Signal } from './signals.ts';
import { sureSawa } from './sawa.ts';
import type { View } from './view.ts';

/**
 * اللاعب الآلي. مدخله الوحيد هو View، أي ما يراه لاعب بشري في المقعد نفسه.
 * لا يستورد GameState ولا يصل إلى سجل المخالفات.
 */
export type BotLevel = 'beginner' | 'intermediate' | 'advanced' | 'professional';
export type Rng = () => number;
const pick = <T>(xs: readonly T[], rng: Rng): T => xs[Math.floor(rng() * xs.length)];
const maxBy = <T>(xs: readonly T[], f: (x: T) => number): T => xs.reduce((a, b) => (f(b) > f(a) ? b : a));
const ctxOf = (v: View): PlayContext => ({ trump: v.record.trump, locked: v.locked, ruffOverPartner: v.rules.ruffOverPartner });

export function lawful(hand: readonly Card[], before: readonly Play[], seat: Seat, ctx: PlayContext): Card[] {
  return hand.filter(c => violationOf(hand, c, before, seat, ctx) === null);
}
/** قوة تقديرية لليد (0–10 تقريبًا) على الأوراق المعروفة قبل الشراء */
export function sunStrength(hand: readonly Card[]): number {
  return SUITS.reduce((n, s) => {
    const r = hand.filter(c => suitOf(c) === s).map(rankOf), a = r.includes('A'), t = r.includes('T');
    return n + (a ? 2 : 0) + (t ? (a ? 1.5 : r.length > 1 ? 0.8 : 0.2) : 0) + (a && r.length > 2 ? 0.5 * (r.length - 2) : 0) + (r.includes('K') && r.length > 1 ? 0.3 : 0);
  }, 0);
}
export function hokmStrength(hand: readonly Card[], trump: Suit): number {
  const mine = hand.filter(c => suitOf(c) === trump).map(rankOf);
  const has = (r: string) => mine.includes(r as never);
  let n = (has('J') ? 2.5 : 0) + (has('9') ? (mine.length > 1 ? 1.7 : 0.6) : 0) + (has('A') ? 1 : 0) + mine.length * 0.6 + (has('K') && has('Q') ? 0.6 : 0);
  for (const s of SUITS) if (s !== trump) {
    const r = hand.filter(c => suitOf(c) === s).map(rankOf);
    n += r.includes('A') ? 1.2 : 0;
    if (!r.length && mine.length > 1) n += 0.4;
  }
  return n;
}
/** أفضل مشروعين غير متداخلين */
export function bestProjects(hand: readonly Card[], mode: 'sun' | 'hokm'): Project[] {
  const all = allProjects(hand, mode).sort((a, b) => rankProject(b) - rankProject(a)), out: Project[] = [];
  for (const p of all) if (out.length < 2 && !out.some(o => o.cards.some(c => p.cards.includes(c)))) out.push(p);
  return out;
}
/** اليد الأصلية: ما بقي معه وما نزّله هو */
const myOriginal = (v: View): Card[] => [...v.hand, ...v.record.tricks.flatMap(t => t.plays.filter(p => p.seat === v.me).map(p => p.card))];

/** أوراق معلومة علنًا لكل لاعب: ما نزل، وما انكشف في مشروع، والمكشوفة */
export function knownCards(v: View): Record<Seat, Card[]> {
  const k: Record<Seat, Set<Card>> = { 0: new Set(), 1: new Set(), 2: new Set(), 3: new Set() };
  if (v.contract && v.record.tricks.length) k[v.contract.taker].add(v.exposed!);
  for (const t of v.record.tricks) for (const p of t.plays) k[p.seat].add(p.card);
  for (const d of v.record.declarations) d.revealed?.forEach(c => k[d.seat].add(c));
  v.record.sawa?.cards.forEach(c => k[v.record.sawa!.seat].add(c));
  return { 0: [...k[0]], 1: [...k[1]], 2: [...k[2]], 3: [...k[3]] };
}
/**
 * يكتشف مخالفة مؤكدة من المعلومات العلنية فقط.
 * القطع وعدم التكبير على حكم مفتوح وفتح المقفول تثبت بأي ورقة ظهرت لاحقًا.
 * أما عدم الدق فلا يُطالب به إلا بعد معرفة الأوراق الثمان، وإلا قد تكون المخالفة قطعًا.
 */
export function findClaim(v: View, level: BotLevel): Claim | null {
  if (level === 'beginner' || !v.record.tricks.length) return null;
  const known = knownCards(v), foes = SEATS.filter(s => teamOf(s) !== teamOf(v.me));
  const done = new Set(v.claims.map(c => claimKey(c.claim)));
  const test = (c: Claim): boolean => !done.has(claimKey(c)) && judge(v.record, known, c, v.rules).penalty === 'qaid';
  const w = v.record.sawa;
  if (w && foes.includes(w.seat)) {
    const c: Claim = { category: 'false_sawa', accused: w.seat, trick: w.trick }; // ما أعرف إلا ورقي وورقه المكشوف
    if (!done.has(claimKey(c)) && judge(v.record, { ...known, [v.me]: myOriginal(v) }, c, v.rules).valid) return c;
  }
  for (const accused of foes) {
    const full = known[accused].length === 8;
    const cats: ClaimCategory[] = level === 'intermediate' ? ['revoke'] : ['revoke', 'locked_lead', 'no_raise', ...(full ? ['no_ruff' as const] : [])];
    for (let trick = 0; trick < v.record.tricks.length; trick++) for (const category of cats) {
      const c: Claim = { category, accused, trick };
      if (category === 'no_raise' && !full && v.record.tricks[trick].plays[0] && suitOf(v.record.tricks[trick].plays[0].card) !== v.record.trump) continue;
      if (test(c)) return c;
    }
    if (level !== 'intermediate' && full) for (let declaration = 0; declaration < v.record.declarations.length; declaration++) {
      const c: Claim = { category: 'false_project', accused, declaration };
      if (v.record.declarations[declaration].seat === accused && test(c)) return c;
    }
  }
  return null;
}

/** هل الورقة أكبر ما بقي من نوعها؟ يعتمد على ما نزل وما في يدي */
function isMaster(card: Card, gone: ReadonlySet<Card>, hand: readonly Card[], trump: Suit | null): boolean {
  return DECK.every(c => suitOf(c) !== suitOf(card) || strength(c, trump) <= strength(card, trump) || gone.has(c) || hand.includes(c));
}
/** قرار سريع بقواعد لعب معروفة. يُستخدم مباشرة وفي محاكاة المحترف. */
export function heuristic(hand: readonly Card[], before: readonly Play[], seat: Seat, ctx: PlayContext, gone: ReadonlySet<Card>, buyerTeam: number, signals: readonly Signal[] | null = null): Card {
  const opts = lawful(hand, before, seat, ctx), { trump } = ctx;
  if (opts.length === 1) return opts[0];
  const val = (c: Card) => points(c, trump) + (suitOf(c) === trump ? 6 : 0) + strength(c, trump) / 10;
  const low = (xs: readonly Card[]) => maxBy(xs, c => -val(c));
  const top = (c: Card) => isMaster(c, gone, hand, trump);
  if (!before.length) {
    // برقية خويي: أرجع له فورًا، إلا إذا كان كل ورقي ياكل
    const call = signals?.[partner(seat)].call, back = call ? opts.filter(c => suitOf(c) === call) : [];
    if (back.length && !hand.every(top)) return low(back);
    const trumps = opts.filter(c => suitOf(c) === trump);
    const outstanding = trump ? 8 - [...gone].filter(c => suitOf(c) === trump).length - hand.filter(c => suitOf(c) === trump).length : 0;
    if (outstanding > 0 && seat % 2 === buyerTeam) { const m = trumps.filter(c => isMaster(c, gone, hand, trump)); if (m.length) return maxBy(m, c => strength(c, trump)); }
    const masters = opts.filter(c => suitOf(c) !== trump && isMaster(c, gone, hand, trump));
    if (masters.length) return maxBy(masters, c => points(c, trump));
    const plain = opts.filter(c => suitOf(c) !== trump);
    if (signals && plain.length) {
      // أفتح لخويي اللي يبيه، وأبعد عن اللي يبيه الخصم
      const need = (c: Card) => { const s = suitOf(c); return 4 * signals[partner(seat)].want[s] - 1.5 * Math.max(0, signals[next(seat)].want[s], signals[next(partner(seat))].want[s]) - val(c); };
      return maxBy(plain, need);
    }
    return low(plain.length ? plain : opts);
  }
  const win = winning(before, trump), last = before.length === 3;
  if (win.seat % 2 === seat % 2 && (last || isMaster(win.card, gone, hand, trump))) {
    if (signals && suitOf(opts[0]) !== suitOf(before[0].card)) { const c = smuggle(opts, hand, signals[seat], trump, top); if (c) return c; }
    const feed = opts.filter(c => suitOf(c) !== trump);
    return feed.length ? maxBy(feed, c => points(c, trump) - (rankOf(c) === 'A' ? 5 : 0)) : low(opts);
  }
  const winners = opts.filter(c => beats(c, win.card, trump));
  if (win.seat % 2 !== seat % 2 && winners.length) {
    if (last) return maxBy(winners, c => points(c, trump) - (suitOf(c) === trump ? 3 : 0));
    const sure = winners.filter(c => isMaster(c, gone, hand, trump));
    if (sure.length) return low(sure);
    if (winners.some(c => suitOf(c) === trump)) return low(winners.filter(c => suitOf(c) === trump));
  }
  return low(opts);
}

/** يوزع الأوراق غير المعروفة عشوائيًا بما يوافق ما ظهر على الطاولة */
function sampleWorld(v: View, rng: Rng): Card[][] {
  const known = knownCards(v), gone = new Set(v.record.tricks.flatMap(t => t.plays.map(p => p.card)));
  const hands: Card[][] = SEATS.map(s => (s === v.me ? [...v.hand] : known[s].filter(c => !gone.has(c))));
  const fixed = new Set(hands.flat());
  const voids: Set<Suit>[] = [new Set(), new Set(), new Set(), new Set()];
  for (const t of v.record.tricks) for (const p of t.plays) if (suitOf(p.card) !== suitOf(t.plays[0].card)) voids[p.seat].add(suitOf(t.plays[0].card));
  const pool = DECK.filter(c => !gone.has(c) && !fixed.has(c));
  const signals = SEATS.map(s => readSignal(v.record.tricks, s, v.record.trump));
  // توزيعة تناقض التهريب أقل احتمالًا: من يبي نوعًا غالبًا عنده فيه إكة أو عشرة
  const fits = (h: Card[][]) => SEATS.every(s => s === v.me || SUITS.every(x => signals[s].want[x] < 2 || gone.has(`A${x}`) || h[s].some(c => suitOf(c) === x && 'AT'.includes(rankOf(c)))));
  for (let tries = 0; ; tries++) {
    const h = hands.map(x => [...x]), cards = pool.map(c => [rng(), c] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    // الأنواع الأضيق أولًا حتى لا تنسد التوزيعة
    const strict = tries < 20;
    cards.sort((a, b) => (strict ? voids.filter(x => x.has(suitOf(b))).length - voids.filter(x => x.has(suitOf(a))).length : 0));
    const ok = cards.every(c => {
      const can = SEATS.filter(s => h[s].length < v.counts[s] && !(strict && voids[s].has(suitOf(c))));
      if (!can.length) return false;
      h[pick(can, rng)].push(c); return true;
    });
    if (ok && (tries > 5 || fits(h))) return h;
  }
}
function rollout(v: View, hands: Card[][], first: Card, buyerTeam: number, signals: Signal[]): number {
  const ctx = ctxOf(v), { trump } = ctx, my = teamOf(v.me);
  const gone = new Set(v.record.tricks.flatMap(t => t.plays.map(p => p.card)));
  let before: Play[] = [...v.record.tricks.at(-1)!.plays], seat = v.me, card: Card | null = first, diff = 0;
  let tricks = v.record.tricks.length;
  for (;;) {
    const c: Card = card ?? heuristic(hands[seat], before, seat, ctx, gone, buyerTeam, signals); card = null;
    hands[seat] = hands[seat].filter(x => x !== c); before.push({ seat, card: c }); gone.add(c);
    if (before.length < 4) { seat = next(seat); continue; }
    const w = winning(before, trump).seat;
    diff += (teamOf(w) === my ? 1 : -1) * (before.reduce((n, p) => n + points(p.card, trump), 0) + (tricks === 8 ? 10 : 0));
    if (tricks++ === 8) return diff;
    seat = w; before = [];
  }
}
function chooseCard(v: View, level: BotLevel, rng: Rng): Card {
  const before = v.record.tricks.at(-1)!.plays, ctx = ctxOf(v), opts = lawful(v.hand, before, v.me, ctx);
  if (opts.length === 1) return opts[0];
  if (level === 'beginner') return pick(opts, rng);
  // المتوسط لا يعدّ الورق: يتذكر الأكلة الحالية والتي قبلها فقط
  const seen = level === 'intermediate' ? v.record.tricks.slice(-2) : v.record.tricks;
  const gone = new Set(seen.flatMap(t => t.plays.map(p => p.card))), buyerTeam = teamOf(v.contract!.buyer);
  const signals = SEATS.map(s => readSignal(seen, s, ctx.trump));
  const quick = heuristic(v.hand, before, v.me, ctx, gone, buyerTeam, signals);
  if (level !== 'professional') return quick;
  // المحاكاة لا تقيس قيمة الإشارة، فالتهريب والرد على البرقية بقواعدهما
  const call = signals[partner(v.me)].call;
  if (before.length ? suitOf(quick) !== suitOf(before[0].card) && suitOf(quick) !== ctx.trump && winning(before, ctx.trump).seat === partner(v.me) : call && suitOf(quick) === call) return quick;
  const total = new Map(opts.map(c => [c, 0]));
  for (let i = 0; i < 24; i++) {
    const world = sampleWorld(v, rng);
    for (const c of opts) total.set(c, total.get(c)! + rollout(v, world.map(h => [...h]), c, buyerTeam, signals));
  }
  return maxBy(opts, c => total.get(c)!);
}

/** يعيد الأمر التالي، أو null إذا لم يكن على هذا المقعد شيء */
export function decideBot(v: View, level: BotLevel, rng: Rng = Math.random): Action | null {
  if (v.phase === 'play' || v.phase === 'last_window') {
    const c = findClaim(v, level);
    if (c) return { type: 'claim', claim: c };
  }
  if (!v.waiting.includes(v.me)) return null;
  const noise = level === 'beginner' ? (rng() - 0.5) * 2 : level === 'intermediate' ? (rng() - 0.5) * 0.8 : 0;
  switch (v.phase) {
    case 'bid1': case 'bid2': {
      if (kaweshEligible(v.hand, v.exposed!, v.rules)) return { type: 'kawesh' };
      const up = v.exposed!, plus = [...v.hand, up];
      const canAshkal = ashkalEligible(v, v.me);
      if (sunStrength(plus) + noise >= 5.2) return { type: 'bid', call: 'sun' };
      if (canAshkal && sunStrength(v.hand) + noise >= 4.6 && v.bid?.seat !== v.me) return { type: 'bid', call: 'ashkal' };
      if (!v.bid) {
        if (v.phase === 'bid1') { if (hokmStrength(plus, suitOf(up)) + noise >= 5.3) return { type: 'bid', call: 'hokm' }; }
        else {
          const s = maxBy(SUITS.filter(x => x !== suitOf(up)), x => hokmStrength(plus, x));
          if (hokmStrength(plus, s) + noise >= 5) return { type: 'bid', call: 'hokm', suit: s };
        }
      }
      return { type: 'bid', call: 'pass' };
    }
    case 'confirm': return { type: 'confirm', mode: sunStrength([...v.hand, v.exposed!]) >= 5.2 ? 'sun' : 'hokm' };
    case 'doubling': {
      const c = v.contract!, h = v.me === c.taker ? [...v.hand, v.exposed!] : v.hand;
      const power = c.mode === 'sun' ? sunStrength(h) : hokmStrength(h, c.trump!);
      return power + noise >= (c.mode === 'sun' ? 5 : 4.6) + (v.level - 1) * 1.1 ? { type: 'raise' } : { type: 'pass' };
    }
    case 'compare': {
      const mine = v.record.declarations.flatMap((d, i) => (d.seat === v.me ? [i] : []));
      const p = bestProjects(myOriginal(v), v.record.mode)[mine.indexOf(v.contested[0])];
      return p ? { type: 'state', quad: p.quad, top: p.top } : { type: 'state', quad: false, top: '9' };
    }
    case 'decision': return { type: 'decide', choice: 'record' };
    case 'play': {
      const t = v.record.tricks.length - 1, mine = v.record.declarations.flatMap((d, i) => (d.seat === v.me ? [i] : []));
      if (t === 0) {
        const p = bestProjects(v.hand, v.record.mode)[mine.length];
        if (p) return { type: 'declare', kind: p.kind };
      } else if (t < 3 && v.projectTeam === teamOf(v.me)) {
        const best = bestProjects(myOriginal(v), v.record.mode);
        const i = mine.find(n => !v.record.declarations[n].revealed && t <= revealLimit(v, n) && best[mine.indexOf(n)]);
        if (i !== undefined) return { type: 'reveal', declaration: i, cards: best[mine.indexOf(i)].cards };
      }
      if (level !== 'beginner' && v.hand.length > 1 && canSawa(v, v.me)) {
        const tr = v.record.trump, had = myOriginal(v), gone = new Set(v.record.tricks.flatMap(x => x.plays.map(p => p.card)));
        // البلوت يحتاج تنزيل الورقتين، فلا يستعجل السوا قبله
        const baloot = !!tr && had.includes(`K${tr}`) && had.includes(`Q${tr}`) && (v.hand.includes(`K${tr}`) || v.hand.includes(`Q${tr}`));
        if (!baloot && sureSawa(v.hand, DECK.filter(c => !gone.has(c) && !v.hand.includes(c)), tr, v.locked)) return { type: 'sawa' };
      }
      const card = chooseCard(v, level, rng), { trump } = v.record;
      const a: Action = { type: 'play', card };
      if (trump) {
        const gone = new Set(v.record.tricks.slice(0, -1).flatMap(x => x.plays.map(p => p.card)));
        const leading = v.record.tricks[t].plays.length === 0;
        // ما يُعلن إيكة إلا إذا نزل كل ما فوقها فعلًا
        if (leading && level !== 'beginner' && suitOf(card) !== trump && rankOf(card) !== 'A' &&
          SEQUENCE.every(r => strength(`${r}${suitOf(card)}`, null) <= strength(card, null) || gone.has(`${r}${suitOf(card)}`))) a.akka = true;
        const mate = card === `K${trump}` ? `Q${trump}` : card === `Q${trump}` ? `K${trump}` : null;
        const swallowed = v.record.declarations.some(d => d.seat === v.me && d.kind === 'hundred' && d.revealed?.includes(card) && d.revealed.includes(mate as Card));
        if (mate && !swallowed && myOriginal(v).includes(mate as Card) && !v.hand.includes(mate as Card)) a.baloot = true;
      }
      return a;
    }
    default: return null;
  }
}

/** نسبة السهو في كل ورقة. اللاعب الآلي لا يعلم أنه سها، ولا يتعمد المخالفة. */
export const SLIP_RATE: Record<BotLevel, number> = { beginner: 0.06, intermediate: 0.035, advanced: 0.018, professional: 0.008 };
export function withSlip(a: Action, v: View, rate: number, rng: Rng = Math.random): Action {
  // سها وظن أن الباقي له، ومعه فعلًا أكثره
  if (a.type === 'play' && v.hand.length > 1 && v.hand.length < 5 && canSawa(v, v.me) && rng() < rate) return { type: 'sawa' };
  return a.type === 'play' && v.hand.length > 1 && rng() < rate ? { type: 'play', card: pick(v.hand, rng) } : a;
}
