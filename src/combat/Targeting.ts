import { ignoresRiver, onBridge } from '../movement/Pathing';
import type { Unit } from '../entities/Unit';
import type { World } from './World';
import { dist } from '../core/math';
import { activeForest } from './Forest';
import { TOWERS, ARENA } from '../data/config';

/** Vô Tận hook: lets a blessing widen who a unit may attack (Trảm Vương). */
let extraTarget: ((u: Unit, t: Unit) => boolean) | null = null;
export const setExtraTarget = (f: ((u: Unit, t: Unit) => boolean) | null) => { extraTarget = f; };

/**
 * Reach distance from attacker `a` to target `b`. Shrines use a smaller hit circle than their body
 * (collision) circle, so attackers must come close to the building to hit it.
 */
const hitR = (b: Unit) => (b.kind === 'tower' ? (b.isKing ? TOWERS.king.hitRadius : TOWERS.guard.hitRadius) : b.radius);
export const gap = (a: Unit, b: Unit) => dist(a.x, a.y, b.x, b.y) - a.radius - hitR(b);

/**
 * Whether `u` is allowed (and able) to attack `t` at all. `locked`: `t` is already u's target, so forest
 * concealment does not make u lose it (it only stops new targets being picked).
 */
export function canTarget(u: Unit, t: Unit, locked = false): boolean {
  if (u.chaos) {
    // Hỗn loạn: only its own side's shikigami and Đại Linh are valid targets
    if (!t.alive || t === u || t.side !== u.side || t.spirit > 0 || t.kind === 'tower' || t.dormant > 0) return false;
    if (!u.stats.targets.includes(t.kind)) return false;
    return t.kind !== 'shikigami' || u.stats.targetLayers.includes(t.layer);
  }
  if (!t.alive || t.side === u.side || t.spirit > 0 || t.ghost) return false;
  const sees = u.detect && u.silenced <= 0;
  if (t.invisible && !sees && t.exposed <= 0) return false;
  if (t.burrowed && !sees) return false;
  if (!u.stats.targets.includes(t.kind) && !(extraTarget && extraTarget(u, t))) return false;
  if (u.kind === 'totem' && t.kind === 'tower') return false; // Đại Linh never hit shrines (they may fight shikigami and other Đại Linh)
  if (t.kind === 'shikigami' && !u.stats.targetLayers.includes(t.layer)) return false;
  const forest = activeForest();
  if (!locked && t.exposed <= 0 && forest.canTarget && !forest.canTarget(u, t)) return false;
  return true;
}

/** Whether `t` is within striking distance of `u` (with a small buffer to avoid jitter). */
export function inRange(u: Unit, t: Unit, buffer = 0) {
  return gap(u, t) <= u.stats.range + u.rangeBonus + buffer;
}

/** Seconds a unit stays committed to a freshly chosen unit target before it may switch to another. */
const LOCK_TIME = 1.5;
/** A new target must be this much closer (tiles) than the current one to win once the lock is over. */
const SWITCH_MARGIN = 1.5;

/**
 * Pick a target. Nearest valid enemy within sight, with strong commitment so units do not dither:
 * - a freshly chosen unit target is kept for LOCK_TIME seconds (unless it dies or leaves sight);
 * - afterwards another target must be clearly closer (SWITCH_MARGIN) to take over;
 * - a target that walks into a forest stays locked (concealment only hides new targets).
 * With nothing in sight, mobile units march on their lane's shrine: the guard shrine on their side of the
 * arena (left/right), or the king once that guard has fallen. Static units only look within range.
 */
/** A swimmer in the river beside the bridge that a short-ranged walker cannot get to: chasing it just parks the unit on the bank. */
function unreachable(u: Unit, t: Unit) {
  return u.kind === 'shikigami' && !ignoresRiver(u) && u.stats.range < 2.5 && t.y > ARENA.riverTop && t.y < ARENA.riverBottom
    && !onBridge(t.x) && gap(u, t) > u.stats.range + 0.3;
}

export function findTarget(w: World, u: Unit): Unit | null {
  const mobile = u.kind === 'shikigami';
  const sight = mobile ? u.stats.sight : u.stats.range + 0.3;
  let cur = u.target && canTarget(u, u.target, true) ? u.target : null;
  if (cur && unreachable(u, cur)) cur = null;
  if (cur && gap(u, cur) > sight + (mobile ? 3 : 0.3)) cur = null; // chase a locked target a bit beyond sight
  if (cur && cur.kind !== 'tower' && w.time - u.targetSince < LOCK_TIME) return cur;
  let best: Unit | null = null;
  let bestD = Infinity;
  for (const t of w.units) {
    if (t !== cur && !canTarget(u, t)) continue;
    if (unreachable(u, t)) continue;
    const d = gap(u, t);
    if (d > sight) continue;
    // Units prefer attacking units over buildings when both are close (except building-only units).
    let score = d + (t.isBuilding && u.stats.targets.includes('shikigami') ? 0.75 : 0);
    if (t === cur) score -= SWITCH_MARGIN;
    if (score < bestD) {
      bestD = score;
      best = t;
    }
  }
  if (!best && mobile) best = laneTower(w, u, cur);
  if (best !== u.target) u.targetSince = w.time;
  return best;
}

/** The enemy shrine a unit with nothing in sight walks to: its lane's guard, else the king. */
function laneTower(w: World, u: Unit, cur: Unit | null): Unit | null {
  if (cur && cur.kind === 'tower') return cur; // stay committed while it stands
  const towers = w.units.filter((t) => t.kind === 'tower' && canTarget(u, t));
  if (!towers.length) return null;
  const left = u.x < ARENA.width / 2;
  const guard = towers.find((t) => !t.isKing && (t.x < ARENA.width / 2) === left);
  if (guard) return guard;
  const king = towers.find((t) => t.isKing);
  if (king) return king;
  return towers.reduce((a, b) => (gap(u, a) <= gap(u, b) ? a : b));
}

/** Enemies of `side` within radius of a point, optionally filtered. */
export function enemiesInRadius(w: World, side: number, x: number, y: number, r: number, filter?: (t: Unit) => boolean): Unit[] {
  const out: Unit[] = [];
  for (const t of w.units) {
    if (!t.alive || t.side === side || t.spirit > 0) continue;
    if (dist(x, y, t.x, t.y) - t.radius > r) continue;
    if (filter && !filter(t)) continue;
    out.push(t);
  }
  return out;
}

export function alliesInRadius(w: World, side: number, x: number, y: number, r: number, filter?: (t: Unit) => boolean): Unit[] {
  const out: Unit[] = [];
  for (const t of w.units) {
    if (!t.alive || t.side !== side) continue;
    if (dist(x, y, t.x, t.y) - t.radius > r) continue;
    if (filter && !filter(t)) continue;
    out.push(t);
  }
  return out;
}
