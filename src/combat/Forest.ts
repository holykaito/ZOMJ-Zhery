// Forest zones along the river banks. The forest's gameplay rule is pluggable: each effect is a
// small set of hooks, and ARENA.forestEffect (data/config.ts) chooses which one is active.
import { ARENA } from '../data/config';
import type { Unit } from '../entities/Unit';
import type { World } from './World';
import { hyp } from '../core/dmath';

export function inForest(x: number, y: number) {
  return ARENA.forests.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
}

export interface ForestEffect {
  label: string;
  /** Called every frame for each ground unit, with whether it stands in a forest. */
  onUpdate?(w: World, u: Unit, inside: boolean, dt: number): void;
  /** Return false to forbid `attacker` from targeting `target`. */
  canTarget?(attacker: Unit, target: Unit): boolean;
}

export const FOREST_EFFECTS: Record<string, ForestEffect> = {
  /** Scenery only. */
  none: { label: 'Chỉ là cảnh quan' },
  /**
   * Concealment: a ground shikigami inside the forest can only be targeted from close range (3 tiles)
   * unless the attacker detects hidden units (Hắc Báo) or also stands in the forest.
   */
  concealment: {
    label: 'Ẩn nấp: đơn vị trong rừng chỉ bị nhắm từ cự ly gần',
    canTarget(a, t) {
      if (!t.inForest || t.kind !== 'shikigami' || (a.detect && a.silenced <= 0) || a.inForest) return true;
      return hyp(a.x - t.x, a.y - t.y) - a.radius - t.radius <= 3;
    },
  },
};

export const activeForest = () => FOREST_EFFECTS[ARENA.forestEffect] ?? FOREST_EFFECTS.none;

/** Refresh each unit's forest flag and run the active effect's per-frame hook. */
export function updateForest(w: World, dt: number) {
  const fx = activeForest();
  for (const u of w.units) {
    if (!u.alive) continue;
    u.inForest = u.kind === 'shikigami' && !u.flying && inForest(u.x, u.y);
    fx.onUpdate?.(w, u, u.inForest, dt);
  }
}
