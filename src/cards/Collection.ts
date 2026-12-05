import { addXp, upgradeXp } from '../core/player';
// Card levels: merge duplicate copies + gold to level up (max 10). Chests unlock new cards. Purely local for now.
import { LEVELS, REWARDS, CHESTS, BATTLE_CHEST, startLevel, type ChestKind } from '../data/config';
import { CARDS, getCard } from '../data/cards';
import { load, save } from '../core/storage';
import type { Rng } from '../core/rng';
import { bump } from '../core/progress';

/** Cost of the next upgrade: copies by how many upgrades the card already had, gold by its level. */
export function upgradeCost(cardId: string, level: number) {
  if (level >= LEVELS.max) return null;
  const step = level - startLevel(getCard(cardId).rarity);
  return { copies: LEVELS.copies[Math.max(0, step)] ?? LEVELS.copies[LEVELS.copies.length - 1], gold: LEVELS.gold[level - 1] ?? LEVELS.gold[LEVELS.gold.length - 1] };
}

export function canUpgrade(cardId: string) {
  const d = load();
  const p = d.collection[cardId];
  const cost = upgradeCost(cardId, p.level);
  return p.owned && !!cost && p.copies >= cost.copies && d.gold >= cost.gold;
}

export function upgrade(cardId: string): boolean {
  if (!canUpgrade(cardId)) return false;
  const d = load();
  const p = d.collection[cardId];
  const cost = upgradeCost(cardId, p.level)!;
  p.copies -= cost.copies;
  d.gold -= cost.gold;
  p.level++;
  save();
  addXp(upgradeXp(p.level));
  return true;
}

export interface Reward {
  gold: number;
  cards: string[];
  chest: ChestKind | null;
}

interface MatchRewardBonus { gold: number; rewards: number; weekend: boolean }

/** Grant end-of-match rewards: gold plus copies of random cards from the player's deck. */
export function grantRewards(outcome: 'win' | 'lose' | 'draw', deck: string[], rng: Rng, cardUses: Record<string, number> = {}, withChest = true, copiesOverride?: number, bonus?: MatchRewardBonus): Reward {
  const d = load();
  const owned = CARDS.filter((c) => d.collection[c.id].owned);
  const gold = Math.round((outcome === 'win' ? REWARDS.winGold : outcome === 'draw' ? REWARDS.drawGold : REWARDS.loseGold) * (bonus?.gold ?? 1));
  const n = (copiesOverride ?? (outcome === 'win' ? REWARDS.winCopies : outcome === 'draw' ? REWARDS.drawCopies : REWARDS.loseCopies)) * (bonus?.rewards ?? 1);
  const cards: string[] = [];
  for (let i = 0; i < n; i++) {
    // 70% from the deck being played, 30% from the whole collection
    const id = rng.chance(0.7) || !owned.length ? rng.pick(deck) : rng.pick(owned).id;
    cards.push(id);
    d.collection[id].copies++;
  }
  const shikigami = bonus?.weekend ? owned.filter((c) => c.type === 'shikigami') : [];
  if (shikigami.length) {
    const { id } = rng.pick(shikigami);
    cards.push(id);
    d.collection[id].copies++;
  }
  d.gold += gold;
  const chest = withChest ? BATTLE_CHEST[outcome] : null;
  if (chest) d.chests[chest]++;
  d.stats.cardGames ??= {};
  d.stats.cardWins ??= {};
  for (const [id, n] of Object.entries(cardUses)) {
    d.stats.cardUses[id] = (d.stats.cardUses[id] ?? 0) + n;
    if (n > 0) {
      d.stats.cardGames[id] = (d.stats.cardGames[id] ?? 0) + 1;
      if (outcome === 'win') d.stats.cardWins[id] = (d.stats.cardWins[id] ?? 0) + 1;
    }
  }
  if (outcome === 'win') d.stats.wins++;
  else if (outcome === 'lose') d.stats.losses++;
  else d.stats.draws++;
  save();
  return { gold, cards, chest };
}

export interface ChestCard { id: string; isNew: boolean }
export interface ChestLoot { kind: ChestKind; gold: number; cards: ChestCard[] }

const RARITIES = ['N', 'R', 'SR', 'SSR'] as const;

/** Roll one rarity from a chest's odds (odds need not sum exactly to 1). */
function rollRarity(kind: ChestKind, rng: Rng) {
  const odds = CHESTS[kind].odds;
  const total = RARITIES.reduce((s, r) => s + Math.max(0, odds[r]), 0) || 1;
  let x = rng.next() * total;
  for (const r of RARITIES) {
    x -= Math.max(0, odds[r]);
    if (x < 0) return r;
  }
  return 'N';
}

/**
 * Open one chest from the bag: every card slot rolls a rarity, then a random card of that rarity.
 * Locked cards become owned; owned ones gain a copy. Returns null when the bag has none of that kind.
 */
export function openChest(kind: ChestKind, rng: Rng): ChestLoot | null {
  const d = load();
  if ((d.chests[kind] ?? 0) <= 0) return null;
  d.chests[kind]--;
  const def = CHESTS[kind];
  const cards: ChestCard[] = [];
  for (let i = 0; i < def.cards; i++) {
    const r: string = rollRarity(kind, rng);
    let pool = CARDS.filter((c) => c.rarity === r);
    if (!pool.length) pool = CARDS;
    const id = rng.pick(pool).id;
    const p = d.collection[id];
    const isNew = !p.owned;
    if (isNew) p.owned = true;
    else p.copies++;
    cards.push({ id, isNew });
  }
  d.gold += def.gold;
  d.stats.chestsOpened = (d.stats.chestsOpened ?? 0) + 1;
  bump('chest');
  save();
  return { kind, gold: def.gold, cards };
}
