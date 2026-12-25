// @ts-expect-error توفرها بيئة Cloudflare
import { DurableObject } from 'cloudflare:workers';
import { isSecret } from '../../engine/src/index.ts';
import { TIME, Table } from './table.ts';
import type { Message, Saved, Sync } from './table.ts';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', CODE = /^[2-9A-HJKMNP-Z]{8}$/;
function newCode(): string {
  let s = ''; while (s.length < 8) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) s += ALPHABET[b % 31]; } return s;
}
const json = (x: unknown, status = 200): Response => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(req: Request, env: any): Promise<Response> {
    const u = new URL(req.url), origin = req.headers.get('origin');
    if (!u.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    if (origin !== u.origin) return json({ error: 'origin' }, 403);
    const ip = req.headers.get('cf-connecting-ip') ?? '';
    if (u.pathname === '/api/rooms' && req.method === 'POST') {
      if (env.LIMIT && !(await env.LIMIT.limit({ key: `new:${ip}` })).success) return json({ error: 'busy' }, 429);
      for (let i = 0; i < 3; i++) { const code = newCode(); if (await env.ROOM.get(env.ROOM.idFromName(code)).create(code)) return json({ code }); }
      return json({ error: 'busy' }, 503);
    }
    const m = u.pathname.match(/^\/api\/rooms\/([^/]+)$/);
    if (!m || !CODE.test(m[1])) return json({ error: 'gone' }, 404);
    if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'upgrade' }, 426);
    if (env.LIMIT && !(await env.LIMIT.limit({ key: `join:${ip}` })).success) return json({ error: 'busy' }, 429);
    return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(req);
  }
};

/** غرفة واحدة = كائن واحد يحفظ حالتها وسجلها. ينام بين الرسائل ويوقظه المنبه. */
export class Room extends DurableObject {
  table: Table | null = null; alarmAt: number | null = null; rate = new Map<any, { n: number; at: number }>();
  constructor(ctx: any, env: any) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new (globalThis as any).WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const d = await ctx.storage.get('room') as Saved | undefined; this.alarmAt = await ctx.storage.getAlarm();
      if (!d) return;
      this.open(d);
      const live = this.tokens(), now = Date.now(); for (const p of d.players) if (p.goneAt === null && !live.has(p.token)) p.goneAt = now;
    });
  }
  get store(): any { return (this as any).ctx.storage; }
  sockets(): any[] { return (this as any).ctx.getWebSockets(); }
  tokens(except?: any): Set<string> { return new Set(this.sockets().filter(w => w !== except && w.readyState === 1).map(w => w.deserializeAttachment()?.token).filter(Boolean)); }
  open(d: Saved): void { this.table = new Table(d, e => this.broadcast(e), (n, e) => { if (e) this.store.sql.exec('INSERT OR REPLACE INTO log VALUES (?, ?)', n, JSON.stringify(e)); else this.store.sql.exec('DELETE FROM log'); }); }

  async create(code: string): Promise<boolean> {
    if (this.table) return false;
    this.store.sql.exec('CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY, entry TEXT NOT NULL)');
    this.open(Table.fresh(code, Date.now())); await this.save(); return true;
  }
  async save(): Promise<void> {
    const t = this.table!; this.store.put('room', t.d);
    const at = t.due() ?? t.d.touched + TIME.expire;
    if (at !== this.alarmAt) { this.alarmAt = at; this.store.setAlarm(at); }
  }
  broadcast(event: Sync['event']): void { const now = Date.now(); for (const w of this.sockets()) this.push(w, event, now); }
  push(w: any, event: Sync['event'], now: number): void {
    const token = w.deserializeAttachment()?.token; if (!token || !this.table!.player(token)) return;
    try { w.send(JSON.stringify(this.table!.sync(token, event, now))); } catch { /* أُغلق للتو */ }
  }
  async fetch(): Promise<Response> {
    const pair = new (globalThis as any).WebSocketPair(), [client, server] = Object.values(pair) as any[];
    (this as any).ctx.acceptWebSocket(server);
    if (!this.table) { server.send('{"t":"gone"}'); server.close(4004, 'gone'); }
    else if (this.sockets().length > 24) server.close(4008, 'full');
    return new Response(null, { status: 101, webSocket: client } as any);
  }
  async webSocketMessage(w: any, raw: unknown): Promise<void> {
    if (!this.table) return w.close(4004, 'gone');
    const now = Date.now(), r = this.rate.get(w); if (!r || now - r.at > 10_000) this.rate.set(w, { n: 1, at: now }); else if (++r.n > 60) return w.close(4008, 'rate');
    let m: Message; try { if (typeof raw !== 'string' || raw.length > 2048) throw 0; m = JSON.parse(raw); if (!m || typeof m !== 'object') throw 0; } catch { return w.send('{"t":"no","code":"malformed"}'); }
    const t = this.table; let token = w.deserializeAttachment()?.token as string | undefined, no: string | null;
    if (m.t === 'hello') {
      if (token || typeof m.token !== 'string' || !/^[0-9a-f]{32}$/.test(m.token)) no = 'malformed';
      else { token = m.token; w.serializeAttachment({ token }); no = t.join(token, m.name, now); if (no) w.serializeAttachment(null); }
    } else if (!token) no = 'hello';
    else if (m.t === 'cheat') {
      const on = m.pass !== undefined; no = on && !(await isSecret(m.pass)) ? 'secret' : t.cheat(token, on, m.luck, m.stack);
      if (!no) for (const x of this.sockets()) if (x.deserializeAttachment()?.token === token) this.push(x, null, now);
    } else no = t.handle(token, m, now);
    if (no) w.send(JSON.stringify({ t: 'no', code: no }));
    if (m.t === 'leave' && !no) { for (const x of this.sockets()) if (x.deserializeAttachment()?.token === token) x.close(4001, 'left'); }
    await this.save();
  }
  async webSocketClose(w: any): Promise<void> { try { w.close(1000); } catch { /* أُغلق */ } await this.drop(w); }
  async webSocketError(w: any): Promise<void> { await this.drop(w); }
  async drop(w: any): Promise<void> {
    this.rate.delete(w); const token = w.deserializeAttachment()?.token; if (!token || !this.table || this.tokens(w).has(token)) return;
    this.table.gone(token, Date.now()); await this.save();
  }
  async alarm(): Promise<void> {
    this.alarmAt = null; const t = this.table; if (!t) return; const now = Date.now();
    if (t.due() === null && now >= t.d.touched + TIME.expire && !this.sockets().length) { this.table = null; await this.store.deleteAll(); return; }
    if (t.due() === null && now >= t.d.touched + TIME.expire) t.d.touched = now;
    t.tick(now); await this.save();
  }
}
