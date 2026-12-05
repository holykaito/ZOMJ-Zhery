// Offline progression: Thám hiểm stars, daily/weekly quests, achievements and the offline Phá kết giới.
// Everything lives in the local save; when the Supabase backend arrives, barriers and rankings move there.
import { load, save, type SaveData } from './storage';
import { CARDS, getCard, PRESET_DECKS } from '../data/cards';
import { CHAPTERS, ALL_STAGES, STAR_MILESTONES, stageById } from '../data/explore';
import { LEVELS, type ChestKind } from '../data/config';
import { Rng } from './rng';
import type { MatchResult, World } from '../combat/World';

// ------------------------------------------------------------------ save sections
export interface QuestState { id: string; progress: number; claimed: boolean }
export interface BarrierEntry { id: string; name: string; points: number; level: number; deck: string[]; done: 'win' | 'lose' | null; /** a real player's defence deck */ real?: boolean }
export interface BarrierLog { name: string; win: boolean; delta: number; at: number }
export interface Progress {
  explore: { stars: Record<string, number>; best: Record<string, number>; starChests: number[]; /** chapter id -> star milestones already claimed */ claims?: Record<string, number[]> };
  quests: { day: string; week: string; daily: QuestState[]; weekly: QuestState[]; dailyBonus: boolean; weeklyBonus: boolean };
  ach: Record<string, number>;
  barrier: { points: number; day: string; attempts: number; list: BarrierEntry[]; listWins: number; bonus3: boolean; bonus5: boolean; history: BarrierLog[]; defense: number; wins: number };
}

const dayKey = (t = new Date()) => `${t.getFullYear()}-${t.getMonth() + 1}-${t.getDate()}`;
const weekKey = (t = new Date()) => {
  const d = new Date(t.getFullYear(), t.getMonth(), t.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // back to Monday
  return dayKey(d);
};
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function prog(): Progress {
  const d = load() as SaveData & { progress?: Progress };
  if (!d.progress) {
    d.progress = {
      explore: { stars: {}, best: {}, starChests: [] },
      quests: { day: '', week: '', daily: [], weekly: [], dailyBonus: false, weeklyBonus: false },
      ach: {},
      barrier: { points: 1000, day: '', attempts: 0, list: [], listWins: 0, bonus3: false, bonus5: false, history: [], defense: 0, wins: 0 },
    };
  }
  refreshQuests(d.progress);
  return d.progress;
}

function giveChest(kind: ChestKind, n = 1) {
  const d = load();
  d.chests[kind] = (d.chests[kind] ?? 0) + n;
}

// ------------------------------------------------------------------ quests
export type Metric = 'play' | 'win' | 'spell' | 'totem' | 'cards' | 'stage' | 'barrier' | 'chest';
export interface QuestDef { id: string; text: string; metric: Metric; target: number; gold: number }
export const DAILY: QuestDef[] = [
  { id: 'd_win2', text: 'Thắng 2 trận', metric: 'win', target: 2, gold: 120 },
  { id: 'd_play3', text: 'Đánh 3 trận', metric: 'play', target: 3, gold: 100 },
  { id: 'd_spell10', text: 'Dùng 10 thẻ Phép', metric: 'spell', target: 10, gold: 100 },
  { id: 'd_totem5', text: 'Dùng 5 thẻ Đại linh', metric: 'totem', target: 5, gold: 100 },
  { id: 'd_stage1', text: 'Thắng 1 màn Thám hiểm', metric: 'stage', target: 1, gold: 120 },
  { id: 'd_barrier3', text: 'Phá thắng 3 kết giới', metric: 'barrier', target: 3, gold: 120 },
  { id: 'd_chest1', text: 'Mở 1 rương', metric: 'chest', target: 1, gold: 80 },
  { id: 'd_cards40', text: 'Dùng 40 thẻ', metric: 'cards', target: 40, gold: 120 },
];
export const WEEKLY: QuestDef[] = [
  { id: 'w_win15', text: 'Thắng 15 trận', metric: 'win', target: 15, gold: 500 },
  { id: 'w_play25', text: 'Đánh 25 trận', metric: 'play', target: 25, gold: 400 },
  { id: 'w_stage6', text: 'Thắng 6 màn Thám hiểm', metric: 'stage', target: 6, gold: 500 },
  { id: 'w_barrier15', text: 'Phá thắng 15 kết giới', metric: 'barrier', target: 15, gold: 500 },
  { id: 'w_chest10', text: 'Mở 10 rương', metric: 'chest', target: 10, gold: 400 },
  { id: 'w_spell60', text: 'Dùng 60 thẻ Phép', metric: 'spell', target: 60, gold: 400 },
];
/** every single quest gives a chest: daily bronze, weekly silver */
export const QUEST_CHEST = { daily: 'bronze', weekly: 'silver' } as const;
export const DAILY_BONUS: ChestKind = 'silver';
export const WEEKLY_BONUS: ChestKind = 'diamond';
export const questDef = (id: string) => [...DAILY, ...WEEKLY].find((q) => q.id === id)!;

function pickQuests(pool: QuestDef[], n: number, seed: string): QuestState[] {
  const rng = new Rng(hash(seed));
  const a = pool.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n).map((q) => ({ id: q.id, progress: 0, claimed: false }));
}

function refreshQuests(p: Progress) {
  const q = p.quests, day = dayKey(), week = weekKey();
  if (q.day !== day) { q.day = day; q.daily = pickQuests(DAILY, 4, `d${day}`); q.dailyBonus = false; }
  if (q.week !== week) { q.week = week; q.weekly = pickQuests(WEEKLY, 4, `w${week}`); q.weeklyBonus = false; }
}

export function bump(metric: Metric, n = 1) {
  if (n <= 0) return;
  const p = prog();
  for (const q of [...p.quests.daily, ...p.quests.weekly]) {
    const def = questDef(q.id);
    if (def.metric === metric) q.progress = Math.min(def.target, q.progress + n);
  }
}

export function claimQuest(id: string): boolean {
  const p = prog();
  const q = [...p.quests.daily, ...p.quests.weekly].find((x) => x.id === id);
  if (!q || q.claimed || q.progress < questDef(id).target) return false;
  q.claimed = true;
  giveChest(p.quests.daily.includes(q) ? QUEST_CHEST.daily : QUEST_CHEST.weekly);
  save();
  return true;
}

export function claimQuestBonus(which: 'daily' | 'weekly'): boolean {
  const p = prog();
  const list = which === 'daily' ? p.quests.daily : p.quests.weekly;
  const done = which === 'daily' ? p.quests.dailyBonus : p.quests.weeklyBonus;
  if (done || !list.every((q) => q.claimed)) return false;
  if (which === 'daily') p.quests.dailyBonus = true; else p.quests.weeklyBonus = true;
  giveChest(which === 'daily' ? DAILY_BONUS : WEEKLY_BONUS);
  save();
  return true;
}

export const questsReady = () => {
  const p = prog();
  const all = [...p.quests.daily, ...p.quests.weekly];
  return all.filter((q) => !q.claimed && q.progress >= questDef(q.id).target).length
    + (!p.quests.dailyBonus && p.quests.daily.every((q) => q.claimed) ? 1 : 0)
    + (!p.quests.weeklyBonus && p.quests.weekly.every((q) => q.claimed) ? 1 : 0);
};

// ------------------------------------------------------------------ achievements
export interface AchDef { id: string; text: (n: number) => string; tiers: number[]; chests: ChestKind[]; value: () => number }
const totalStars = () => Object.values(prog().explore.stars).reduce((s, n) => s + n, 0);
const chaptersCleared = () => CHAPTERS.filter((c) => (prog().explore.stars[c.stages[c.stages.length - 1].id] ?? 0) > 0).length;
export const ACHIEVEMENTS: AchDef[] = [
  { id: 'collect', text: (n) => `Sưu tầm ${n} thẻ`, tiers: [25, 50, 75, CARDS.length], chests: ['bronze', 'silver', 'gold', 'diamond'], value: () => CARDS.filter((c) => load().collection[c.id].owned).length },
  { id: 'games', text: (n) => `Đánh ${n} trận`, tiers: [10, 50, 200, 500], chests: ['wood', 'bronze', 'silver', 'gold'], value: () => { const s = load().stats; return s.wins + s.losses + s.draws; } },
  { id: 'wins', text: (n) => `Thắng ${n} trận`, tiers: [10, 50, 150, 400], chests: ['bronze', 'silver', 'gold', 'diamond'], value: () => load().stats.wins },
  { id: 'chests', text: (n) => `Mở ${n} rương`, tiers: [5, 25, 100], chests: ['wood', 'bronze', 'silver'], value: () => load().stats.chestsOpened ?? 0 },
  { id: 'chapters', text: (n) => `Vượt ${n} khu vực Thám hiểm`, tiers: [1, 2, 3, 4], chests: ['silver', 'gold', 'gold', 'diamond'], value: chaptersCleared },
  { id: 'stars', text: (n) => `Đạt ${n} sao Thám hiểm`, tiers: [12, 36, 72, ALL_STAGES.length * 3], chests: ['bronze', 'silver', 'gold', 'diamond'], value: totalStars },
  { id: 'barrier', text: (n) => `Phá thắng ${n} kết giới`, tiers: [10, 50, 200], chests: ['bronze', 'silver', 'gold'], value: () => prog().barrier.wins },
  { id: 'favorite', text: (n) => `Dùng một thẻ ${n} lần`, tiers: [50, 200, 500], chests: ['wood', 'bronze', 'silver'], value: () => Math.max(0, ...Object.values(load().stats.cardUses ?? {})) },
  { id: 'maxlevel', text: (n) => `Có ${n} thẻ đạt cấp ${LEVELS.max}`, tiers: [1, 5, 10], chests: ['gold', 'diamond', 'diamond'], value: () => CARDS.filter((c) => load().collection[c.id].level >= LEVELS.max).length },
];

/** tiers already claimed for an achievement */
export const achClaimed = (id: string) => prog().ach[id] ?? 0;

export function claimAch(id: string): ChestKind | null {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) return null;
  const t = achClaimed(id);
  if (t >= a.tiers.length || a.value() < a.tiers[t]) return null;
  prog().ach[id] = t + 1;
  giveChest(a.chests[t]);
  save();
  return a.chests[t];
}

export const achReady = () => ACHIEVEMENTS.filter((a) => { const t = achClaimed(a.id); return t < a.tiers.length && a.value() >= a.tiers[t]; }).length;

// ------------------------------------------------------------------ Thám hiểm
/** A stage is open when it is the first one or the previous stage has been won. */
export function stageOpen(id: string): boolean {
  const i = ALL_STAGES.findIndex((s) => s.id === id);
  return i === 0 || (prog().explore.stars[ALL_STAGES[i - 1].id] ?? 0) > 0;
}
export const chapterOpen = (ci: number) => ci === 0 || stageOpen(CHAPTERS[ci].stages[0].id);

export interface StageResult { stars: number; newStars: number; firstClear: boolean; chest: ChestKind | null; chests: ChestKind[]; gold: number; time: number }

/** chest for reaching 1 / 2 / 3 stars on a stage (boss stages pay more) */
export const stageStarChests = (st: { boss: boolean }): [ChestKind, ChestKind, ChestKind] => (st.boss ? ['silver', 'gold', 'diamond'] : ['wood', 'bronze', 'silver']);

export function recordStage(id: string, result: MatchResult, world: World): StageResult {
  const p = prog();
  const st = stageById(id)!;
  const win = result.winner === 0;
  const time = Math.round(world.time);
  let third: boolean;
  if (st.star3 === 'kingHp') {
    const k = world.towers(0).find((t) => t.isKing);
    third = !!k && k.hp >= k.maxHp * 0.6;
  } else third = time <= st.fastSecs;
  const stars = win ? 1 + (result.crowns[1] === 0 ? 1 : 0) + (third ? 1 : 0) : 0;
  const old = p.explore.stars[id] ?? 0;
  const firstClear = win && old === 0;
  const out: StageResult = { stars, newStars: Math.max(0, stars - old), firstClear, chest: null, chests: [], gold: 0, time };
  if (win) {
    p.explore.stars[id] = Math.max(old, stars);
    if (!p.explore.best[id] || time < p.explore.best[id]) p.explore.best[id] = time;
    bump('stage');
  }
  // a chest for every star tier reached for the first time (1 / 2 / 3 stars)
  const tiers = stageStarChests(st);
  for (let n = old + 1; n <= stars; n++) { giveChest(tiers[n - 1]); out.chests.push(tiers[n - 1]); }
  out.chest = out.chests[out.chests.length - 1] ?? null;
  if (firstClear) {
    load().gold += st.gold;
    out.gold = st.gold;
  }
  save();
  return out;
}

/** stars earned in one chapter (max 30) */
export const chapterStars = (ci: number) => CHAPTERS[ci].stages.reduce((s, st) => s + (prog().explore.stars[st.id] ?? 0), 0);
export const milestoneClaimed = (ci: number, stars: number) => !!prog().explore.claims?.[String(ci)]?.includes(stars);
export const milestoneReady = (ci: number, stars: number) => chapterStars(ci) >= stars && !milestoneClaimed(ci, stars);
export const exploreReady = () => CHAPTERS.reduce((n, c) => n + STAR_MILESTONES.filter((m) => milestoneReady(c.id, m.stars)).length, 0);

export function claimMilestone(ci: number, stars: number): ChestKind | null {
  const m = STAR_MILESTONES.find((x) => x.stars === stars);
  if (!m || !milestoneReady(ci, stars)) return null;
  const p = prog();
  const claims = (p.explore.claims ??= {});
  (claims[String(ci)] ??= []).push(stars);
  giveChest(m.chest);
  save();
  return m.chest;
}

// ------------------------------------------------------------------ matches (all modes)
/** Quest counters for any finished match. */
export function recordMatchQuests(result: MatchResult, world: World) {
  bump('play');
  if (result.winner === 0) bump('win');
  const uses = world.sides[0].cardUses;
  let spell = 0, totem = 0, all = 0;
  for (const [id, n] of Object.entries(uses)) {
    all += n;
    const t = getCard(id).type;
    if (t === 'spell') spell += n; else if (t === 'totem') totem += n;
  }
  bump('spell', spell);
  bump('totem', totem);
  bump('cards', all);
  save();
}

// ------------------------------------------------------------------ Phá kết giới (offline stand-in)
export const BARRIER = { perDay: 20, listSize: 5, winChest: 'bronze' as ChestKind, loseChest: 'wood' as ChestKind, bonus3: 'silver' as ChestKind, bonus5: 'gold' as ChestKind };
const NAMES = ['Tình Minh', 'Bác Nhã', 'Thần Lạc', 'Bát Bách Tỳ', 'Nguyên Lại Quang', 'Hắc Tình Minh', 'Lại Quang', 'Thanh Cơ', 'Tuyết Quỷ', 'Mộng Liên',
  'Hồng Diệp', 'Sương Nguyệt', 'Phong Ảnh', 'Thiên Hạc', 'Lam Nhi', 'Tử Vân', 'Bạch Lộ', 'Kim Ô', 'Mặc Hà', 'Vân Tịch'];

export function playerAvgLevel() {
  const d = load();
  const deck = d.decks[d.activeDeck].cards;
  return Math.round(deck.reduce((s, id) => s + d.collection[id].level, 0) / deck.length);
}

function newBarrierList(seed: number): BarrierEntry[] {
  const p = prog().barrier;
  const rng = new Rng(seed);
  const base = playerAvgLevel();
  // two weaker, one even, two stronger
  const offs = [-140, -60, 0, 70, 150];
  return offs.map((o, i) => {
    const preset = rng.next() < 0.5;
    let deck: string[];
    if (preset) deck = PRESET_DECKS[Math.floor(rng.next() * PRESET_DECKS.length)].cards.slice();
    else {
      const ids = CARDS.map((c) => c.id);
      deck = [];
      while (deck.length < 10) { const id = ids[Math.floor(rng.next() * ids.length)]; if (!deck.includes(id)) deck.push(id); }
    }
    const lvOff = o < 0 ? -1 : o > 0 ? 1 : 0;
    return {
      id: `${seed}-${i}`, name: `${NAMES[Math.floor(rng.next() * NAMES.length)]} ${100 + Math.floor(rng.next() * 900)}`,
      points: Math.max(0, p.points + o + Math.round((rng.next() - 0.5) * 40)),
      level: Math.max(1, Math.min(LEVELS.max, base + lvOff)), deck, done: null,
    };
  });
}

export function barrierState() {
  const b = prog().barrier;
  const day = dayKey();
  if (b.day !== day) { b.day = day; b.attempts = 0; }
  if (!b.list.length) refreshBarriers();
  return b;
}

/** Swap up to 2 untouched bot barriers for real players' defence decks (fetched from the cloud). Returns true if the list changed. */
export function injectRealOpponents(opps: { uid: string; name: string; points: number; level: number; deck: string[] }[]): boolean {
  const b = prog().barrier;
  const day = dayKey();
  let changed = false;
  const slots = [1, 3].filter((i) => b.list[i] && !b.list[i].done && !b.list[i].real);
  for (const o of opps) {
    if (!slots.length) break;
    const id = `real-${o.uid}-${day}`;
    if (b.list.some((e) => e.id === id)) continue;
    if (o.deck.length !== 10 || o.deck.some((c) => !CARDS.some((x) => x.id === c))) continue;
    b.list[slots.shift()!] = { id, name: o.name, points: o.points, level: Math.max(1, Math.min(LEVELS.max, o.level)), deck: o.deck.slice(), done: null, real: true };
    changed = true;
  }
  if (changed) save();
  return changed;
}

export function refreshBarriers() {
  const b = prog().barrier;
  b.list = newBarrierList(Date.now() % 1e9);
  b.listWins = 0; b.bonus3 = false; b.bonus5 = false;
  save();
}

export interface BarrierOutcome { win: boolean; delta: number; chest: ChestKind; bonus: ChestKind | null }

export function recordBarrier(entryId: string, result: MatchResult): BarrierOutcome | null {
  const b = barrierState();
  const e = b.list.find((x) => x.id === entryId);
  if (!e || e.done) return null;
  const win = result.winner === 0;
  const expect = 1 / (1 + Math.pow(10, (e.points - b.points) / 400));
  const delta = Math.round(32 * ((win ? 1 : 0) - expect));
  b.points = Math.max(0, b.points + delta);
  b.attempts++;
  e.done = win ? 'win' : 'lose';
  const chest = win ? BARRIER.winChest : BARRIER.loseChest;
  giveChest(chest);
  let bonus: ChestKind | null = null;
  if (win) {
    b.wins++;
    b.listWins++;
    bump('barrier');
    if (b.listWins >= 3 && !b.bonus3) { b.bonus3 = true; giveChest(BARRIER.bonus3); bonus = BARRIER.bonus3; }
    if (b.listWins >= 5 && !b.bonus5) { b.bonus5 = true; giveChest(BARRIER.bonus5); bonus = BARRIER.bonus5; }
  }
  b.history.unshift({ name: e.name, win, delta, at: Date.now() });
  b.history.length = Math.min(b.history.length, 30);
  // all five tried: a fresh list
  if (b.list.every((x) => x.done)) { b.list = newBarrierList(Date.now() % 1e9); b.listWins = 0; b.bonus3 = false; b.bonus5 = false; }
  save();
  return { win, delta, chest, bonus };
}
