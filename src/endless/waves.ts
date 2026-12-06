// Vô Tận Dạ Hành: wave generator. Pure and seeded: the same (seed, wave number) always gives the same plan,
// which is what lets a saved run resume with "the same summon plan".
import { CARDS, getCard } from '../data/cards';
import type { CardDef } from '../data/types';
import { cardRoles, type RoleId } from '../cards/Roles';
import { Rng } from '../core/rng';
import { ENDLESS, atkMul, budgetMul, hpMul, isBossWave, isEliteWave, stageOf } from './config';

export type ThemeId =
  | 'tienphong' | 'vienkich' | 'bayden' | 'congthanh' | 'tinhanh' | 'khongkich' | 'linhtran' | 'gongkim' | 'bachquy' | 'boss'
  | 'trieuhoi' | 'khongche' | 'hoiphuc' | 'chongchiu' | 'nove' | 'quymon' | 'thanhtri' | 'sinhsoi' | 'hovuong';

export interface Theme { id: ThemeId; name: string; desc: string }
export const THEMES: Record<ThemeId, Theme> = {
  tienphong: { id: 'tienphong', name: 'Tiên Phong', desc: 'Thức Thần cận chiến' },
  vienkich: { id: 'vienkich', name: 'Viễn Kích', desc: 'Thức Thần tầm xa' },
  bayden: { id: 'bayden', name: 'Bầy Đàn', desc: 'Nhiều đơn vị cost thấp' },
  congthanh: { id: 'congthanh', name: 'Công Thành', desc: 'Thức Thần chuyên đánh công trình' },
  tinhanh: { id: 'tinhanh', name: 'Tinh Anh', desc: 'Tinh Anh và đội hình hộ tống' },
  khongkich: { id: 'khongkich', name: 'Không Kích', desc: 'Đơn vị trên không' },
  linhtran: { id: 'linhtran', name: 'Linh Trận', desc: 'Chống chịu, hồi phục và Đại Linh' },
  gongkim: { id: 'gongkim', name: 'Gọng Kìm', desc: 'Tấn công đồng thời hai cánh' },
  bachquy: { id: 'bachquy', name: 'Bách Quỷ', desc: 'Đội hình hỗn hợp' },
  boss: { id: 'boss', name: 'Boss', desc: 'Boss, hộ tống và công trình hỗ trợ' },
  trieuhoi: { id: 'trieuhoi', name: 'Triệu Hồi', desc: 'Đơn vị biết triệu hồi' },
  khongche: { id: 'khongche', name: 'Khống Chế', desc: 'Làm chậm, choáng, khống chế' },
  hoiphuc: { id: 'hoiphuc', name: 'Hồi Phục', desc: 'Đội hình bền bỉ' },
  chongchiu: { id: 'chongchiu', name: 'Chống Chịu', desc: 'Nhiều Thức Thần HP cao' },
  nove: { id: 'nove', name: 'Nổ Vùng', desc: 'Sát thương diện rộng' },
  quymon: { id: 'quymon', name: 'Quỷ Môn', desc: 'Cổng Quỷ Môn triệu hồi nhanh hơn 25%' },
  thanhtri: { id: 'thanhtri', name: 'Thành Trì', desc: 'Nhiều Đại Linh phòng thủ' },
  sinhsoi: { id: 'sinhsoi', name: 'Sinh Sôi', desc: 'Đơn vị và Đại Linh biết triệu hồi' },
  hovuong: { id: 'hovuong', name: 'Hộ Vương', desc: 'Tinh Anh được Đại Linh bảo vệ' },
};

/** the first ten waves are fixed (design doc, section 8) */
const FIRST_TEN: ThemeId[][] = [
  ['tienphong'], ['vienkich'], ['bayden'], ['congthanh'], ['tinhanh'], ['khongkich'], ['linhtran'], ['gongkim'], ['bachquy'], ['boss'],
];
const TEMPLATES: ThemeId[] = ['tienphong', 'vienkich', 'bayden', 'congthanh', 'khongkich', 'linhtran', 'gongkim', 'trieuhoi', 'khongche', 'hoiphuc', 'chongchiu', 'nove', 'quymon', 'thanhtri', 'sinhsoi', 'hovuong', 'bachquy'];

const themeCache = new Map<number, ThemeId[][]>();
/** themes of waves 1..n (waves 11+ drawn from the templates: never the same primary theme more than twice in a row) */
export function themesUpTo(seed: number, n: number): ThemeId[][] {
  let list = themeCache.get(seed);
  if (!list) { list = FIRST_TEN.map((t) => t.slice()); themeCache.set(seed, list); if (themeCache.size > 8) themeCache.delete(themeCache.keys().next().value!); }
  while (list.length < n) {
    const w = list.length + 1;
    const rng = new Rng(((seed ^ 0x9e3779b1) + Math.imul(w, 2654435761)) >>> 0); // one stream per wave: same result however it is reached
    const prev = list[list.length - 1][0], prev2 = list[list.length - 2]?.[0];
    let pick: ThemeId = rng.pick(TEMPLATES);
    for (let tries = 0; tries < 8 && pick === prev && pick === prev2; tries++) pick = rng.pick(TEMPLATES);
    const out: ThemeId[] = [pick];
    const multi = w > 50 ? 0.7 : w > 20 ? 0.4 : 0.15;
    if (rng.chance(multi)) { const b = rng.pick(TEMPLATES.filter((t) => t !== pick)); out.push(b); }
    if (isBossWave(w)) list.push(['boss']);
    else if (isEliteWave(w)) list.push([out[0], 'tinhanh']);
    else list.push(out);
  }
  return list.slice(0, n);
}
export const waveThemes = (seed: number, n: number) => themesUpTo(seed, n)[n - 1];

// ------------------------------------------------------------------ boss list (design doc section 13)
export interface BossDef { id: string; name: string; card: string; struct?: { name: string; donor: string }; blurb: string }
export const BOSSES: BossDef[] = [
  { id: 'tieuloc', name: 'Tiểu Lộc Nam', card: 'tieuloc', blurb: 'Định kỳ triệu hồi thuộc hạ.' },
  { id: 'tuuthon', name: 'Tửu Thôn Đồng Tử', card: 'tuuthon', struct: { name: 'Tửu Đàn', donor: 'khongtuoc' }, blurb: 'Tăng ATK khi HP giảm, dựng Tửu Đàn tăng 20% ATK.' },
  { id: 'hoangxuyen', name: 'Hoang Xuyên Chi Chủ', card: 'hoangxuyen', struct: { name: 'Thủy Trụ', donor: 'hacbao' }, blurb: 'Tạo sóng nước đẩy lùi, Thủy Trụ che khiên cho Boss.' },
  { id: 'daithiencau', name: 'Đại Thiên Cẩu', card: 'daithiencau', struct: { name: 'Phong Ấn', donor: 'batchio' }, blurb: 'Xoáy gió diện rộng, Phong Ấn làm xoáy gió nhanh hơn.' },
  { id: 'batky', name: 'Bát Kỳ Đại Xà', card: 'batky', struct: { name: 'Trứng Xà Ma', donor: 'tranmo' }, blurb: 'Triệu hồi Xà Ma, Trứng Xà Ma, cuồng bạo khi HP dưới 30%.' },
];
export const bossFor = (n: number) => BOSSES[((n / ENDLESS.boss.every) - 1) % BOSSES.length];

export const ELITE_TRAITS = [
  { id: 'cuongbao', name: 'Cuồng Bạo', desc: '+30% ATK khi HP dưới 40%' },
  { id: 'kiencoo', name: 'Kiên Cố', desc: 'Giảm 20% sát thương nhận vào' },
  { id: 'hothe', name: 'Hộ Thể', desc: 'Khiên 10% HP tối đa mỗi 10 giây' },
  { id: 'taisinh', name: 'Tái Sinh', desc: 'Hồi 2% HP tối đa mỗi giây' },
  { id: 'linhtrieu', name: 'Linh Triệu', desc: 'Định kỳ triệu hồi đơn vị phụ' },
  { id: 'baolet', name: 'Bạo Liệt', desc: 'Nổ diện rộng khi bị tiêu diệt' },
  { id: 'phathanh', name: 'Phá Thành', desc: '+30% sát thương lên công trình' },
  { id: 'kiendinh', name: 'Kiên Định', desc: 'Giảm 40% thời gian chịu khống chế' },
] as const;
export type EliteTrait = (typeof ELITE_TRAITS)[number]['id'];

// ------------------------------------------------------------------ cards the AI may use
export interface Pool { shiki: CardDef[]; totem: CardDef[] }
const BOSS_ONLY = new Set(['batky', 'tuuthon', 'hoangxuyen', 'daithiencau', 'tieuloc']);
const playable = (d: CardDef) => !!(d.unit || d.spawn) && (d.type === 'shikigami' || d.type === 'totem');

export function poolFor(n: number): Pool {
  const maxCost = stageOf(ENDLESS.maxCostByWave, n)[1];
  const ok = (d: CardDef) => playable(d) && d.cost <= maxCost && (n >= ENDLESS.bossCardsFrom || !BOSS_ONLY.has(d.id));
  return { shiki: CARDS.filter((d) => d.type === 'shikigami' && ok(d)), totem: CARDS.filter((d) => d.type === 'totem' && ok(d)) };
}

const ROLE_OF: Partial<Record<ThemeId, RoleId[]>> = {
  tienphong: ['melee'], vienkich: ['ranged'], congthanh: ['siege'], khongkich: ['air'], trieuhoi: ['summon'], khongche: ['control'],
  hoiphuc: ['heal'], chongchiu: ['tank'], nove: ['aoe'], linhtran: ['heal', 'shield', 'tank'], sinhsoi: ['summon'],
};

function themeCards(t: ThemeId, pool: Pool): { shiki: CardDef[]; totem: CardDef[]; share: number } {
  let shiki = pool.shiki, totem = pool.totem, share = -1;
  const roles = ROLE_OF[t];
  if (roles) { const f = pool.shiki.filter((d) => cardRoles(d).some((r) => roles.includes(r))); if (f.length >= 2) shiki = f; }
  if (t === 'tienphong') shiki = shiki.filter((d) => d.cost <= 4);
  if (t === 'bayden') { const f = pool.shiki.filter((d) => d.cost <= 2 || (d.unit?.count ?? 1) >= 3); if (f.length >= 2) shiki = f; }
  if (t === 'linhtran') { const f = pool.totem.filter((d) => ['heal', 'shield', 'tank', 'buff'].some((r) => cardRoles(d).includes(r as RoleId))); if (f.length) totem = f; share = 0.3; }
  if (t === 'thanhtri') share = 0.45;
  if (t === 'sinhsoi') { const f = pool.totem.filter((d) => cardRoles(d).includes('summon')); if (f.length) totem = f; share = 0.3; }
  if (t === 'hovuong') share = 0.3;
  return { shiki: shiki.length ? shiki : pool.shiki, totem: totem.length ? totem : pool.totem, share };
}

// ------------------------------------------------------------------ the plan
export interface SpawnEntry {
  /** seconds after the wave starts when the entry reaches its portal's queue */
  t: number;
  id: string;
  lane: 0 | 1;
  kind: 'unit' | 'totem' | 'elite' | 'boss';
  cost: number;
  trait?: EliteTrait;
}
export interface WaveConfig {
  n: number;
  themes: ThemeId[];
  budget: number;
  spent: number;
  spawnSecs: number;
  entries: SpawnEntry[];
  hpMul: number;
  atkMul: number;
  portalSpeed: number;
  boss?: string;
  eliteTrait?: EliteTrait;
}

export interface GenOpts {
  seed: number;
  n: number;
  /** event "Bách Quỷ Xuất Thế" / "Thành Trì Hắc Ám" */
  budgetMul?: number;
  lowCost?: boolean;
  totemBias?: number;
}

export function totemShareFor(n: number, rng: Rng) {
  const row = stageOf(ENDLESS.totemShare, n);
  return row[1] + (row[2] - row[1]) * rng.next();
}

export function generateWave(o: GenOpts): WaveConfig {
  const { n, seed } = o;
  const rng = new Rng(((seed >>> 0) + n * 7919) >>> 0);
  const themes = waveThemes(seed, n);
  const pool = poolFor(n);
  const cfg = ENDLESS;
  const boss = isBossWave(n);
  const elite = !boss && (isEliteWave(n) || themes.includes('tinhanh'));
  let budget = (cfg.baseBudget + cfg.budgetAddPerWave * (n - 1)) * budgetMul(n) * (o.budgetMul ?? 1);
  if (boss) budget *= cfg.boss.escortShare;
  const nbAll = Math.max(1, Math.min(cfg.maxBatches, cfg.minBatches + Math.floor((n - 1) / cfg.batchEveryWaves)));
  const spawnSecs = (nbAll - 1) * cfg.batchSecs + 2;
  const pincer = themes.includes('gongkim');
  const mainLane = rng.chance(0.5) ? 0 : 1;
  const sideChance = n <= 10 ? 0.12 : 0.3;
  const laneOf = (i: number): 0 | 1 => (pincer ? ((i % 2) as 0 | 1) : rng.chance(sideChance) ? ((1 - mainLane) as 0 | 1) : mainLane);

  let totemBudget = budget * (themes.map((t) => themeCards(t, pool).share).find((s) => s >= 0) ?? totemShareFor(n, rng)) + budget * (o.totemBias ?? 0);
  if (!pool.totem.length) totemBudget = 0;
  totemBudget = Math.min(totemBudget, budget * 0.55);
  const entries: SpawnEntry[] = [];
  let spent = 0;
  const pickFrom = (list: CardDef[], left: number) => {
    let c = list.filter((d) => d.cost <= left);
    if (o.lowCost) { const low = c.filter((d) => d.cost <= 2); if (low.length) c = low; }
    return c.length ? rng.pick(c) : null;
  };
  // Đại Linh first (at most maxTotems), then the shikigami for the rest
  let li = 0;
  let tleft = totemBudget;
  for (let k = 0; k < ENDLESS.maxTotems && tleft >= 2; k++) {
    const th = rng.pick(themes);
    const c = pickFrom(themeCards(th, pool).totem, tleft);
    if (!c) break;
    entries.push({ t: 0, id: c.id, lane: laneOf(li++), kind: 'totem', cost: c.cost });
    tleft -= c.cost; spent += c.cost;
  }
  let left = budget - spent;
  let guard = 0;
  while (left >= 1 && guard++ < 80) {
    const th = rng.pick(themes.filter((t) => t !== 'tinhanh' && t !== 'boss').concat(themes.length === 1 && (themes[0] === 'tinhanh' || themes[0] === 'boss') ? ['tienphong'] : []));
    const c = pickFrom(themeCards(th, pool).shiki, left);
    if (!c) break;
    entries.push({ t: 0, id: c.id, lane: laneOf(li++), kind: 'unit', cost: c.cost });
    left -= c.cost; spent += c.cost;
  }
  // elite: a real shikigami of the stage, with a random trait
  let eliteTrait: EliteTrait | undefined;
  if (elite) {
    const c = rng.pick(pool.shiki.filter((d) => d.cost >= 3 && !d.spawn && !!d.unit)) ?? rng.pick(pool.shiki);
    eliteTrait = rng.pick([...ELITE_TRAITS]).id;
    entries.push({ t: 0, id: c.id, lane: laneOf(li++), kind: 'elite', cost: c.cost, trait: eliteTrait });
    if (themes.includes('hovuong')) for (let k = 0; k < 2; k++) { const tc = rng.pick(pool.totem); if (tc) entries.push({ t: 0, id: tc.id, lane: laneOf(li++), kind: 'totem', cost: tc.cost }); }
  }
  let bossId: string | undefined;
  if (boss) {
    bossId = bossFor(n).id;
    entries.push({ t: 0, id: bossFor(n).card, lane: 0, kind: 'boss', cost: 0 });
  }
  // schedule: the wave is released in batches, one every batchSecs; totems and the boss open the first batches
  const rest = entries.filter((e) => e.kind === 'unit' || e.kind === 'elite');
  const nb = Math.max(1, Math.min(cfg.maxBatches, cfg.minBatches + Math.floor((n - 1) / cfg.batchEveryWaves)));
  const per = Math.max(1, Math.ceil(rest.length / nb));
  const shuffled = rng.shuffle(rest);
  const batch = (k: number) => k * cfg.batchSecs;
  shuffled.forEach((e, i) => {
    e.t = Math.round((batch(Math.min(nb - 1, Math.floor(i / per))) + rng.next() * 1.5) * 10) / 10;
    if (e.kind === 'elite') e.t = Math.round(batch(Math.min(nb - 1, Math.floor(nb * 0.4))) * 10) / 10;
  });
  if (pincer) for (let j = 0; j + 1 < shuffled.length; j += 2) shuffled[j + 1].t = shuffled[j].t;
  entries.filter((e) => e.kind === 'totem').forEach((e, k) => { e.t = Math.round((batch(k % nb) + 1) * 10) / 10; });
  for (const e of entries) if (e.kind === 'boss') e.t = 2;
  entries.sort((a, b) => a.t - b.t);
  return {
    n, themes, budget: Math.round(budget * 10) / 10, spent, spawnSecs, entries, hpMul: hpMul(n), atkMul: atkMul(n),
    portalSpeed: themes.includes('quymon') ? ENDLESS.portalThemeSpeed : 1, boss: bossId, eliteTrait,
  };
}

export const themeNames = (ts: ThemeId[]) => ts.map((t) => THEMES[t].name).join(' + ');
export { getCard };
