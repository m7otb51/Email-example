import type { Card, Seat, Team } from './cards.ts';
import type { GameState, Phase, ClaimRecord } from './game.ts';

/** ما يراه لاعب واحد فقط. يُبنى بالإضافة الصريحة، فلا يتسرب أي حقل جديد في الحالة تلقائيًا. */
export interface View {
  me: Seat; phase: Phase; round: number; dealer: Seat; scores: [number, number]; winner: Team | null; turnId: number;
  hand: Card[]; counts: number[]; exposed: Card | null; rules: GameState['rules'];
  /** من يُنتظر رده، وهو معلوم للجميع على الطاولة */ waiting: Seat[];
  bids: GameState['bids']; bid: GameState['bid']; contract: GameState['contract']; level: GameState['level']; doubler: Seat | null; locked: boolean;
  record: GameState['record']; contested: number[]; projectTeam: Team | null; strongest: number | null;
  claims: ClaimRecord[]; claimant: Seat | null; result: GameState['result']; turn: Seat | null; /** الأيدي المنتهية */ history: GameState['history'];
}
export function waiting(s: GameState): Seat[] {
  switch (s.phase) {
    case 'bid1': case 'bid2': return s.queue.slice(0, 1);
    case 'confirm': return [s.bid!.seat];
    case 'doubling': return [...s.queue];
    case 'play': return [s.turn!];
    case 'compare': return [s.record.declarations[s.contested[0]].seat];
    case 'claiming': return [s.claimant!];
    case 'decision': return [s.claims.at(-1)!.decider!];
    default: return [];
  }
}
export function view(s: GameState, me: Seat): View {
  return structuredClone({
    me, phase: s.phase, round: s.round, dealer: s.dealer, scores: s.scores, winner: s.winner, turnId: s.turnId,
    hand: s.hands[me], counts: s.hands.map(h => h.length), exposed: s.exposed, rules: s.rules, waiting: waiting(s),
    bids: s.bids, bid: s.bid, contract: s.contract, level: s.level, doubler: s.doubler, locked: s.locked,
    record: s.record, contested: s.contested, projectTeam: s.projectTeam, strongest: s.strongest,
    claims: s.claims, claimant: s.claimant, result: s.result, turn: s.turn, history: s.history
  });
}
