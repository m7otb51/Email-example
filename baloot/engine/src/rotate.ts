import type { Seat, Team } from './cards.ts';
import type { Action, ClaimRecord } from './game.ts';
import type { Pair, ScoreResult } from './scoring.ts';
import type { View } from './view.ts';

/** يدير الطاولة حتى يكون اللاعب دائمًا المقعد 0 في شاشته: 1 يمينه، 2 خويه، 3 يساره */
export function rotateView(v: View, me: Seat = v.me): View {
  const r = (s: Seat): Seat => ((s - me + 4) % 4) as Seat, rn = (s: Seat | null): Seat | null => (s === null ? null : r(s));
  const t = (x: Team | null): Team | null => (x === null ? null : ((x + me) % 2) as Team), pair = (p: Pair): Pair => (me % 2 ? [p[1], p[0]] : [p[0], p[1]]);
  const contract = (c: View['contract']) => c && { ...c, buyer: r(c.buyer), taker: r(c.taker) };
  const result = (x: ScoreResult | null) => x && { ...x, points: pair(x.points), totals: pair(x.totals), winner: t(x.winner) };
  const claim = (c: ClaimRecord): ClaimRecord => ({ ...c, by: r(c.by), claim: { ...c.claim, accused: r(c.claim.accused) }, decider: rn(c.decider) });
  return {
    ...v, me: r(v.me), dealer: r(v.dealer), scores: pair(v.scores), winner: t(v.winner), counts: [0, 1, 2, 3].map(i => v.counts[(i + me) % 4]), waiting: v.waiting.map(r), turn: rn(v.turn),
    bids: v.bids.map(b => ({ ...b, seat: r(b.seat) })), bid: v.bid && { ...v.bid, seat: r(v.bid.seat) }, contract: contract(v.contract), doubler: rn(v.doubler),
    record: { ...v.record, tricks: v.record.tricks.map(x => ({ lead: r(x.lead), winner: rn(x.winner), plays: x.plays.map(p => ({ ...p, seat: r(p.seat) })) })), declarations: v.record.declarations.map(d => ({ ...d, seat: r(d.seat) })), ...(v.record.sawa ? { sawa: { ...v.record.sawa, seat: r(v.record.sawa.seat) } } : {}) },
    projectTeam: t(v.projectTeam), claims: v.claims.map(claim), claimant: rn(v.claimant), result: result(v.result), history: v.history.map(h => ({ ...h, contract: contract(h.contract), result: result(h.result) }))
  };
}
/** by موجب: من الطاولة إلى شاشة اللاعب استخدم -me، والعكس +me */
export function shiftAction(a: Action, by: number): Action {
  if (a?.type !== 'claim' || !Number.isInteger(a.claim?.accused)) return a;
  return { type: 'claim', claim: { ...a.claim, accused: ((((a.claim.accused + by) % 4) + 4) % 4) as Seat } };
}
