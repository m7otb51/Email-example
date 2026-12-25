import { cleanPlan, luckyDeck, stackedDeck, SLIP_RATE, SEATS, Session, canClaim, categoriesFor, claimKey, decideBot, findClaim, randomDealer, rotateView, shiftAction, shuffledDeck, teamOf, view, waiting, withSlip } from '../../engine/src/index.ts';
import type { Luck, Action, BotLevel, Claim, GameState, LogEntry, Seat, View } from '../../engine/src/index.ts';

/**
 * جلسة واحدة: من فيها، ومقاعدهم، والصكة. منطق خالص بلا شبكة ولا ساعة، فالوقت يُمرَّر من الخارج.
 * كل مقعد بلا لاعب، أو انقطع صاحبه أو سها عن دوره، يلعب عنه الكمبيوتر بما يراه ذلك المقعد فقط.
 */
export interface Player { token: string; name: string; seat: Seat | null; /** null = متصل */ goneAt: number | null; away: boolean; /** وضع الغش بكلمة السر. لا يصل خبره لأحد غيره */ cheat?: { luck: Luck | null; /** أوراق مرصوصة للتوزيعة الجاية فقط */ stack?: View['hand'][] } }
export interface Saved {
  code: string; players: Player[]; level: BotLevel; slips: boolean;
  dealer: Seat; state: GameState | null; /** عدد أحداث الصكة */ n: number;
  since: number; /** جُربت أوامر الآليين منذ آخر تغيير ولا شيء عندهم */ idle: boolean; ready: Seat[];
  /** من لعب أي مقعد في هذه الصكة: لا يبدّل مقعده فيرى يدًا ثانية */ held: Record<string, Seat>; touched: number;
}
export interface Sync {
  t: 'sync'; code: string; n: number; you: { seat: Seat | null; host: boolean; ready: boolean; away: boolean };
  /** بترتيب الطاولة المطلق */ seats: ({ name: string; online: boolean; you: boolean; free: boolean } | null)[];
  waitingRoom: string[]; host: string | null; level: BotLevel; slips: boolean; playing: boolean;
  /** لصاحب وضع الغش وحده */ spy?: Spy;
  view: View | null; event: { seat: Seat | 'system'; action: Action | { type: 'deal' | 'close_window' } } | null; /** ما بقي من الوقت بالملي ثانية */ left: number | null;
}
export interface Spy { hands: View['hand'][]; original: View['hand'][]; deck: View['hand'] }
export type Message =
  | { t: 'hello'; token: string; name: string } | { t: 'sit'; seat: Seat } | { t: 'cfg'; level?: BotLevel; slips?: boolean } | { t: 'start' } | { t: 'lobby' }
  | { t: 'act'; id: string; turnId: number; action: Action } | { t: 'ready' } | { t: 'here' } | { t: 'leave' }
  | { t: 'cheat'; pass?: string; luck?: Luck | null; stack?: string[][] };
export type Reply = string | null; // رمز الرفض

export const TIME = { grace: 20_000, turn: 60_000, claiming: 90_000, pace: 950, trick: 2_100, reveal: 2_700, deal: 1_200, round: 25_000, window: 10_000, sawa: 20_000, expire: 86_400_000 };
const LEVELS = ['beginner', 'intermediate', 'advanced', 'professional'], MAX_PLAYERS = 12;
export const cleanName = (x: unknown): string => (typeof x === 'string' ? [...x.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, 12).join('') : '');

export class Table {
  d: Saved;
  private session: Session | null = null;
  private emit: (event: Sync['event']) => void; private log: (n: number, e: LogEntry | null) => void;
  constructor(d: Saved, emit: Table['emit'], log: Table['log']) { this.d = d; this.emit = emit; this.log = log; if (d.state) this.attach(d.dealer, d.state); }
  static fresh(code: string, now: number): Saved {
    return { code, players: [], level: 'intermediate', slips: true, dealer: 0, state: null, n: 0, since: now, idle: false, ready: [], held: {}, touched: now };
  }
  private attach(dealer: Seat, state: GameState | null): void { this.session = new Session(dealer); if (state) this.session.state = state; }

  // ───────── الأشخاص
  player = (token: string): Player | undefined => this.d.players.find(p => p.token === token);
  at = (seat: Seat): Player | undefined => this.d.players.find(p => p.seat === seat);
  /** المضيف: أقدم متصل جالس */
  host = (): Player | undefined => this.d.players.find(p => p.goneAt === null && p.seat !== null);
  private free(seat: Seat, now: number): boolean { const p = this.at(seat); return !p || (p.goneAt !== null && now - p.goneAt >= TIME.grace); }
  /** هل يلعب الكمبيوتر عن هذا المقعد الآن؟ */
  auto(seat: Seat, now: number): boolean { const p = this.at(seat); return !p || p.away || (p.goneAt !== null && now - p.goneAt >= TIME.grace); }
  private anyone = (): boolean => this.d.players.some(p => p.goneAt === null && p.seat !== null);

  join(token: string, name: unknown, now: number): Reply {
    const n = cleanName(name); if (!n) return 'name';
    let p = this.player(token);
    if (!p) {
      if (this.d.players.length >= MAX_PLAYERS) this.d.players = this.d.players.filter(x => x.goneAt === null || x.seat !== null);
      if (this.d.players.length >= MAX_PLAYERS) return 'full';
      // الأول يجلس مباشرة، والبقية يختارون: معه أو ضده
      p = { token, name: n, seat: this.d.players.length ? null : 0, goneAt: null, away: false }; this.d.players.push(p);
    }
    const slept = !this.anyone();
    p.name = n; p.goneAt = null; p.away = false; this.d.touched = now;
    if (slept) this.wake(now);
    this.emit(null); return null;
  }
  /** انتهى آخر اتصال لهذا الشخص */
  gone(token: string, now: number): void { const p = this.player(token); if (p && p.goneAt === null) { p.goneAt = now; this.d.touched = now; this.d.idle = false; this.emit(null); } }
  /** الطاولة واقفة ما دام ما فيها أحد. عند الرجوع يبدأ العد من جديد */
  private wake(now: number): void { this.d.since = now; this.d.idle = false; }

  handle(token: string, m: Message, now: number): Reply {
    const p = this.player(token), d = this.d; if (!p) return 'hello';
    d.touched = now;
    if (p.away) { p.away = false; if (m.t === 'here') { this.emit(null); return null; } }
    switch (m.t) {
      case 'here': return null;
      case 'sit': {
        if (!SEATS.includes(m.seat)) return 'malformed';
        if (p.seat === m.seat) return null;
        if (!this.free(m.seat, now)) return 'taken';
        const playing = !!d.state && d.state.phase !== 'match_end';
        if (playing && (p.seat !== null || (d.held[token] ?? m.seat) !== m.seat)) return 'locked';
        const slept = !this.anyone(), old = this.at(m.seat); if (old) old.seat = null;
        p.seat = m.seat; if (playing) d.held[token] = m.seat; if (slept) this.wake(now);
        this.emit(null); return null;
      }
      case 'cfg':
        if (p !== this.host() || d.state) return 'not_host';
        if (m.level && LEVELS.includes(m.level)) d.level = m.level;
        if (typeof m.slips === 'boolean') d.slips = m.slips;
        this.emit(null); return null;
      case 'start':
        if (d.state ? d.state.phase !== 'match_end' || p.seat === null : p !== this.host()) return 'not_host';
        d.dealer = randomDealer(); this.attach(d.dealer, null); d.state = this.session!.state; d.n = 0; d.held = {};
        for (const x of d.players) if (x.seat !== null) d.held[x.token] = x.seat;
        this.log(0, null); this.changed(now); this.system({ type: 'deal', deck: this.deck() }, now); return null;
      case 'lobby':
        if (p.seat === null || d.state?.phase !== 'match_end') return 'not_host';
        d.state = null; this.session = null; d.ready = []; this.emit(null); return null;
      case 'act': {
        if (!this.session || p.seat === null) return 'wrong_phase';
        if (typeof m.id !== 'string' || !m.id || m.id.length > 64 || !Number.isInteger(m.turnId) || !m.action || typeof m.action !== 'object') return 'malformed';
        return this.commit(p.seat, m.id, m.turnId, shiftAction(m.action, p.seat), false, now);
      }
      case 'ready': {
        const ph = d.state?.phase; if (p.seat === null || (ph !== 'round_end' && ph !== 'last_window')) return 'wrong_phase';
        if (!d.ready.includes(p.seat)) d.ready.push(p.seat);
        this.advance(now); if (d.ready.length) this.emit(null); return null;
      }
      case 'leave': d.players = d.players.filter(x => x !== p); d.idle = false; this.emit(null); return null;
      default: return 'malformed';
    }
  }

  /** تحقق السيرفر من كلمة السر قبلها. لا بث: البقية لا يصلهم شيء */
  cheat(token: string, on: boolean, luck: unknown, stack?: unknown): Reply {
    const p = this.player(token); if (!p) return 'hello';
    if (on) p.cheat = { luck: luck === 'sun' || luck === 'hokm' || luck === 'project' ? luck : null, stack: cleanPlan(stack) }; else delete p.cheat;
    return null;
  }
  /** توزيعة عادية، أو محظوظة لمن طلبها. إذا طلبها أكثر من واحد فالحظ لأحدهم */
  private deck(): ReturnType<typeof shuffledDeck> {
    const here = this.d.players.filter(p => p.seat !== null && p.goneAt === null && p.cheat), stacked = here.filter(p => p.cheat!.stack?.flat().length), s = stacked[Math.floor(Math.random() * stacked.length)];
    if (s) { const d = stackedDeck(s.seat!, this.d.state!.dealer, s.cheat!.stack!); for (const p of stacked) p.cheat!.stack = []; return d; }
    const want = here.filter(p => p.cheat!.luck), p = want[Math.floor(Math.random() * want.length)];
    return p ? luckyDeck(p.seat!, this.d.state!.dealer, p.cheat!.luck!) : shuffledDeck();
  }

  // ───────── سير اللعب
  private changed(now: number): void { this.d.state = this.session!.state; this.d.since = now; this.d.idle = false; this.d.ready = []; }
  private commit(seat: Seat, id: string, turnId: number, action: Action, auto: boolean, now: number): Reply {
    const ack = this.session!.submit(seat, { id, turnId, action }, auto);
    if (!ack.ok) return ack.code; if (ack.duplicate) return null;
    const e = this.session!.log.at(-1)!; this.log(++this.d.n, e); this.changed(now); this.emit({ seat, action: e.action as Action }); return null;
  }
  private system(a: { type: 'deal'; deck: ReturnType<typeof shuffledDeck> } | { type: 'close_window' }, now: number): void {
    if (!this.session!.system(a).ok) return;
    this.log(++this.d.n, this.session!.log.at(-1)!); this.changed(now); this.emit({ seat: 'system', action: { type: a.type } });
  }
  /** المتصلون كلهم جاهزون، أو انتهى الوقت */
  private advance(now: number): boolean {
    const s = this.d.state!, all = SEATS.every(x => this.auto(x, now) || this.at(x)!.goneAt !== null || this.d.ready.includes(x));
    if (s.phase === 'round_end' && (all || now >= this.d.since + TIME.round)) { this.system({ type: 'deal', deck: this.deck() }, now); return true; }
    if (s.phase === 'last_window' && ((all && this.d.idle) || now >= this.d.since + this.window())) { this.system({ type: 'close_window' }, now); return true; }
    return false;
  }
  private pace(): number {
    const s = this.d.state!, last = s.record.tricks.at(-1), reveal = this.session!.log.at(-1)?.action.type === 'reveal';
    const swept = s.phase === 'last_window' || (last && !last.plays.length && s.record.tricks.length > 1);
    return reveal ? TIME.reveal : swept ? TIME.trick : TIME.pace;
  }
  /** بعد السوا وقت أطول: الخصم يراجع الورق المكشوف قبل ما يقيّد */
  private window = (): number => (this.d.state!.record.sawa ? TIME.sawa : TIME.window);
  private limit = (): number => (this.d.state!.phase === 'claiming' ? TIME.claiming : TIME.turn);
  /** متى يحين العمل التالي؟ null = لا شيء (في الانتظار، أو ما فيه أحد) */
  due(): number | null {
    const d = this.d, s = d.state; if (!s || !this.anyone() || s.phase === 'match_end') return null;
    if (s.phase === 'await_deal') return d.since + TIME.deal;
    const at: number[] = [];
    if (s.phase === 'round_end') at.push(d.since + TIME.round);
    else {
      if (!d.idle) at.push(d.since + this.pace());
      if (s.phase === 'last_window') at.push(d.since + this.window()); else at.push(d.since + this.limit());
    }
    // من انقطع يستلم عنه الكمبيوتر بعد المهلة
    for (const p of d.players) if (p.seat !== null && p.goneAt !== null && p.goneAt + TIME.grace > d.since) at.push(p.goneAt + TIME.grace);
    return Math.min(...at);
  }
  tick(now: number): void {
    const d = this.d, s = d.state; if (!s || !this.anyone() || s.phase === 'match_end') return;
    if (s.phase === 'await_deal') { if (now >= d.since + TIME.deal) this.system({ type: 'deal', deck: this.deck() }, now); return; }
    // انقضت مهلة منقطع: جرّب الآليين من جديد ولا تُعد الموعد نفسه
    const lapsed = d.players.filter(p => p.seat !== null && p.goneAt !== null && now >= p.goneAt + TIME.grace && p.goneAt + TIME.grace > d.since);
    if (lapsed.length) { d.idle = false; for (const p of lapsed) p.goneAt = Math.min(p.goneAt!, d.since - TIME.grace); this.emit(null); }
    if (this.advance(now) || s.phase === 'round_end') return;
    if (!d.idle && now >= d.since + this.pace()) {
      for (const seat of SEATS) if (this.auto(seat, now) && this.play(seat, now)) return;
      d.idle = true; if (this.advance(now)) return;
    }
    if (s.phase !== 'last_window' && now >= d.since + this.limit()) for (const seat of waiting(s)) {
      const p = this.at(seat); if (p) p.away = true; // سها: الكمبيوتر يكمل عنه حتى يلمس الشاشة
      if (this.play(seat, now)) return;
    }
  }
  private play(seat: Seat, now: number): boolean {
    const v = view(this.session!.state, seat), real = !this.at(seat);
    let a = v.phase === 'claiming' ? (v.claimant === seat ? { type: 'claim' as const, claim: forcedClaim(v) } : null) : decideBot(v, this.d.level);
    if (a && real && this.d.slips) a = withSlip(a, v, SLIP_RATE[this.d.level]);
    return !!a && this.commit(seat, `auto-${this.d.n}`, v.turnId, a, true, now) === null;
  }

  // ───────── ما يصل كل شخص
  sync(token: string, event: Sync['event'], now: number): Sync {
    const d = this.d, me = this.player(token), seat = me?.seat ?? null, host = this.host(), s = this.session?.state ?? null;
    const rel = (x: Seat): Seat => ((x - seat! + 4) % 4) as Seat;
    const mine = !!s && seat !== null && waiting(s).includes(seat) && !this.auto(seat, now);
    return {
      t: 'sync', code: d.code, n: d.n, you: { seat, host: !!me && me === host, ready: seat !== null && d.ready.includes(seat), away: !!me?.away },
      seats: SEATS.map(x => { const p = this.at(x); return p ? { name: p.name, online: p.goneAt === null && !p.away, you: p === me, free: this.free(x, now) } : null; }),
      waitingRoom: d.players.filter(p => p.seat === null && p.goneAt === null).map(p => p.name), host: host?.name ?? null, level: d.level, slips: d.slips, playing: !!s,
      ...(s && seat !== null && me!.cheat ? { spy: { hands: SEATS.map(x => s.hands[(x + seat) % 4]), original: SEATS.map(x => s.original[(x + seat) % 4]), deck: s.deck } } : {}),
      view: s && seat !== null ? rotateView(view(s, seat)) : null,
      event: event && seat !== null ? (event.seat === 'system' ? event : { seat: rel(event.seat), action: shiftAction(event.action as Action, -seat) }) : null,
      left: !s ? null : s.phase === 'last_window' ? Math.max(0, d.since + this.window() - now) : mine ? Math.max(0, d.since + this.limit() - now) : null
    };
  }
}
/** من كشف الورق ثم اختفى يلزمه قيد (U-28): قيد يثبت من الظاهر، وإلا أول قيد ممكن */
export function forcedClaim(v: View): Claim {
  const sure = findClaim(v, 'professional'); if (sure || !canClaim(v, v.me)) return sure!;
  const done = new Set(v.claims.map(c => claimKey(c.claim))), foe = (s: Seat) => teamOf(s) !== teamOf(v.me);
  const all: Claim[] = [
    ...v.record.tricks.flatMap((t, trick) => t.plays.filter(p => foe(p.seat)).flatMap(p => categoriesFor(v.record.mode).filter(c => c !== 'false_project').map(category => ({ category, accused: p.seat, trick })))),
    ...v.record.declarations.flatMap((x, declaration) => (foe(x.seat) ? [{ category: 'false_project' as const, accused: x.seat, declaration }] : []))];
  const w = v.record.sawa; if (w && foe(w.seat)) all.push({ category: 'false_sawa', accused: w.seat, trick: w.trick });
  return all.find(c => !done.has(claimKey(c)))!;
}
