import type { Unit } from '../entities/Unit';
import type { World } from '../combat/World';
import { ARENA } from '../data/config';
import { clamp } from '../core/math';
import { modsTerrainMul } from '../combat/StageMods';
import { nextWaypoint, constrainToLand, bandOf } from './Pathing';
import { hyp } from '../core/dmath';

/** Move a unit toward a point using bridge-aware pathing. Returns true when it actually moved. */
/**
 * Obstacle avoidance: bend the desired direction (dx, dy) around buildings (towers, totems) and
 * allies that are standing still (attacking, deploying, stunned) when they sit on the path ahead.
 * The unit keeps the side it picked for an obstacle so it does not jitter left/right.
 */
export function steer(w: World, u: Unit, dx: number, dy: number, target?: Unit | null): [number, number] {
  if (u.flying || u.burrowed || u.stats.movement === 'burrow') return [dx, dy];
  const nx = -dy, ny = dx; // left-hand normal of the heading
  let ax = 0, ay = 0;
  let closest: Unit | null = null;
  let closestAlong = Infinity;
  for (const o of w.units) {
    if (!o.alive || o === u || o === target || o.flying || o.burrowed) continue;
    const still = o.isBuilding || (o.side === u.side && (o.state === 'ATTACK' || o.deploying || o.stunned || o.rooted || o.stats.speed === 0));
    if (!still) continue;
    const ox = o.x - u.x, oy = o.y - u.y;
    const along = ox * dx + oy * dy;
    const look = 1.6 + o.radius + u.radius;
    if (along <= -0.2 || along > look) continue;
    const off = ox * nx + oy * ny; // >0: obstacle is on our left
    const clear = o.radius + u.radius + 0.12;
    if (Math.abs(off) >= clear) continue;
    let side: number;
    if (u.avoidId === o.id && u.avoidSide) side = u.avoidSide;
    else {
      if (Math.abs(off) > 0.05) side = off > 0 ? -1 : 1;
      else {
        // Dead centre: go round on the side facing the middle of the arena (more room), else by id.
        const toMid = (ARENA.width / 2 - u.x) * nx;
        side = Math.abs(toMid) > 0.1 ? Math.sign(toMid) : u.id % 2 ? 1 : -1;
      }
      // Never steer into the arena wall.
      const ex = u.x + nx * side * clear;
      if (ex < u.radius + 0.2 || ex > ARENA.width - u.radius - 0.2) side = -side;
    }
    const weight = (1.2 - Math.max(0, along) / look) * (1.3 - Math.abs(off) / clear) * (o.isBuilding ? 2 : 1.2);
    ax += nx * side * weight;
    ay += ny * side * weight;
    if (along < closestAlong) {
      closestAlong = along;
      closest = o;
      u.avoidSide = side;
    }
  }
  if (!closest) {
    u.avoidId = 0;
    u.avoidSide = 0;
    return [dx, dy];
  }
  u.avoidId = closest.id;
  let rx = dx + ax * 1.6, ry = dy + ay * 1.6;
  // Don't walk backwards while going round.
  const fwd = rx * dx + ry * dy;
  if (fwd < 0) {
    rx -= dx * fwd;
    ry -= dy * fwd;
  }
  const l = hyp(rx, ry) || 1;
  return [rx / l, ry / l];
}

export function moveToward(w: World, u: Unit, tx: number, ty: number, dt: number, target?: Unit | null): boolean {
  if (u.rooted || u.stunned || u.stats.speed <= 0) {
    u.vx = 0;
    u.vy = 0;
    return false;
  }
  const wp = nextWaypoint(u, tx, ty);
  const dx = wp.x - u.x;
  const dy = wp.y - u.y;
  const d = hyp(dx, dy);
  if (d < 0.02) {
    u.vx = u.vy = 0;
    return false;
  }
  let speed = u.stats.speed * u.moveMul * modsTerrainMul(w, u);
  // Water movers are faster inside the river.
  if (u.stats.movement === 'water' && bandOf(u.y) === 0) speed *= 1 + (u.skill('devour_buffs')?.params.riverSpeed ?? 0.3);
  const step = Math.min(d, speed * dt);
  // Stuck watchdog: if we barely moved for a second, try going round the other way.
  u.stuckT += dt;
  if (u.stuckT >= 1) {
    const moved = hyp(u.x - u.stuckX, u.y - u.stuckY);
    if (moved < speed * 0.25 && u.avoidId) u.avoidSide = -u.avoidSide || 1;
    u.stuckT = 0;
    u.stuckX = u.x;
    u.stuckY = u.y;
  }
  const [hx, hy] = steer(w, u, dx / d, dy / d, target);
  if (!Number.isFinite(hx) || !Number.isFinite(hy) || !Number.isFinite(step)) {
    u.vx = u.vy = 0;
    return false;
  }
  u.vx = hx * speed;
  u.vy = hy * speed;
  const prevY = u.y;
  u.x += hx * step;
  u.y += hy * step;
  constrainToLand(u, prevY);
  return true;
}

/** Soft collision: overlapping units push each other apart, weighted by mass. Buildings never move. */
export function resolveCollisions(w: World) {
  const us = w.units;
  for (let i = 0; i < us.length; i++) {
    const a = us[i];
    if (!a.alive || a.burrowed) continue;
    for (let j = i + 1; j < us.length; j++) {
      const b = us[j];
      if (!b.alive || b.burrowed) continue;
      if (a.isBuilding && b.isBuilding) continue;
      // Air only collides with air; ground collides with ground and buildings.
      const aAir = a.flying, bAir = b.flying;
      if (aAir !== bAir) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dy * dy;
      if (!Number.isFinite(d2) || !Number.isFinite(min) || d2 >= min * min) continue;
      let d = Math.sqrt(d2);
      let nx = dx, ny = dy;
      if (d < 1e-4) {
        nx = (a.id % 2 ? 1 : -1) * 0.01;
        ny = 0.01;
        d = hyp(nx, ny);
      }
      nx /= d;
      ny /= d;
      const overlap = min - d;
      const ma = a.isBuilding ? Infinity : a.stats.mass;
      const mb = b.isBuilding ? Infinity : b.stats.mass;
      // Soft push: resolve 60% per frame so crowds flow instead of snapping.
      const push = overlap * 0.6;
      let fa: number, fb: number;
      if (ma === Infinity) { fa = 0; fb = 1; }
      else if (mb === Infinity) { fa = 1; fb = 0; }
      else if (a.side === b.side && a.moving !== b.moving) {
        // an ally walking past one that stands still (attacking): the one standing steps aside,
        // so crowds at bridge mouths and lanes don't jam
        fa = a.moving ? 0.15 : 0.85;
        fb = 1 - fa;
      } else { fa = mb / (ma + mb); fb = ma / (ma + mb); }
      const ay = a.y, by = b.y;
      a.x -= nx * push * fa;
      a.y -= ny * push * fa;
      b.x += nx * push * fb;
      b.y += ny * push * fb;
      if (fa) constrainToLand(a, ay);
      if (fb) constrainToLand(b, by);
    }
  }
  for (const u of us) {
    u.x = clamp(u.x, u.radius, ARENA.width - u.radius);
    u.y = clamp(u.y, u.radius, ARENA.height - u.radius);
  }
}
