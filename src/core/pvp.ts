// Online PvP: matchmaking (supabase/phase3-pvp.sql) + lockstep battle sync over Supabase Realtime broadcast.
// Both devices simulate the SAME World (seed + decks from the server) and only exchange card plays, 2 turns ahead.
import * as cloud from './cloud';
import { CARDS } from '../data/cards';
import type { World } from '../combat/World';
import { pvpBot, type PvpBotStyle } from '../ai/PvpBot';
import type { PvpMissionId, PvpMissionStatus } from './pvpSchedule';

export interface PvpMatch {
  id: string; side: 0 | 1; seed: number; oppName: string; oppLevel: number; myLevel: number;
  decks: [string[], string[]]; lv: [number[], number[]]; plv: [number, number];
  botStyle?: PvpBotStyle;
  startedAt?: number;
}

const levelsOf = (deck: string[], lv: number[]) => {
  const avg = Math.max(1, Math.round(lv.reduce((a, b) => a + b, 0) / Math.max(1, lv.length)));
  const m: Record<string, number> = Object.fromEntries(CARDS.map((c) => [c.id, avg]));
  deck.forEach((id, i) => { m[id] = lv[i]; });
  return m;
};
export const matchLevels = (m: PvpMatch): [Record<string, number>, Record<string, number>] => [levelsOf(m.decks[0], m.lv[0]), levelsOf(m.decks[1], m.lv[1])];

// ------------------------------------------------------------------ matchmaking
export async function poll(deck: string[], lv: number[], level: number, search: string): Promise<PvpMatch | null> {
  const r = await cloud.api('/rest/v1/rpc/pvp_find', { method: 'POST', body: JSON.stringify({ p_deck: deck, p_lv: lv, p_level: level, p_search: search }) });
  if (!r) return null;
  const startedAt = Date.parse(r.started_at);
  if (r.kind === 'ai') {
    const bot = pvpBot(r.seed);
    const avg = Math.max(1, Math.round(lv.reduce((sum, n) => sum + n, 0) / lv.length));
    return { id: r.id, side: 0, seed: r.seed, startedAt, oppName: `AI · ${bot.name}`, botStyle: bot.style, oppLevel: level, myLevel: level,
      decks: [deck, bot.deck], lv: [lv, bot.deck.map(() => avg)], plv: [level, level] };
  }
  return { id: r.id, side: r.side, seed: r.seed, startedAt, oppName: r.opp_name, oppLevel: r.opp_level, myLevel: r.my_level, decks: [r.deck0, r.deck1], lv: [r.lv0, r.lv1], plv: [r.plv0, r.plv1] };
}
export const leave = () => cloud.api('/rest/v1/rpc/pvp_leave', { method: 'POST', body: '{}' }).catch(() => {});
export const report = (id: string, winner: number, reason = ''): Promise<{ settled: boolean; delta?: number; void?: boolean }> =>
  cloud.api('/rest/v1/rpc/pvp_report', { method: 'POST', body: JSON.stringify({ p_match: id, p_winner: winner, p_reason: reason }) });
export const finishAi = (id: string, result: number): Promise<boolean> =>
  cloud.api('/rest/v1/rpc/pvp_finish_ai', { method: 'POST', body: JSON.stringify({ p_match: id, p_result: result }) });
export const missions = (): Promise<PvpMissionStatus> => cloud.api('/rest/v1/rpc/pvp_mission_status', { method: 'POST', body: '{}' });
export const claimMission = (id: PvpMissionId): Promise<boolean> =>
  cloud.api('/rest/v1/rpc/pvp_claim_mission', { method: 'POST', body: JSON.stringify({ p_mission: id }) });
export const myRating = async (): Promise<{ rating: number; games: number; wins: number }> => {
  const r = await cloud.api('/rest/v1/rpc/pvp_me', { method: 'POST', body: '{}' }).catch(() => []);
  return r?.[0] ?? { rating: 1000, games: 0, wins: 0 };
};

// ------------------------------------------------------------------ Realtime (Phoenix channel, JSON v1)
const WS = 'wss://ojossjmstulivbsovmfn.supabase.co/realtime/v1/websocket?apikey=sb_publishable_yte7HxalX-SBN3u_Yu64aw_FDo5GI-C&vsn=1.0.0';
class Chan {
  private ws: WebSocket | null = null;
  private ref = 1;
  private joined = false;
  private hb = 0;
  private closed = false;
  private queue: string[] = [];
  constructor(private topic: string, private onData: (p: any) => void) { this.open(); }
  private raw(o: object) { this.ws?.send(JSON.stringify(o)); }
  private open() {
    if (this.closed) return;
    try { this.ws = new WebSocket(WS); } catch { setTimeout(() => this.open(), 1000); return; }
    const ws = this.ws;
    ws.onopen = () => this.raw({ topic: this.topic, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }, ref: String(this.ref++), join_ref: '1' });
    ws.onmessage = (m) => {
      let d: any; try { d = JSON.parse(m.data); } catch { return; }
      if (d.event === 'phx_reply' && d.payload?.status === 'ok' && !this.joined) { this.joined = true; this.queue.splice(0).forEach((q) => ws.send(q)); }
      else if (d.event === 'broadcast' && d.payload?.event === 'pk') this.onData(d.payload.payload);
    };
    ws.onclose = () => { this.joined = false; clearInterval(this.hb); if (!this.closed) setTimeout(() => this.open(), 800); };
    this.hb = window.setInterval(() => { if (ws.readyState === 1) this.raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(this.ref++) }); }, 20000);
  }
  send(payload: unknown) {
    const s = JSON.stringify({ topic: this.topic, event: 'broadcast', payload: { type: 'broadcast', event: 'pk', payload }, ref: String(this.ref++) });
    if (this.joined && this.ws?.readyState === 1) this.ws.send(s); else { this.queue.push(s); if (this.queue.length > 8) this.queue.shift(); }
  }
  close() { this.closed = true; clearInterval(this.hb); try { this.ws?.close(); } catch { /* ignore */ } }
}

// ------------------------------------------------------------------ lockstep
export type Cmd = [0, number, number, number, string] | [1]; // [0, slot, x, y, cardId] play, [1] surrender
export const TURN = 12;   // ticks per turn (1/60 s each) = 0.2 s
const AHEAD = 2;          // commands run 2 turns after they were issued (0.4 s input delay)
const hashWorld = (w: World) => {
  let h = 2166136261;
  const mix = (n: number) => { h = Math.imul(h ^ (n | 0), 16777619); };
  for (const u of w.units) { mix(u.id); mix(Math.round(u.x * 100)); mix(Math.round(u.y * 100)); mix(Math.round(u.hp)); }
  for (const s of w.sides) { mix(Math.round(s.elixir * 100)); mix(s.crowns); }
  mix(Math.round(w.time * 1000));
  return h >>> 0;
};

export class PvpSync {
  private tick = 0;
  private own = new Map<number, Cmd[]>();
  private opp = new Map<number, Cmd[]>();
  private pending: Cmd[] = [];
  private oppAck = -1;
  private myH = new Map<number, number>();
  private oppH = new Map<number, number>();
  private chan: Chan;
  private timer = 0;
  private lastRecv = performance.now();
  desync = false;
  /** elixir already promised to plays still waiting for their turn */
  pendingCost = 0;
  constructor(private world: World, readonly me: 0 | 1, matchId: string) {
    this.own.set(0, []); this.own.set(1, []);
    this.chan = new Chan(`realtime:pvp-${matchId}`, (p) => this.recv(p));
    this.flush();
    this.timer = window.setInterval(() => this.flush(), 300);
  }
  submit(c: Cmd) { this.pending.push(c); if (c[0] === 0) this.pendingCost += this.world.costOf(this.me, c[4]); }
  /** milliseconds since anything arrived from the opponent */
  silence() { return performance.now() - this.lastRecv; }
  waiting() { return this.tick % TURN === 0 && !this.opp.has(this.tick / TURN); }

  private ack() { let a = -1; while (this.opp.has(a + 1)) a++; return a; }
  private flush() {
    const pk: [number, Cmd[]][] = [];
    for (const [t, c] of this.own) if (t > this.oppAck && pk.length < 16) pk.push([t, c]);
    pk.sort((a, b) => a[0] - b[0]);
    const h = [...this.myH].slice(-4);
    this.chan.send({ s: this.me, a: this.ack(), pk, h });
  }
  private recv(p: any) {
    if (!p || p.s === this.me) return;
    this.lastRecv = performance.now();
    if (typeof p.a === 'number') this.oppAck = Math.max(this.oppAck, p.a);
    for (const [t, c] of p.pk ?? []) if (!this.opp.has(t)) this.opp.set(t, c);
    for (const [t, v] of p.h ?? []) { this.oppH.set(t, v); this.compare(t); }
  }
  private compare(t: number) {
    const a = this.myH.get(t), b = this.oppH.get(t);
    if (a !== undefined && b !== undefined && a !== b) this.desync = true;
  }

  /** Run one 1/60 s tick if the opponent's plays for this turn are here. Returns false when it has to wait. */
  step(dt: number): boolean {
    const w = this.world;
    if (this.tick % TURN === 0) {
      const turn = this.tick / TURN;
      if (!this.opp.has(turn)) return false;
      if (turn % 20 === 0 && turn > 0) { this.myH.set(turn, hashWorld(w)); this.compare(turn); }
      const mine = this.pending.splice(0);
      this.pendingCost = 0;
      this.own.set(turn + AHEAD, mine);
      this.flush();
      const mineNow = this.own.get(turn) ?? [], oppNow = this.opp.get(turn) ?? [];
      const bySide: Cmd[][] = [[], []];
      bySide[this.me] = mineNow; bySide[1 - this.me] = oppNow;
      for (const side of [0, 1] as const) {
        for (const c of bySide[side]) {
          if (c[0] === 1) w.surrender(side);
          else if (w.sides[side].deck.hand[c[1]] === c[4]) w.playCard(side, c[1], c[2], c[3]);
        }
      }
      for (const t of [...this.own.keys()]) if (t < turn - 4) this.own.delete(t);
    }
    w.update(dt);
    this.tick++;
    return true;
  }
  close(delay = 2500) { clearInterval(this.timer); this.flush(); setTimeout(() => this.chan.close(), delay); }
}
