// Vô Tận Dạ Hành: local save (current run, records, rewards already given) and the online ranking calls.
import { load, save } from '../core/storage';
import * as cloud from '../core/cloud';
import { CARDS } from '../data/cards';
import type { ChestKind } from '../data/config';
import { ENDLESS, vnDay, vnWeek } from './config';
import type { RunState } from './controller';

export interface Best { waves: number; time: number; bosses: number; kingHp: number; at: number; ver: string; deckStart: string[]; deckEnd: string[] }
export interface EndlessSave {
  run: RunState | null;
  best: Best | null;
  /** best ranked result of the current VN week */
  weekly: { week: string; best: Best | null };
  /** milestone waves whose first-clear chest was given */
  claimed: number[];
  daily: { day: string; gold: number };
  /** weeks whose ranking reward was claimed */
  weeklyClaimed: string[];
  runs: number;
}

export function endlessSave(): EndlessSave {
  const d = load() as ReturnType<typeof load> & { endless?: EndlessSave };
  d.endless ??= { run: null, best: null, weekly: { week: vnWeek(), best: null }, claimed: [], daily: { day: vnDay(), gold: 0 }, weeklyClaimed: [], runs: 0 };
  const e = d.endless;
  if (e.weekly.week !== vnWeek()) e.weekly = { week: vnWeek(), best: null };
  if (e.daily.day !== vnDay()) e.daily = { day: vnDay(), gold: 0 };
  return e;
}

export const savedRun = () => endlessSave().run;
export function storeRun(r: RunState | null) { endlessSave().run = r; save(); }

export const nextMilestone = (waves: number) => ENDLESS.milestones.find((m) => m.wave > waves) ?? null;

export interface Payout {
  gold: number;
  /** gold the run earned before the daily cap */
  goldRaw: number;
  capped: boolean;
  chests: { wave: number; chest: ChestKind }[];
  record: boolean;
  weeklyRecord: boolean;
}

/** Gold grows with the waves cleared, elites and bosses; nothing is paid for portals or summoned extras. */
export function goldFor(waves: number, elites: number, bosses: number) {
  const R = ENDLESS.reward;
  if (waves <= 0) return 0;
  let g = R.goldBase;
  for (let k = 1; k <= waves; k++) g += R.goldPerWave * (1 + k / 20);
  return Math.round(g + elites * R.goldElite + bosses * R.goldBoss);
}

const better = (a: Best, b: Best | null) => !b || a.waves > b.waves || (a.waves === b.waves && (a.time < b.time || (a.time === b.time && a.kingHp > b.kingHp)));

/** Pay a finished run once: gold (daily cap), first-time milestone chests, records. */
export function settleRun(s: { waves: number; elites: number; bosses: number; time: number; kingHp: number; ranked: boolean; ver: string; deckStart: string[]; deckEnd: string[] }): Payout {
  const e = endlessSave();
  const d = load();
  const raw = goldFor(s.waves, s.elites, s.bosses);
  const room = Math.max(0, ENDLESS.reward.dailyGoldCap - e.daily.gold);
  const gold = Math.min(raw, room);
  e.daily.gold += gold;
  d.gold += gold;
  const chests: Payout['chests'] = [];
  for (const m of ENDLESS.milestones) {
    if (s.waves >= m.wave && !e.claimed.includes(m.wave)) { e.claimed.push(m.wave); d.chests[m.chest] = (d.chests[m.chest] ?? 0) + 1; chests.push({ wave: m.wave, chest: m.chest }); }
  }
  const b: Best = { waves: s.waves, time: s.time, bosses: s.bosses, kingHp: s.kingHp, at: Date.now(), ver: s.ver, deckStart: s.deckStart, deckEnd: s.deckEnd };
  let record = false, weeklyRecord = false;
  if (s.waves > 0) {
    if (better(b, e.best)) { e.best = b; record = true; }
    if (s.ranked && better(b, e.weekly.best)) { e.weekly.best = b; weeklyRecord = true; }
  }
  e.runs++;
  e.run = null;
  save();
  return { gold, goldRaw: raw, capped: gold < raw, chests, record, weeklyRecord };
}

// ------------------------------------------------------------------ online ranking
export interface BoardRow {
  rank: number; user_id: string; name: string; avatar: string | null; waves: number; bosses: number; time: number; king_hp: number; at: string;
  ver: string; deck_start: string[]; deck_end: string[]; history: unknown; blessings: Record<string, number>; awake: Record<string, number>;
}
export type BoardKind = 'week' | 'all';

/** Send a ranked result; the server checks it is plausible (waves vs. time) and keeps the best per account. */
export async function submitRun(s: { id: string; ver: string; seed: number; waves: number; bosses: number; time: number; kingHp: number; deckStart: string[]; deckEnd: string[]; history: unknown; blessings: Record<string, number>; awake: Record<string, number>; ranked: boolean }) {
  if (!ENDLESS.enabled) return 'Vô Tận đang tắt';
  if (!s.ranked) return 'lượt không tính xếp hạng';
  if (s.waves < 1) return 'chưa qua màn nào';
  if (!cloud.isUser()) return 'chưa đăng nhập tài khoản (đang là khách hoặc offline)';
  const known = new Set(CARDS.map((c) => c.id));
  const clean = (a: string[]) => a.filter((id) => known.has(id));
  try {
    await cloud.api('/rest/v1/rpc/endless_submit', {
      method: 'POST',
      body: JSON.stringify({
        p_run: s.id, p_ver: s.ver, p_seed: s.seed, p_waves: s.waves, p_bosses: s.bosses, p_time: Math.max(1, Math.round(s.time)), p_king_hp: Math.round(s.kingHp * 1000),
        p_deck_start: clean(s.deckStart), p_deck_end: clean(s.deckEnd), p_history: s.history, p_blessings: s.blessings, p_awake: s.awake,
      }),
    });
    return true;
  } catch (e) { console.warn('endless_submit failed', e); return e instanceof Error ? e.message : String(e); }
}
export const fetchBoard = (kind: BoardKind): Promise<BoardRow[]> =>
  cloud.api('/rest/v1/rpc/endless_board', { method: 'POST', body: JSON.stringify({ kind, n: 50 }) });
/** claim last week's ranking chest (the server pays each week once) */
export async function claimWeekly(): Promise<{ rank: number; chest: ChestKind; title: boolean } | null> {
  if (!cloud.isUser()) return null;
  try {
    const r = await cloud.api<{ rank: number; chest: ChestKind; title: boolean } | null>('/rest/v1/rpc/endless_weekly_claim', { method: 'POST', body: '{}' });
    if (r && r.chest) { const d = load(); d.chests[r.chest] = (d.chests[r.chest] ?? 0) + 1; endlessSave().weeklyClaimed.push(vnWeek()); save(); return r; }
  } catch { /* offline: try again next time */ }
  return null;
}
