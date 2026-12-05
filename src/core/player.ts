// Player level (Toàn, 2026-12-01): XP from matches and card upgrades; the player's shrines scale with this level.
import { load, save } from './storage';
import { CARDS } from '../data/cards';
import { LEVELS, startLevel } from '../data/config';

export const PLAYER = {
  max: 40,
  /** xp needed to go from level i+1 to i+2 (i = 0..38): 60 at the start, ~1900 at the end, ~32000 in total */
  need: Array.from({ length: 39 }, (_, i) => Math.round(60 + 25 * i + 0.6 * i * i)),
  win: 80, draw: 25, lose: 10,
  /** xp for upgrading a card to level L = upgradeXp * L */
  upgradeXp: 25,
};

/** Shrine strength as an equivalent card level: player level 1 -> 1, level 40 -> top card level (12), linear in between. */
export const towerLevelFor = (playerLv: number) => 1 + ((Math.max(1, Math.min(PLAYER.max, playerLv)) - 1) * (LEVELS.max - 1)) / (PLAYER.max - 1);

export const matchXp = (outcome: 'win' | 'lose' | 'draw') => PLAYER[outcome];
export const upgradeXp = (newLevel: number) => PLAYER.upgradeXp * newLevel;

/** Total xp. Older saves get a starting value from their history so shrines do not drop to level 1. */
export function totalXp(): number {
  const d = load();
  if (typeof d.player?.xp === 'number') return d.player.xp;
  let xp = d.stats.wins * PLAYER.win + d.stats.draws * PLAYER.draw + d.stats.losses * PLAYER.lose;
  for (const c of CARDS) {
    const p = d.collection[c.id];
    for (let l = startLevel(c.rarity) + 1; l <= p.level; l++) xp += upgradeXp(l);
  }
  d.player = { xp };
  return xp;
}

export interface PlayerInfo { level: number; into: number; need: number; xp: number; max: boolean }
export function playerInfo(xp = totalXp()): PlayerInfo {
  let level = 1, left = xp;
  while (level < PLAYER.max && left >= PLAYER.need[level - 1]) { left -= PLAYER.need[level - 1]; level++; }
  const max = level >= PLAYER.max;
  return { level, into: max ? 1 : left, need: max ? 1 : PLAYER.need[level - 1], xp, max };
}
export const playerLevel = () => playerInfo().level;

/** Add xp; returns the levels before/after so the UI can celebrate. */
export function addXp(n: number): { gained: number; from: number; to: number } {
  const from = playerLevel();
  const d = load();
  d.player = { xp: totalXp() + Math.max(0, Math.round(n)) };
  save();
  return { gained: n, from, to: playerLevel() };
}
