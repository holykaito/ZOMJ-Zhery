import type { Unit } from '../entities/Unit';
import type { Status, StatusType } from '../entities/Status';
import { isDebuff } from '../entities/Status';
import type { World } from './World';
import { ARENA } from '../data/config';
import { modsUnitMul } from './StageMods';
import { canTarget } from './Targeting';

/** Water movers inside the river: +1 tile attack range and +10% damage. */
export const RIVER_BONUS = { range: 1, damage: 0.1 };

/** Add or refresh a status. Same key refreshes duration and keeps the strongest value. */
export function addStatus(u: Unit, type: StatusType, duration: number, value: number, sourceId: number, key: string = type) {
  if (!u.alive || u.spirit > 0) {
    if (u.spirit > 0 && isDebuff({ type } as Status)) return;
  }
  // Towers can be shielded but ignore crowd control.
  if (u.kind !== 'shikigami' && type === 'morph') return;
  if (u.kind === 'tower' && (type === 'mute' || type === 'taunt')) return;
  if (u.kind === 'tower' && (type === 'stun' || type === 'root' || type === 'slow' || type === 'atkSlow')) return;
  if (type === 'root' && u.silenced <= 0 && (u.hasSkill('unrootable') || u.skill('ram_state')?.mem.on)) return;
  if (u.dormant > 0 && isDebuff({ type } as Status)) return;
  // Đại Thiên Cẩu's wind guard eats the first crowd-control effect.
  if (type === 'stun' || type === 'sleep' || type === 'root' || type === 'morph' || type === 'chaos' || type === 'mute') {
    const wg = u.skill('wind_guard');
    if (wg && !wg.mem.broke && !u.statuses.some((s) => s.key === key)) {
      wg.mem.broke = 1;
      return;
    }
  }
  const ex = u.statuses.find((s) => s.key === key);
  if (ex) {
    ex.remaining = Math.max(ex.remaining, duration);
    ex.value = Math.max(ex.value, value);
    ex.sourceId = sourceId;
    return;
  }
  u.statuses.push({ type, key, remaining: duration, value, sourceId, tick: 0 });
}

export function removeStatuses(u: Unit, pred: (s: Status) => boolean): number {
  const before = u.statuses.length;
  u.statuses = u.statuses.filter((s) => !pred(s));
  return before - u.statuses.length;
}

/** Tick durations, burns, and recompute the unit's modifiers. */
export function updateStatuses(w: World, u: Unit, dt: number) {
  let asleep = false, rangeUp = 0, moveMul = 1, atkSpdMul = 1, dmgMul = 1, takenMul = 1, healMul = 1, stunned = false, rooted = false, morphed = false, chaos = false, pine = false, bun = false, muted = false, rangedTaken = 1, tauntSrc: Unit | null = null;
  for (const s of u.statuses) {
    s.remaining -= dt;
    switch (s.type) {
      case 'slow': moveMul *= 1 - s.value; atkSpdMul *= 1 - s.value; break;
      case 'stun': stunned = true; break;
      case 'sleep': stunned = true; asleep = true; break;
      case 'atkSlow': atkSpdMul *= 1 - s.value; break;
      case 'root': rooted = true; break;
      case 'healCut': healMul *= 1 - s.value; break;
      case 'atkUp': dmgMul *= 1 + s.value; break;
      case 'hasteAtk': atkSpdMul *= 1 + s.value; break;
      case 'hasteMove': moveMul *= 1 + s.value; break;
      case 'defUp': takenMul *= 1 - s.value; break;
      case 'morph': morphed = true; if (s.value === 2) pine = true; if (s.value === 3) bun = true; break;
      case 'mute': muted = true; break;
      case 'taunt': { const src = w.getUnit(s.sourceId); if (src && src.alive && canTarget(u, src)) tauntSrc = src; break; }
      case 'slowMove': moveMul *= 1 - s.value; break;
      case 'rangedDef': rangedTaken *= 1 - s.value; break;
      case 'chaos': chaos = true; break;
      case 'poison': {
        s.tick = (s.tick ?? 0) + dt;
        if (s.tick >= 0.5) {
          s.tick -= 0.5;
          w.damage(w.getUnit(s.sourceId), u, u.maxHp * s.value, { dot: true });
        }
        break;
      }
      case 'vuln': takenMul *= 1 + s.value; break;
      case 'weaken': dmgMul *= 1 - s.value; break;
      case 'rangeUp': rangeUp = Math.max(rangeUp, s.value); break;
      case 'burn': {
        s.tick = (s.tick ?? 0) + dt;
        if (s.tick >= 0.5) {
          s.tick -= 0.5;
          const src = w.getUnit(s.sourceId);
          w.damage(src, u, s.value * 0.5, { dot: true });
        }
        break;
      }
    }
  }
  u.statuses = u.statuses.filter((s) => s.remaining > 0);
  u.exposed = Math.max(0, u.exposed - dt);
  u.silenced = Math.max(0, u.silenced - dt);
  const inRiver = u.stats.movement === 'water' && u.y > ARENA.riverTop && u.y < ARENA.riverBottom;
  u.rangeBonus = (inRiver ? RIVER_BONUS.range : 0) + rangeUp;
  if (inRiver) dmgMul *= 1 + RIVER_BONUS.damage;
  const m = modsUnitMul(w, u);
  moveMul *= m.move; atkSpdMul *= m.atkSpd; dmgMul *= m.dmg; takenMul *= m.taken;
  const x = w.ext?.unitMul?.(w, u);
  if (x) { moveMul *= x.move; atkSpdMul *= x.atkSpd; dmgMul *= x.dmg; takenMul *= x.taken; }
  u.moveMul = moveMul;
  u.atkSpdMul = Math.max(0.2, atkSpdMul);
  u.dmgMul = dmgMul;
  u.takenMul = takenMul;
  u.healMul = healMul;
  u.stunned = stunned;
  u.asleep = asleep;
  u.rooted = rooted;
  u.morphed = morphed;
  u.morphPine = pine;
  u.morphBun = bun;
  u.muted = muted && u.kind !== 'tower';
  u.rangedTakenMul = rangedTaken;
  if (tauntSrc) { u.forcedTarget = tauntSrc; u.taunted = true; }
  else if (u.taunted) { u.taunted = false; u.forcedTarget = null; }
  u.chaos = chaos && u.kind === 'shikigami';
}
