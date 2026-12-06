import type { Unit } from './Unit';

export interface Projectile {
  id: number;
  side: 0 | 1;
  x: number;
  y: number;
  speed: number;
  /** homing target; if it dies the projectile flies to its last position */
  target: Unit | null;
  tx: number;
  ty: number;
  color: number;
  style: 'orb' | 'arrow' | 'ofuda' | 'ofuda_blue' | 'ice' | 'rock' | 'bomb' | 'shark' | 'water' | 'feather' | 'fire' | 'fireball' | 'imp' | 'wisp' | 'bluefire' | 'carrot' | 'crescent' | 'mask' | 'peacock' | 'bird' | 'lantern' | 'moon' | 'tide' | 'leaf' | 'star' | 'soundwave' | 'needle' | 'petal' | 'snowball' | 'bubble' | 'coin' | 'butterfly' | 'smoke' | 'moth' | 'raindrop' | 'none';
  /** launch point, for arcing projectiles (bombs) */
  ox?: number;
  oy?: number;
  /** Called once on arrival. */
  onArrive: (p: Projectile) => void;
  /** Optional per-step hook (e.g. Phù Chú hits the first enemy it touches). Return true to stop. */
  onStep?: (p: Projectile) => boolean;
  done: boolean;
}
