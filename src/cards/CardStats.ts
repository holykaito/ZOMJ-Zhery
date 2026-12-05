import { LEVELS } from '../data/config';
import type { CardDef, UnitStats } from '../data/types';
import { getCard } from '../data/cards';

export const levelMul = (level: number) => 1 + LEVELS.perLevel * (Math.max(1, Math.min(LEVELS.max, level)) - 1);

/** Unit stats for a card at a given level (hp & damage scaled), optionally times an extra multiplier. */
export function unitStatsAt(def: CardDef, level: number, extraScale = 1): UnitStats {
  if (!def.unit) throw new Error(`${def.id} has no unit stats`);
  const m = levelMul(level) * extraScale;
  return { ...def.unit, hp: Math.round(def.unit.hp * m), damage: Math.round(def.unit.damage * m) };
}

/** Buff / control spells last longer at higher levels (+4% per level). */
export const DURATION_SPELLS = ['buff_atk', 'buff_def', 'root', 'gale', 'hawkeye', 'butterfly', 'star_seal', 'doom_book', 'tower_shield', 'purify', 'war_song', 'bird_rays'];
export const spellDurMul = (def: CardDef, level: number) =>
  DURATION_SPELLS.includes(def.spell?.effect ?? '') ? 1 + 0.04 * (Math.max(1, Math.min(LEVELS.max, level)) - 1) : 1;
const r1 = (v: number) => Math.round(v * 10) / 10;
export const spellDurationAt = (def: CardDef, level: number) => r1((def.spell?.duration ?? 0) * spellDurMul(def, level));

/** Spell numbers scale with level too (damage only). */
export function spellDamageAt(def: CardDef, level: number) {
  const m = levelMul(level);
  return { damage: Math.round((def.spell?.damage ?? 0) * m), towerDamage: Math.round((def.spell?.towerDamage ?? 0) * m) };
}

/** Everything a card puts on the field: [cardDef of unit, scale] */
export function spawnList(def: CardDef): { def: CardDef; scale: number }[] {
  if (def.spawn) return def.spawn.map((s) => ({ def: getCard(s.unit), scale: s.scale }));
  if (def.unit) {
    const out: { def: CardDef; scale: number }[] = [];
    for (let i = 0; i < def.unit.count; i++) out.push({ def, scale: 1 });
    return out;
  }
  return [];
}

/** Total unit count shown on cards. */
export const unitCount = (def: CardDef) => (def.spawn ? def.spawn.length : def.unit?.count ?? 0);
