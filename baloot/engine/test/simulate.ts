import { DECK, SEATS, Session, claimKey, decideBot, handBefore, judge, shuffledDeck, teamOf, view, violationOf } from '../src/index.ts';
import type { Action, BotLevel, Card, GameState, Seat } from '../src/index.ts';
import { prng } from './helpers.ts';

export interface Stats { matches: number; rounds: number; wins: [number, number]; claims: number; validClaims: number; violations: number; reasons: Record<string, number>; hokm: number; sun: number; made: number; levels: Record<number, number>; projects: number; baloots: number }
function check(ok: unknown, what: string): asserts ok { if (!ok) throw new Error('invariant: ' + what); }

/** يفحص ثبات الورق وعدم تسرب المخفي بعد كل أمر */
function invariants(s: GameState): void {
  if (s.phase === 'await_deal' || !s.exposed) return;
  const inPlay = [...s.hands.flat(), ...s.record.tricks.flatMap(t => t.plays.map(p => p.card)), ...s.deck, ...(s.original[0].length ? [] : [s.exposed])];
  check(inPlay.length === 32 && new Set(inPlay).size === 32, 'cards conserved');
  for (const me of SEATS) {
    const v = view(s, me), txt = JSON.stringify(v);
    check(!('audit' in v) && !('hands' in v) && !('deck' in v) && !('original' in v), 'private keys');
    const open = new Set<Card>([...v.hand, s.exposed, ...s.record.tricks.flatMap(t => t.plays.map(p => p.card)), ...s.record.declarations.flatMap(d => d.revealed ?? []), ...(s.record.sawa?.cards ?? []), ...s.claims.flatMap(c => c.verdict.evidence)]);
    for (const c of DECK) if (!open.has(c)) check(!txt.includes(`"${c}"`), `leak ${c}`);
  }
}
export function playMatch(levels: BotLevel[], seed: number, reckless = 0, st?: Stats, deep = false): Session {
  const rng = prng(seed), int = (n: number) => Math.floor(rng() * n), x = new Session(int(4) as Seat);
  let id = 0;
  const send = (seat: Seat, action: Action) => { const a = x.submit(seat, { id: String(id++), turnId: x.state.turnId, action }); check(a.ok, `rejected ${JSON.stringify(action)} ${JSON.stringify(a)}`); };
  for (let guard = 0; x.state.phase !== 'match_end'; guard++) {
    check(guard < 20000, 'terminates');
    const s = x.state;
    if (deep) invariants(s);
    if (s.phase === 'await_deal' || s.phase === 'round_end') { x.system({ type: 'deal', deck: shuffledDeck(int) }); continue; }
    let acted = false;
    for (const seat of SEATS) {
      const a = decideBot(view(s, seat), levels[seat], rng);
      if (!a) continue;
      if (a.type === 'play' && rng() < reckless) { a.card = s.hands[seat][int(s.hands[seat].length)]; delete a.akka; delete a.baloot; }
      send(seat, a); acted = true;
      if (a.type === 'claim') {
        const c = x.state.claims.at(-1)!; if (st) { st.claims++; if (c.verdict.valid) st.validClaims++; }
        check(c.verdict.valid, 'bot claims are always provable: ' + claimKey(c.claim));
      }
      break;
    }
    if (!acted) { check(s.phase === 'last_window', 'only the last window idles, got ' + s.phase); x.system({ type: 'close_window' }); }
    const n = x.state;
    if (st && (n.phase === 'round_end' || n.phase === 'match_end')) {
      const r = n.result!; st.rounds++; st.reasons[r.reason] = (st.reasons[r.reason] ?? 0) + 1; st[n.record.mode]++; st.violations += n.audit.length; st.levels[n.level] = (st.levels[n.level] ?? 0) + 1;
      if (r.reason === 'made' || (r.winner === teamOf(n.contract!.buyer))) st.made++;
      st.projects += n.record.declarations.filter(d => d.revealed).length; st.baloots += n.record.tricks.flatMap(t => t.plays).filter(p => p.baloot).length;
      // السجل السري يطابق التحكيم المستقل من الأيدي الأصلية
      const truth = n.record.tricks.flatMap((t, trick) => t.plays.flatMap((p, i) => {
        const v = violationOf(handBefore(n.record, n.original[p.seat], p.seat, trick), p.card, t.plays.slice(0, i), p.seat, { trump: n.record.trump, locked: n.locked, ruffOverPartner: true });
        return v ? [`${v}:${p.seat}:${trick}`] : [];
      }));
      check(JSON.stringify(truth) === JSON.stringify(n.audit.map(a => `${a.category}:${a.seat}:${a.trick}`)), 'audit equals recomputation');
      for (const a of n.audit) check(judge(n.record, n.original as never, { category: a.category, accused: a.seat, trick: a.trick }, n.rules).valid, 'every violation is claimable');
      if (r.reason === 'made') { const base = r.points[0] + r.points[1]; check(base >= (n.record.mode === 'sun' ? 26 : 16), 'hand value'); }
    }
  }
  if (st) { st.matches++; st.wins[x.state.winner!]++; }
  const back = Session.replay(x.dealer, x.rules, x.log);
  check(JSON.stringify(back.state) === JSON.stringify(x.state), 'replay reproduces the match');
  return x;
}
export const stats = (): Stats => ({ matches: 0, rounds: 0, wins: [0, 0], claims: 0, validClaims: 0, violations: 0, reasons: {}, hokm: 0, sun: 0, made: 0, levels: {}, projects: 0, baloots: 0 });

if (import.meta.main ?? process.argv[1]?.endsWith('simulate.ts')) {
  const n = Number(process.argv[2] ?? 300), a = (process.argv[3] ?? 'advanced') as BotLevel, b = (process.argv[4] ?? 'intermediate') as BotLevel, st = stats(), t = performance.now();
  for (let i = 0; i < n; i++) playMatch([a, b, a, b], i + 1, Number(process.argv[5] ?? 0), st);
  console.log(`${a} vs ${b}`, JSON.stringify(st), `${((performance.now() - t) / 1000).toFixed(1)}s`);
}
