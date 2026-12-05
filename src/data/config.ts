import { BALANCE } from './balance';
// Match-wide tunables. Edit freely; nothing here is hard-coded elsewhere.

export const ARENA = {
  width: 18,
  height: 32,
  /** River band (tiles). Player side is y > riverBottom, enemy side y < riverTop. */
  riverTop: 14.5,
  riverBottom: 17.5,
  bridges: [3.5, 14.5],
  bridgeHalfWidth: 1.15,
  /** When an enemy guard tower falls, the player may deploy this many tiles past the river on that lane. */
  pocketDepth: 4,
  /** Forest bands along both river banks (tiles), full width. */
  forests: [] as { x: number; y: number; w: number; h: number }[],
  /** Which forest rule is active (see combat/Forest.ts). 'none' = scenery only. */
  forestEffect: 'concealment' as string,
};
{
  // Forest bands: 2 tiles deep along each river bank, across the whole arena width (bridge exits
  // included). Forest is passable; its gameplay rule lives in combat/Forest.ts.
  const depth = 2;
  ARENA.forests.push({ x: 0, y: ARENA.riverTop - depth, w: ARENA.width, h: depth });
  ARENA.forests.push({ x: 0, y: ARENA.riverBottom, w: ARENA.width, h: depth });
}

export const MATCH = {
  duration: 180,
  overtime: 60,
  doubleElixirAt: 60, // seconds remaining
  startElixir: 5,
  maxElixir: 10,
  elixirInterval: 2.8,
  deckSize: 10,
  handSize: 4,
};

export interface TowerStats {
  hp: number;
  damage: number;
  hitSpeed: number;
  firstHitDelay: number;
  range: number;
  /** Body (collision) radius. */
  radius: number;
  /** Radius attackers measure their reach to: smaller than the body, so the shrine is hit up close. */
  hitRadius: number;
  projectileSpeed: number;
}

export const TOWERS: { guard: TowerStats; king: TowerStats } = {
  guard: { hp: 2000, damage: 60, hitSpeed: 0.8, firstHitDelay: 0.4, range: 5.8, radius: 1.0, hitRadius: 0.75, projectileSpeed: 16 },
  king: { hp: 3200, damage: 70, hitSpeed: 1.0, firstHitDelay: 0.4, range: 7, radius: 1.3, hitRadius: 1.0, projectileSpeed: 16 },
};

/** Tower positions for side 0 (player, bottom). Side 1 is mirrored vertically. */
export const TOWER_LAYOUT = {
  guards: [
    { x: 3.5, y: 25.5 },
    { x: 14.5, y: 25.5 },
  ],
  king: { x: 9, y: 29 },
};

// Card levels work like Clash Royale (Toàn, 2026-11-29): rarer cards start at a higher level and so have
// fewer upgrades left. Stats follow the absolute level, so two cards at the same level are equally strong.
export const LEVELS = {
  max: 12,
  /** hp & damage multiplier per level above 1 */
  perLevel: 0.08,
  /** level a card has when first unlocked */
  start: { N: 1, R: 3, SR: 5, SSR: 7, SP: 7 } as Record<string, number>,
  /** copies for a card's 1st, 2nd, 3rd... upgrade (counted from its starting level, so rarer cards need fewer) */
  copies: [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048],
  /** gold to go from level i+1 to i+2 (same for every rarity) */
  gold: [20, 50, 100, 200, 500, 1000, 2000, 4000, 8000, 15000, 25000],
};
export const startLevel = (rarity: string) => Math.min(LEVELS.max, LEVELS.start[rarity] ?? 1);

export const REWARDS = {
  winGold: 240,
  loseGold: 80,
  drawGold: 140,
  winCopies: 3,
  loseCopies: 1,
  drawCopies: 2,
  startGold: 500,
  startCopies: 2,
};


export type ChestKind = 'wood' | 'bronze' | 'silver' | 'gold' | 'diamond';
export const CHEST_KINDS: ChestKind[] = ['wood', 'bronze', 'silver', 'gold', 'diamond'];
export interface ChestDef {
  name: string;
  /** cards inside */
  cards: number;
  /** gold inside */
  gold: number;
  /** chance per card of each rarity (0..1, should sum to 1) */
  odds: { N: number; R: number; SR: number; SSR: number };
}
export const CHESTS: Record<ChestKind, ChestDef> = {
  wood: { name: 'Rương gỗ', cards: 10, gold: 60, odds: { N: 0.7, R: 0.25, SR: 0.05, SSR: 0 } },
  bronze: { name: 'Rương đồng', cards: 25, gold: 150, odds: { N: 0.55, R: 0.33, SR: 0.1, SSR: 0.02 } },
  silver: { name: 'Rương bạc', cards: 100, gold: 375, odds: { N: 0.4, R: 0.4, SR: 0.16, SSR: 0.04 } },
  gold: { name: 'Rương vàng', cards: 250, gold: 900, odds: { N: 0.25, R: 0.45, SR: 0.23, SSR: 0.07 } },
  diamond: { name: 'Rương kim cương', cards: 500, gold: 2400, odds: { N: 0.1, R: 0.45, SR: 0.33, SSR: 0.12 } },
};
/** Chests a brand-new player finds in the bag. */
export const START_CHESTS: Partial<Record<ChestKind, number>> = { wood: 2, bronze: 1 };
/** Chest given for a win / draw / loss against the AI (practice battle). */
export const BATTLE_CHEST: Record<'win' | 'lose' | 'draw', ChestKind | null> = { win: 'wood', draw: null, lose: null };

/** Cards a new player owns. Low rarities first (Toàn, 2026-11-29). */
export const STARTER = {
  cards: ['xich', 'luc', 'kim', 'lam', 'nhom_thienta', 'phuchu', 'tinhhoa', 'daomo', 'danglung', 'kysinh', 'tanyeu', 'dobich', 'tieutycau',
    'huynhthao', 'thuvo', 'tieudo', 'toaphu', 'hacbao', 'batchio', 'tinh', 'thu', 'sinh'],
  deck: ['xich', 'luc', 'lam', 'kim', 'huynhthao', 'thuvo', 'tieudo', 'hacbao', 'phuchu', 'tinh'],
};

// Overrides from the Excel sheet (see data/balance.ts)
{
  const b = BALANCE;
  if (b.towers) for (const k of ['guard', 'king'] as const) Object.assign(TOWERS[k], b.towers[k] ?? {});
  if (b.levels) {
    const { start, ...rest } = b.levels;
    Object.assign(LEVELS, rest);
    if (start) Object.assign(LEVELS.start, start);
  }
  if (b.match) Object.assign(MATCH, b.match);
  if (b.rewards) Object.assign(REWARDS, b.rewards);
  if (b.chests) for (const k of CHEST_KINDS) {
    const o = b.chests[k];
    if (!o) continue;
    const { odds, ...rest } = o;
    Object.assign(CHESTS[k], rest);
    if (odds) Object.assign(CHESTS[k].odds, odds);
  }
  if (b.starter) STARTER.cards = b.starter.slice();
}

export const AI_DIFFICULTY = {
  easy: { reactMin: 1.4, reactMax: 2.4, minGap: 2.6, smart: 0.4 },
  normal: { reactMin: 0.8, reactMax: 1.5, minGap: 1.6, smart: 0.75 },
  hard: { reactMin: 0.5, reactMax: 0.9, minGap: 1.0, smart: 1.0 },
  /** first-match tutorial: barely plays */
  tutorial: { reactMin: 7, reactMax: 11, minGap: 10, smart: 0.1 },
};
export type Difficulty = keyof typeof AI_DIFFICULTY;
