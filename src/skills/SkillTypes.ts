import type { Unit, SkillRuntime } from '../entities/Unit';
import type { World } from '../combat/World';

export interface AttackCtx {
  target: Unit;
  damage: number;
  /** skip the normal attack resolution (skill replaced it) */
  cancel?: boolean;
  /** stun seconds applied on hit */
  stun?: number;
  /** the hit was carried by a projectile (Tản Yêu ignores those) */
  projectile?: boolean;
  /** projectile look override for this attack */
  style?: string;
}

/**
 * A skill is a bag of optional hooks. Add a new mechanic by writing one of these
 * and registering it in SkillRegistry; then reference its id from data/cards.ts.
 */
export interface SkillImpl {
  /** The skill draws its own attack visual: skip the generic ring/cone flash and attack animation. */
  customFx?: boolean;
  onSpawn?(w: World, u: Unit, s: SkillRuntime): void;
  onUpdate?(w: World, u: Unit, s: SkillRuntime, dt: number): void;
  onBeforeAttack?(w: World, u: Unit, s: SkillRuntime, ctx: AttackCtx): void;
  onHit?(w: World, u: Unit, s: SkillRuntime, target: Unit, dealt: number, ctx: AttackCtx): void;
  onKill?(w: World, u: Unit, s: SkillRuntime, victim: Unit, overkillBase: number): void;
  onDamaged?(w: World, u: Unit, s: SkillRuntime, amount: number, source: Unit): void;
  /** Damage about to be taken by `u` (after takenMul, before shields); return the new amount. */
  /** an enemy shikigami died (called on every living unit of the other side) */
  onEnemyDeath?(w: World, u: Unit, s: SkillRuntime, victim: Unit): void;
  modifyIncoming?(w: World, u: Unit, s: SkillRuntime, amount: number, source: Unit | null): number;
  /** `victim` (u itself or an ally of u) is about to die. Return true if this skill saved it. Lower deathPriority runs first. */
  saveFromDeath?(w: World, u: Unit, s: SkillRuntime, victim: Unit): boolean;
  deathPriority?: number;
  /** After u took damage of any kind (before the death check). */
  afterDamaged?(w: World, u: Unit, s: SkillRuntime): void;
  /** u really died. */
  onDeath?(w: World, u: Unit, s: SkillRuntime): void;
  /** u woke up from a dormant state that this skill started. */
  onRevive?(w: World, u: Unit, s: SkillRuntime): void;
  /** A charge (xung kích) state of u was interrupted (Thực Phát Quỷ's smoke). */
  onChargeBreak?(w: World, u: Unit, s: SkillRuntime): void;
  onAllyDamaged?(w: World, u: Unit, s: SkillRuntime, ally: Unit, amount: number, source: Unit): void;
}
