// Online PvP: matchmaking (supabase/phase3-pvp.sql) + lockstep battle sync over Supabase Realtime broadcast.
// Both devices simulate the SAME World (seed + decks from the server) and only exchange card plays, 2 turns ahead.
import * as cloud from './cloud';
import { CARDS } from '../data/cards';
import type { World } from '../combat/World';
import { pvpBot, type PvpBotStyle } from '../ai/PvpBot';
import { AIController } from '../ai/AIController';
import type { PvpMissionId, PvpMissionStatus } from './pvpSchedule';

export interface PvpMatch {
  id: string; side: 0 | 1; seed: number; oppName: string; oppLevel: number; myLevel: number;
  decks: [string[], string[]]; lv: [number[], number[]]; plv: [number, number];
  botStyle?: PvpBotStyle;
  botSkill?: number;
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
/** AI strength 0..1 from the player's PvP points (1000 = 0.14, 1600+ = 1): smarter, faster, higher-level deck */
export const botSkill = (rating: number | null | undefined) => Math.max(0, Math.min(1, ((rating ?? 1000) - 900) / 700));
export async function poll(deck: string[], lv: number[], level: number, search: string, rating?: number | null): Promise<PvpMatch | null> {
  const r = await cloud.api('/rest/v1/rpc/pvp_find', { method: 'POST', body: JSON.stringify({ p_deck: deck, p_lv: lv, p_level: level, p_search: search }) });
  if (!r) return null;
  const startedAt = Date.parse(r.started_at);
  if (r.kind === 'ai') {
    const bot = pvpBot(r.seed);
    const skill = botSkill(rating);
    const avg = Math.max(1, Math.round(lv.reduce((sum, n) => sum + n, 0) / lv.length));
    const botLv = Math.min(12, avg + Math.round(skill * 4)); // stronger deck as the player's points rise
    return { id: r.id, side: 0, seed: r.seed, startedAt, oppName: `AI · ${bot.name}`, botStyle: bot.style, botSkill: skill, oppLevel: level, myLevel: level,
      decks: [deck, bot.deck], lv: [lv, bot.deck.map(() => botLv)], plv: [level, level] };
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
  readonly pl = 0;
  stalledTeam(): 0 | 1 { return (1 - this.me) as 0 | 1; }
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

// ------------------------------------------------------------------ 2v2
export interface Pvp2Match {
  id: string; slot: number; seed: number; startedAt?: number;
  names: string[]; plv: number[]; decks: string[][]; lv: number[][]; human: boolean[];
}
const botAvg = (m: { human: boolean[]; lv: number[][] }) => {
  const a = m.lv.filter((_, i) => m.human[i]).flat();
  return Math.max(1, Math.round(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)));
};
/** Fill bot slots (deterministic from the seed, so every device builds the same bots). */
export function fill2v2(r: { id: string; slot: number; seed: number; names: string[]; plv: number[]; decks: (string[] | null)[]; lv: (number[] | null)[]; human: boolean[]; started_at?: string }): Pvp2Match {
  const humansLv = r.lv.map((l, i) => (r.human[i] ? l! : []));
  const avg = botAvg({ human: r.human, lv: humansLv as number[][] });
  const hp = r.plv.filter((_, i) => r.human[i]);
  const avgPlv = Math.max(1, Math.round(hp.reduce((a, b) => a + b, 0) / Math.max(1, hp.length)));
  const m: Pvp2Match = { id: r.id, slot: r.slot, seed: r.seed, startedAt: r.started_at ? Date.parse(r.started_at) : undefined, names: [], plv: [], decks: [], lv: [], human: r.human };
  for (let i = 0; i < 4; i++) {
    if (r.human[i]) { m.names.push(r.names[i]); m.plv.push(r.plv[i]); m.decks.push(r.decks[i]!); m.lv.push(r.lv[i]!); }
    else { const b = pvpBot(r.seed + 7919 * (i + 1)); m.names.push(`AI · ${b.name}`); m.plv.push(avgPlv); m.decks.push(b.deck); m.lv.push(b.deck.map(() => avg)); }
  }
  return m;
}
export const botStyleOf = (m: Pvp2Match, i: number) => pvpBot(m.seed + 7919 * (i + 1)).style;
export const matchLevels2 = (m: Pvp2Match): Record<string, number>[] => m.decks.map((d, i) => levelsOf(d, m.lv[i]));

export async function poll2(deck: string[], lv: number[], level: number, search: string, partner: string): Promise<Pvp2Match | null> {
  const r = await cloud.api('/rest/v1/rpc/pvp2_find', { method: 'POST', body: JSON.stringify({ p_deck: deck, p_lv: lv, p_level: level, p_search: search, p_partner: partner || null }) });
  if (!r) return null;
  if (r.waiting) return null;
  return fill2v2(r);
}
export interface PlayerFound { name: string; level: number; rating: number; self: boolean; searching: boolean }
export const lookup = (name: string): Promise<PlayerFound | null> =>
  cloud.api('/rest/v1/rpc/pvp2_lookup', { method: 'POST', body: JSON.stringify({ p_name: name }) });
export interface Social {
  incoming: { id: string; from_name: string; level: number }[];
  outgoing: { id: string; to_name: string; status: 'pending' | 'accepted' | 'declined' | 'cancelled' } | null;
  party: { name: string; searching: boolean } | null;
}
export const social = (): Promise<Social | null> => cloud.api('/rest/v1/rpc/pvp2_social', { method: 'POST', body: '{}' });
export const invite = (name: string) => cloud.api('/rest/v1/rpc/pvp2_invite', { method: 'POST', body: JSON.stringify({ p_name: name }) });
export const answer = (id: string, accept: boolean): Promise<{ ok: boolean; accepted?: boolean; name?: string }> =>
  cloud.api('/rest/v1/rpc/pvp2_answer', { method: 'POST', body: JSON.stringify({ p_id: id, p_accept: accept }) });
export const cancelInvite = () => cloud.api('/rest/v1/rpc/pvp2_cancel_invite', { method: 'POST', body: '{}' });
export const leaveParty = () => cloud.api('/rest/v1/rpc/pvp2_leave_party', { method: 'POST', body: '{}' });
export const leave2 = () => cloud.api('/rest/v1/rpc/pvp2_leave', { method: 'POST', body: '{}' }).catch(() => {});
export const report2 = (id: string, winner: number, reason = ''): Promise<{ settled: boolean; delta?: number; solo?: boolean; void?: boolean }> =>
  cloud.api('/rest/v1/rpc/pvp2_report', { method: 'POST', body: JSON.stringify({ p_match: id, p_winner: winner, p_reason: reason }) });

/** Lockstep for up to 4 humans (slot = team*2 + player); bot slots are simulated identically on every device. */
export class Pvp2Sync {
  private tick = 0;
  private own = new Map<number, Cmd[]>();
  private got: Map<number, Cmd[]>[] = [new Map(), new Map(), new Map(), new Map()];
  private pending: Cmd[] = [];
  private acks = [-1, -1, -1, -1];
  private myH = new Map<number, number>();
  private oppH = new Map<number, number>();
  private chan: Chan;
  private timer = 0;
  private last = [0, 0, 0, 0].map(() => performance.now());
  private bots: (AIController | null)[];
  readonly me: 0 | 1;
  readonly pl: number;
  desync = false;
  pendingCost = 0;
  constructor(private world: World, readonly slot: number, matchId: string, private human: boolean[], styles: string[]) {
    this.me = (slot >> 1) as 0 | 1; this.pl = slot & 1;
    this.own.set(0, []); this.own.set(1, []);
    this.bots = human.map((h, i) => (h ? null : new AIController((i >> 1) as 0 | 1, 'normal', () => world.rng.next(), styles[i] as PvpBotStyle)));
    this.chan = new Chan(`realtime:pvp2-${matchId}`, (p) => this.recv(p));
    this.flush();
    this.timer = window.setInterval(() => this.flush(), 300);
  }
  submit(c: Cmd) { this.pending.push(c); if (c[0] === 0) this.pendingCost += this.world.asPlayer(this.me, this.pl, () => this.world.costOf(this.me, c[4])); }
  private others() { return [0, 1, 2, 3].filter((i) => i !== this.slot && this.human[i]); }
  private missing(): number[] { return this.tick % TURN === 0 ? this.others().filter((i) => !this.got[i].has(this.tick / TURN)) : []; }
  waiting() { return this.missing().length > 0; }
  silence() { const now = performance.now(); return Math.max(0, ...this.missing().map((i) => now - this.last[i])); }
  stalledTeam(): 0 | 1 { const now = performance.now(); const m = this.missing().sort((a, b) => now - this.last[b] - (now - this.last[a])); return ((m[0] ?? 0) >> 1) as 0 | 1; }
  private ackOf(i: number) { let a = -1; while (this.got[i].has(a + 1)) a++; return a; }
  private flush() {
    const lo = Math.min(...this.others().map((i) => this.acks[i]), 1e9);
    const pk: [number, Cmd[]][] = [];
    for (const [t, c] of this.own) if (t > lo && pk.length < 16) pk.push([t, c]);
    pk.sort((a, b) => a[0] - b[0]);
    this.chan.send({ s: this.slot, a: [0, 1, 2, 3].map((i) => this.ackOf(i)), pk, h: [...this.myH].slice(-4) });
  }
  private recv(p: any) {
    if (!p || typeof p.s !== 'number' || p.s === this.slot || !this.human[p.s]) return;
    this.last[p.s] = performance.now();
    if (Array.isArray(p.a) && typeof p.a[this.slot] === 'number') this.acks[p.s] = Math.max(this.acks[p.s], p.a[this.slot]);
    for (const [t, c] of p.pk ?? []) if (!this.got[p.s].has(t)) this.got[p.s].set(t, c);
    for (const [t, v] of p.h ?? []) { const a = this.myH.get(t); if (a !== undefined && a !== v) this.desync = true; if (!this.oppH.has(t)) this.oppH.set(t, v); }
  }
  private hash() {
    const w = this.world;
    let h = hashWorld(w);
    const mix = (n: number) => { h = Math.imul(h ^ (n | 0), 16777619); };
    for (const s of w.partner ?? []) mix(Math.round(s.elixir * 100));
    return h >>> 0;
  }
  step(dt: number): boolean {
    const w = this.world;
    if (this.tick % TURN === 0) {
      const turn = this.tick / TURN;
      if (this.missing().length) return false;
      if (turn % 20 === 0 && turn > 0) { const h = this.hash(); this.myH.set(turn, h); const o = this.oppH.get(turn); if (o !== undefined && o !== h) this.desync = true; }
      this.own.set(turn + AHEAD, this.pending.splice(0));
      this.pendingCost = 0;
      this.flush();
      for (let sl = 0; sl < 4; sl++) {
        if (!this.human[sl]) continue;
        const cmds = (sl === this.slot ? this.own.get(turn) : this.got[sl].get(turn)) ?? [];
        const team = (sl >> 1) as 0 | 1;
        for (const c of cmds) {
          if (c[0] === 1) w.surrender(team);
          else w.asPlayer(team, sl & 1, () => { if (w.sides[team].deck.hand[c[1]] === c[4]) w.playCard(team, c[1], c[2], c[3]); });
        }
      }
      for (const t of [...this.own.keys()]) if (t < turn - 4) this.own.delete(t);
    }
    this.bots.forEach((b, i) => { if (b && w.phase !== 'ended') w.asPlayer((i >> 1) as 0 | 1, i & 1, () => b.update(w, dt)); });
    w.update(dt);
    this.tick++;
    return true;
  }
  close(delay = 2500) { clearInterval(this.timer); this.flush(); setTimeout(() => this.chan.close(), delay); }
}
