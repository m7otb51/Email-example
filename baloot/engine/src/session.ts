import type { Seat } from './cards.ts';
import type { Rules } from './config.ts';
import { Rejected, apply, newGame } from './game.ts';
import type { Action, GameState, Rejection, SystemAction } from './game.ts';

export interface Command { /** معرّف فريد من العميل لمنع التكرار */ id: string; /** turnId الذي رآه اللاعب */ turnId?: number; action: Action }
export interface LogEntry { seq: number; seat: Seat | 'system'; id: string | null; action: Action | SystemAction; auto?: true }
export type Ack = { ok: true; seq: number; duplicate?: true } | { ok: false; code: Rejection | 'stale' };
/** أوامر مرتبطة بالدور: تُرفض إذا تغيّر الدور قبل وصولها */
const TURN_BOUND = new Set(['bid', 'confirm', 'raise', 'pass', 'state', 'play', 'decide']);

/** سجل أحداث إلحاقي. الحالة كلها قابلة لإعادة البناء منه. */
export class Session {
  readonly dealer: Seat; readonly rules: Partial<Rules>;
  state: GameState; readonly log: LogEntry[] = [];
  private seen = new Map<string, number>();
  constructor(dealer: Seat, rules: Partial<Rules> = {}) { this.dealer = dealer; this.rules = rules; this.state = newGame(dealer, rules); }

  submit(seat: Seat, cmd: Command, auto = false): Ack {
    const key = `${seat}:${cmd.id}`, before = this.seen.get(key);
    if (before !== undefined) return { ok: true, seq: before, duplicate: true };
    if (TURN_BOUND.has(cmd.action?.type) && cmd.turnId !== undefined && cmd.turnId !== this.state.turnId) return { ok: false, code: 'stale' };
    const ack = this.commit(seat, cmd.id, cmd.action, auto);
    if (ack.ok) this.seen.set(key, ack.seq);
    return ack;
  }
  system(action: SystemAction): Ack { return this.commit('system', null, action, false); }
  private commit(seat: Seat | 'system', id: string | null, action: Action | SystemAction, auto: boolean): Ack {
    try { this.state = apply(this.state, seat, action); } catch (e) { if (e instanceof Rejected) return { ok: false, code: e.code }; throw e; }
    const seq = this.log.length;
    this.log.push(structuredClone({ seq, seat, id, action, ...(auto ? { auto: true as const } : {}) }));
    return { ok: true, seq };
  }
  static replay(dealer: Seat, rules: Partial<Rules>, log: readonly LogEntry[]): Session {
    const x = new Session(dealer, rules);
    for (const e of log) {
      const ack = x.commit(e.seat, e.id, e.action, !!e.auto);
      if (!ack.ok) throw new Error(`replay diverged at ${e.seq}: ${ack.code}`);
      if (e.id !== null) x.seen.set(`${e.seat}:${e.id}`, e.seq);
    }
    return x;
  }
}
