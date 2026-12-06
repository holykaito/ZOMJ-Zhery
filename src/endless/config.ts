// Vô Tận Dạ Hành: every balance number lives here (starting values from the design doc; tune after playtests).
import type { ChestKind } from '../data/config';

export const ENDLESS = {
  /** bump when the balance / wave rules change: ranked runs only compare inside one version */
  version: 'vt1',
  enabled: true,
  /** seconds */
  prepSecs: 10,
  intermissionSecs: 8,
  /** the AI spends the first part of a wave summoning: [min, max] seconds, grows with the wave */
  /** a wave is released in batches: one every batchSecs, 3 batches on wave 1 and one more every 4 waves, up to 8 */
  batchSecs: 10, minBatches: 3, maxBatches: 8, batchEveryWaves: 4,
  spawnSecs: [30, 45] as [number, number],
  // difficulty curve: x(n) = 1 + k * (n - 1)
  hpPerWave: 0.05,
  atkPerWave: 0.03,
  budgetPerWave: 0.03,
  portalHpPerWave: 0.04,
  /** enemy shrines (3 per stage): HP +6% per stage, level +1 every 5 stages; the enemy's quỷ hỏa regen grows too */
  towerHpPerWave: 0.06, towerHpBase: 0.7, enemyElixirBase: 0.6, enemyElixirPerWave: 0.03, enemyElixirCap: 1.6,
  /** cost units the AI may spend in wave 1, plus a flat extra every wave (summon density) */
  baseBudget: 9,
  budgetAddPerWave: 2,
  /** share of the budget given to Đại Linh by wave range: [fromWave, min, max] */
  totemShare: [[1, 0, 0.1], [6, 0.1, 0.2], [11, 0.15, 0.25], [21, 0.2, 0.3]] as [number, number, number][],
  /** highest card cost the AI may draw by wave: [fromWave, maxCost] */
  maxCostByWave: [[1, 3], [4, 4], [7, 5], [13, 6], [25, 7]] as [number, number][],
  /** boss-only cards stay out of ordinary waves until this wave */
  bossCardsFrom: 21,
  // portals
  portal: { count: 2, hpFrac: 1.3, respawnSecs: 8, protectSecs: 3, lockAfter: 150, spawnGap: 0.9, spawnProtect: 1.2 },
  /** the portal theme summons this much faster */
  portalThemeSpeed: 1.25,
  /** after a wave the player's units leave the field this many seconds later (only awakened cards stay, at most keepAwakened) */
  retreatSecs: 3, keepAwakened: 2,
  /** most Shikigami (summoned tokens not counted) and Đại Linh the player may have at once: the oldest leaves */
  playerCap: 12, playerTotemCap: 3,
  // pressure
  rage: { after: 90, every: 10, step: 0.15, max: 2.0 },
  /** after this many seconds the AI melts away (anti stalemate) */
  hardTimeout: 240,
  hardTimeoutDps: 0.03,
  /** most AI entities alive at once; entries wait in the queue beyond it */
  maxEntities: 34,
  maxTotems: 6,
  elite: { every: 10, offset: 5, hp: 2, atk: 1.3, size: 1.25, budgetShare: 0.3 },
  boss: { every: 10, hp: 4.5, atk: 1.6, size: 1.6, escortShare: 0.55, structLife: 20, cc: 0.5 },
  // roguelite
  blessingEvery: 3,
  deckChangeInterval: 10,
  maxCardReplacements: 4,
  eventEvery: 5,
  eventChance: 0.4,
  stackCap: { common: 5, rare: 3, legend: 1 },
  rarityOdds: { common: 0.7, rare: 0.25, legend: 0.05 },
  maxElixirCap: 14,
  elixirRegenCap: 2.2,
  damageReductionCap: 0.5,
  // rewards
  reward: { goldBase: 30, goldPerWave: 12, goldElite: 60, goldBoss: 220, dailyGoldCap: 6000, minWavesWeekly: 10 },
  milestones: [
    { wave: 5, chest: 'bronze' }, { wave: 10, chest: 'bronze' }, { wave: 20, chest: 'silver' }, { wave: 30, chest: 'silver' }, { wave: 40, chest: 'silver' },
    { wave: 50, chest: 'gold' }, { wave: 60, chest: 'gold' }, { wave: 70, chest: 'gold' }, { wave: 80, chest: 'diamond' }, { wave: 90, chest: 'diamond' }, { wave: 100, chest: 'diamond' },
  ] as { wave: number; chest: ChestKind }[],
  weeklyChests: [
    { to: 1, chest: 'diamond' as ChestKind, title: true }, { to: 3, chest: 'diamond' as ChestKind }, { to: 10, chest: 'gold' as ChestKind },
    { to: 50, chest: 'silver' as ChestKind }, { to: 100, chest: 'bronze' as ChestKind },
  ] as { to: number; chest: ChestKind; title?: boolean }[],
};

export type Cfg = typeof ENDLESS;

/** Vietnam time (UTC+7, no DST): day / week keys used for the daily reward cap and the weekly board. */
const VN_OFFSET = 7 * 3600 * 1000;
export const vnDay = (t = Date.now()) => new Date(t + VN_OFFSET).toISOString().slice(0, 10);
/** Monday (00:00 Asia/Ho_Chi_Minh) of the week containing t, as YYYY-MM-DD */
export function vnWeek(t = Date.now()) {
  const d = new Date(t + VN_OFFSET);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export const stageOf = <T extends number[]>(table: T[], wave: number) => {
  let best = table[0];
  for (const row of table) if (wave >= row[0]) best = row;
  return best;
};

export const hpMul = (n: number) => 1 + ENDLESS.hpPerWave * (n - 1);
export const atkMul = (n: number) => 1 + ENDLESS.atkPerWave * (n - 1);
export const budgetMul = (n: number) => 1 + ENDLESS.budgetPerWave * (n - 1);
export const portalHpMul = (n: number) => 1 + ENDLESS.portalHpPerWave * (n - 1);
export const isBossWave = (n: number) => n > 0 && n % ENDLESS.boss.every === 0;
export const isEliteWave = (n: number) => n > 0 && n % ENDLESS.elite.every === ENDLESS.elite.offset;
