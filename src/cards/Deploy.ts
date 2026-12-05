import { ARENA } from '../data/config';
import type { CardDef } from '../data/types';
import type { World } from '../combat/World';
import { dist } from '../core/math';

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * Rectangles (in tiles) where `side` may place units. Own half, plus a pocket on the
 * enemy side of any lane whose enemy guard tower has fallen.
 */
export function deployRects(w: World, side: 0 | 1): Rect[] {
  const W = ARENA.width, H = ARENA.height;
  // The forest band beside our own bank stays closed until the enemy guard shrine on that lane has fallen.
  const fd = ARENA.forests[0] ? ARENA.forests[0].h : 0;
  const rects: Rect[] = side === 0
    ? [{ x: 0, y: ARENA.riverBottom + fd, w: W, h: H - ARENA.riverBottom - fd }]
    : [{ x: 0, y: 0, w: W, h: ARENA.riverTop - fd }];
  const enemy = 1 - side;
  const guards = w.towers(enemy).filter((t) => !t.isKing);
  for (const lane of [0, 1]) {
    const lx = lane === 0 ? 0 : W / 2;
    const alive = guards.some((g) => (g.x < W / 2 ? 0 : 1) === lane);
    if (alive) continue;
    if (side === 0) rects.push({ x: lx, y: ARENA.riverTop - ARENA.pocketDepth, w: W / 2, h: ARENA.pocketDepth + (ARENA.riverBottom - ARENA.riverTop) + fd });
    else rects.push({ x: lx, y: ARENA.riverTop - fd, w: W / 2, h: ARENA.pocketDepth + (ARENA.riverBottom - ARENA.riverTop) + fd });
  }
  if (side === 0 && w.rules.mods?.deployNarrow) {
    // 2-5: only the middle of the field, and not right at the river
    const out: Rect[] = [];
    for (const r of rects) {
      const x0 = Math.max(r.x, 3), x1 = Math.min(r.x + r.w, 15), y0 = Math.max(r.y, ARENA.riverBottom + fd + 1.5);
      if (x1 > x0 && r.y + r.h > y0) out.push({ x: x0, y: y0, w: x1 - x0, h: r.y + r.h - y0 });
    }
    return out;
  }
  return rects;
}

export function canDeploy(w: World, side: 0 | 1, def: CardDef, x: number, y: number): boolean {
  if (x < 0.3 || x > ARENA.width - 0.3 || y < 0.3 || y > ARENA.height - 0.3) return false;
  if (def.type === 'spell') {
    // Tục Mệnh only works in our own territory or next to one of our units
    if (def.spell?.effect === 'rebirth') {
      if (deployRects(w, side).some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h)) return true;
      const reach = (def.spell.radius ?? 3) + 0.5;
      return w.units.some((a) => a.side === side && a.alive && dist(a.x, a.y, x, y) <= reach);
    }
    return true;
  }
  // Ground units cannot be dropped into the water (unless they are on a bridge or are water/air/burrow movers).
  const mv = def.unit?.movement ?? 'ground';
  if (y > ARENA.riverTop && y < ARENA.riverBottom && mv === 'ground' && def.type === 'shikigami') {
    if (!ARENA.bridges.some((b) => Math.abs(b - x) <= ARENA.bridgeHalfWidth - 0.2)) return false;
  }
  if (def.type === 'totem' && y > ARENA.riverTop && y < ARENA.riverBottom) return false;
  const onBamboo = def.id === 'vannien' && w.bamboo.some((b) => b.side === side && dist(b.x, b.y, x, y) <= 1.1);
  const inside = onBamboo || deployRects(w, side).some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (!inside) return false;
  for (const b of w.units) {
    if (b.isBuilding && dist(b.x, b.y, x, y) < b.radius + 0.25) return false;
  }
  return true;
}
