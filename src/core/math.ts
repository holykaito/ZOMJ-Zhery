import { datan2 } from './dmath';
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.sqrt(dist2(ax, ay, bx, by));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Angle difference in radians, normalised to [-PI, PI]. */
export function angleDiff(a: number, b: number) {
  const d = a - b;
  if (!Number.isFinite(d)) return 0; // a NaN/Infinity angle must never loop forever
  return d - Math.PI * 2 * Math.floor((d + Math.PI) / (Math.PI * 2));
}

/**
 * Map a velocity vector to one of 8 sprite-sheet rows.
 * Row order: 0 S, 1 SE, 2 E, 3 NE, 4 N, 5 NW, 6 W, 7 SW (screen y grows downward).
 */
export function directionRow(vx: number, vy: number): number {
  const deg = (datan2(vy, vx) * 180) / Math.PI;
  return (((Math.round((90 - deg) / 45) % 8) + 8) % 8);
}
