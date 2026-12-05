// Deterministic math for the simulation. Online PvP runs the same match on two devices (lockstep), so every result must be
// bit-identical on every JS engine. + - * / and Math.sqrt are exactly specified by IEEE-754; Math.hypot/sin/cos/atan2 are not.
export const hyp = (x: number, y: number) => Math.sqrt(x * x + y * y);

const PI = Math.PI, TAU = Math.PI * 2, HALF = Math.PI / 2;

function sinCore(x: number): number { // |x| <= PI/2
  const x2 = x * x;
  return x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 + x2 * (-1 / 39916800))))));
}
export function dsin(x: number): number {
  if (!Number.isFinite(x)) return 0;
  let r = x - TAU * Math.round(x / TAU); // [-PI, PI]
  if (r > HALF) r = PI - r; else if (r < -HALF) r = -PI - r;
  return sinCore(r);
}
export const dcos = (x: number) => dsin(x + HALF);

function atanCore(z: number): number { // |z| <= 1
  // halve the angle twice so the series converges fast
  const a = z / (1 + Math.sqrt(1 + z * z));
  const b = a / (1 + Math.sqrt(1 + a * a));
  const b2 = b * b;
  return 4 * b * (1 + b2 * (-1 / 3 + b2 * (1 / 5 + b2 * (-1 / 7 + b2 * (1 / 9)))));
}
export function datan2(y: number, x: number): number {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
  if (x === 0 && y === 0) return 0;
  const ax = Math.abs(x), ay = Math.abs(y);
  const t = ay <= ax ? atanCore(ay / ax) : HALF - atanCore(ax / ay);
  const a = x < 0 ? PI - t : t;
  return y < 0 ? -a : a;
}
