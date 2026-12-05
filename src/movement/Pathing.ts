import { ARENA } from '../data/config';
import type { Unit } from '../entities/Unit';

const RT = ARENA.riverTop;
const RB = ARENA.riverBottom;

/** -1 enemy half (top), 0 river band, 1 player half (bottom). */
export const bandOf = (y: number) => (y < RT ? -1 : y > RB ? 1 : 0);

export const nearestBridge = (x: number) =>
  ARENA.bridges.reduce((best, b) => (Math.abs(b - x) < Math.abs(best - x) ? b : best), ARENA.bridges[0]);

export const onBridge = (x: number) => ARENA.bridges.some((b) => Math.abs(x - b) <= ARENA.bridgeHalfWidth);

/** Units that do not need bridges. */
export const ignoresRiver = (u: Unit) => u.stats.movement === 'air' || u.stats.movement === 'water' || u.stats.movement === 'burrow';

/**
 * Next waypoint for `u` walking toward (tx, ty).
 * Ground units heading to the other side of the river route through the nearest bridge:
 * walk to the bridge mouth, cross straight along the bridge, then head to the target.
 */
export function nextWaypoint(u: Unit, tx: number, ty: number): { x: number; y: number } {
  if (ignoresRiver(u)) return { x: tx, y: ty };
  const ub = bandOf(u.y);
  const tb = bandOf(ty);
  if (ub === tb && ub !== 0) return { x: tx, y: ty };
  // Target swimming in the river away from the decks: walk to the bank right next to it instead.
  if (tb === 0 && !onBridge(tx) && ub !== 0) return { x: tx, y: ub < 0 ? RT - 0.05 : RB + 0.05 };

  if (ub === 0 && !onBridge(u.x)) {
    // Standing right on the bank line next to the water (not on a deck): treat it as that bank.
    // Object.create keeps the class getters (radius, flying…); a `{ ...u }` copy dropped them and made the
    // waypoint NaN, which then spread through collisions to the shrines and hid every sprite on screen.
    const bank = Object.create(u) as Unit;
    bank.y = u.y < (RT + RB) / 2 ? RT - 0.01 : RB + 0.01;
    const wp = nextWaypoint(bank, tx, ty);
    u.bridgeX = bank.bridgeX;
    u.crossing = bank.crossing;
    return wp;
  }
  if (ub === 0) {
    // On a bridge: walk off toward the target's side.
    const bx = nearestBridge(u.x);
    if (tb === 0) return { x: tx, y: ty };
    return { x: bx, y: tb < 0 ? RT - 0.6 : RB + 0.6 };
  }

  // On a bank, target on other side (or on a bridge).
  const bx = tb === 0 ? nearestBridge(tx) : pickBridge(u, tx);
  u.bridgeX = bx;
  const mouthY = ub < 0 ? RT - 0.35 : RB + 0.35;
  // Anywhere across the deck width counts as lined up (with a little extra once committed), so a
  // crowd at the mouth does not bounce units between "go to the mouth" and "cross".
  const lim = ARENA.bridgeHalfWidth - Math.min(u.radius, 0.5) - 0.05;
  // Units already standing at the mouth anywhere over the deck may cross too: two wide units arriving side by
  // side used to push each other just outside the "lined up" band and wait at the bridge head forever.
  const atMouth = Math.abs(u.y - mouthY) < 0.45 && Math.abs(u.x - bx) <= ARENA.bridgeHalfWidth - 0.1;
  const lined = atMouth || Math.abs(u.x - bx) <= lim * (u.crossing ? 1.15 : 0.8);
  if (!lined || Math.abs(u.y - mouthY) > 2.5) {
    u.crossing = false;
    return { x: bx + Math.max(-lim * 0.5, Math.min(lim * 0.5, u.x - bx)), y: mouthY };
  }
  u.crossing = true;
  if (tb === 0) return { x: tx, y: ty };
  return { x: bx + Math.max(-lim * 0.6, Math.min(lim * 0.6, u.x - bx)), y: ub < 0 ? RB + 0.8 : RT - 0.8 };
}

/** Choose the bridge with the shortest total walk, sticking with the one already chosen unless the other is clearly shorter. */
function pickBridge(u: Unit, tx: number) {
  let best = ARENA.bridges[0];
  let bestCost = Infinity;
  for (const b of ARENA.bridges) {
    const cost = Math.abs(u.x - b) + Math.abs(tx - b) - (b === u.bridgeX ? 2 : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = b;
    }
  }
  return best;
}

/** Keep ground units out of the water: push them back to the bank or onto the bridge deck. */
export function constrainToLand(u: Unit, prevY: number) {
  if (ignoresRiver(u) || u.kind !== 'shikigami') return;
  if (u.y <= RT || u.y >= RB) return;
  for (const b of ARENA.bridges) {
    if (Math.abs(u.x - b) <= ARENA.bridgeHalfWidth) {
      const lim = ARENA.bridgeHalfWidth - Math.min(u.radius, 0.5);
      u.x = Math.max(b - lim, Math.min(b + lim, u.x));
      return;
    }
  }
  // In water and not on a bridge: return to the bank it came from.
  u.y = bandOf(prevY) < 0 || (bandOf(prevY) === 0 && u.y < (RT + RB) / 2) ? RT - 0.001 : RB + 0.001;
}
