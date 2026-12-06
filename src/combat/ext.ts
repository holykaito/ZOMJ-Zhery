// Optional hooks a game mode can plug into the World (used by Vô Tận Dạ Hành). A match without `world.ext`
// runs exactly as before; every hook is optional and called at a few fixed points of the simulation.
import type { World, DamageOpts } from './World';
import type { Unit } from '../entities/Unit';
import type { CardDef } from '../data/types';

export interface WorldExt {
  /** every frame, after the stage mods */
  update?(w: World, dt: number): void;
  /** false = the side may not play cards right now (Vô Tận rest time) */
  canPlay?(w: World, side: 0 | 1): boolean;
  /** a tower fell: true = swallow it (no match end), the mode handles it */
  towerDown?(w: World, t: Unit): boolean;
  /** extra per-unit multipliers, applied every frame in updateStatuses */
  unitMul?(w: World, u: Unit): { move: number; atkSpd: number; dmg: number; taken: number } | null;
  /** damage multiplier stage: returns the new raw amount */
  damageIn?(w: World, src: Unit | null, tgt: Unit, amount: number, opts: DamageOpts): number;
  /** last stage, after shields: returns the HP actually lost (may block lethal damage) */
  damageFinal?(w: World, src: Unit | null, tgt: Unit, dmg: number, opts: DamageOpts): number;
  /** a unit has just appeared (before it is registered) */
  onSpawn?(w: World, u: Unit): void;
  /** a unit is about to die; return true when it was brought back */
  onKill?(w: World, t: Unit): boolean;
  /** a unit has died */
  onDeath?(w: World, t: Unit): void;
  /** a card was played from a hand (after it took effect) */
  onCard?(w: World, side: 0 | 1, def: CardDef, x: number, y: number, spawned: Unit[]): void;
  /** quỷ hỏa cost of a card for a side */
  costAdjust?(w: World, side: 0 | 1, cardId: string, cost: number): number;
  /** multiplies quỷ hỏa regeneration */
  elixirMul?(w: World, side: 0 | 1): number;
  maxElixir?(side: 0 | 1): number;
  /** multiplies all healing */
  healMul?(w: World, target: Unit): number;
  /** shifts the level a spell is cast at */
  spellLevel?(w: World, side: 0 | 1, def: CardDef, level: number): number;
  /** damage soaked up by a shield */
  onShield?(w: World, target: Unit, absorbed: number): void;
  /** healing actually applied */
  onHeal?(w: World, target: Unit, amount: number): void;
}
