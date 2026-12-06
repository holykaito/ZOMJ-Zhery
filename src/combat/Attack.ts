import type { Unit } from '../entities/Unit';
import type { World } from './World';
import type { AttackCtx } from '../skills/SkillTypes';
import { SKILLS } from '../skills/SkillRegistry';
import { canTarget, enemiesInRadius } from './Targeting';
import { angleDiff, dist } from '../core/math';
import { addStatus } from './StatusSystem';
import type { Projectile } from '../entities/Projectile';
import { datan2 } from '../core/dmath';

/** Resolve one basic attack of `u` against `t`, honouring shape (single/splash/cone/self) and skills. */
export function performAttack(w: World, u: Unit, t: Unit) {
  const ctx: AttackCtx = { target: t, damage: u.stats.damage * u.dmgMul };
  u.attackCount++;
  u.lastAttackAt = w.time;
  for (const s of u.active) SKILLS[s.id]?.onBeforeAttack?.(w, u, s, ctx);
  if (!u.skills.some((s) => SKILLS[s.id]?.customFx && s.id === 'flower_field')) w.emit({ type: 'attack', id: u.id, targetId: t.id });
  if (ctx.cancel) return;

  const st = u.stats;
  const quiet = u.skills.some((s) => SKILLS[s.id]?.customFx);
  if (st.attackShape === 'cone') {
    const ang = datan2(t.y - u.y, t.x - u.x);
    const half = ((st.coneAngle ?? 45) * Math.PI) / 180;
    const reach = Math.max(st.aoeRadius, st.range + u.radius);
    if (!quiet) w.emit({ type: 'fx', fx: half >= Math.PI / 2 - 0.01 ? 'slash' : 'cone', x: u.x, y: u.y, r: reach, angle: ang, spread: half, side: u.side, color: u.color });
    for (const e of enemiesInRadius(w, u.side, u.x, u.y, reach, (e) => canTarget(u, e))) {
      const a = datan2(e.y - u.y, e.x - u.x);
      if (e !== t && Math.abs(angleDiff(a, ang)) > half) continue;
      hit(w, u, e, ctx);
    }
    return;
  }
  if (st.attackShape === 'self') {
    if (!quiet) w.emit({ type: 'fx', fx: 'ring', x: u.x, y: u.y, r: st.aoeRadius, side: u.side, color: u.color });
    for (const e of enemiesInRadius(w, u.side, u.x, u.y, st.aoeRadius, (e) => canTarget(u, e))) hit(w, u, e, ctx);
    return;
  }

  const land = (tx: number, ty: number, target: Unit | null) => {
    if (st.attackShape === 'splash' && st.aoeRadius > 0) {
      if (u.cardId === 'thuvo') w.emit({ type: 'fx', fx: 'explode', x: tx, y: ty, r: st.aoeRadius, side: u.side, color: 0xff8a2a });
      else if (u.cardId === 'ngoctao') w.emit({ type: 'fx', fx: 'curse', x: tx, y: ty, r: st.aoeRadius, side: u.side, color: 0xb04aff });
      else if (u.cardId === 'hadong') w.emit({ type: 'fx', fx: 'splash', x: tx, y: ty, r: st.aoeRadius, side: u.side, color: 0x6fd0ff });
      else if (u.cardId !== 'bachdongtu' && u.cardId !== 'ngusoantan') w.emit({ type: 'fx', fx: 'ring', x: tx, y: ty, r: st.aoeRadius, side: u.side, color: u.color });
      for (const e of enemiesInRadius(w, u.side, tx, ty, st.aoeRadius, (e) => canTarget(u, e) || e === target)) hit(w, u, e, ctx);
      if (u.chaos && target && target.alive && target.side === u.side) hit(w, u, target, ctx);
    } else if (target && target.alive) {
      hit(w, u, target, ctx);
    }
  };

  if (st.projectileSpeed > 0) {
    w.addProjectile({
      side: u.side, x: u.x, y: u.y - (u.flying ? 0.6 : 0.2), speed: st.projectileSpeed, target: t, tx: t.x, ty: t.y,
      color: u.color, ox: u.x, oy: u.y, style: (ctx.style as Projectile['style']) ?? PROJ_STYLE[u.cardId] ?? (u.kind === 'tower' ? 'ofuda' : u.cardId === 'tuyetnu' ? 'ice' : u.cardId === 'bachlang' ? 'arrow' : u.cardId === 'thuvo' ? 'bomb' : u.cardId === 'hoangxuyen' ? 'shark' : u.kind === 'totem' ? 'rock' : 'orb'),
      onArrive: (p) => {
        ctx.projectile = true;
        land(p.tx, p.ty, p.target);
      },
    });
  } else {
    land(t.x, t.y, t);
  }
}

/** Apply damage + on-hit effects from an attack to a single enemy. */
const PROJ_STYLE: Record<string, Projectile['style']> = { hadong: 'water', lyngu: 'water', kimnguco: 'bubble', cungquybinh: 'arrow', kimngu: 'bubble', tram: 'feather', hoaphung: 'fire', daomo: 'wisp', toaphu: 'bluefire', sontho: 'carrot', batnha: 'mask', minhvuong: 'peacock', hoadieu: 'bird', hongdiep: 'leaf', khongtuoc: 'peacock', chamnu: 'needle', nguyetma: 'moon', thietthu: 'coin', diemma: 'mask', hoang: 'star', phanquan: 'ofuda', ngusoantan: 'none', bachmucquy: 'orb', codocsu: 'moth', thucphatquy: 'wisp', vunu: 'raindrop', yenyenla: 'smoke', battuonghothien: 'coin', battrihoa: 'butterfly' };

export function hit(w: World, u: Unit, e: Unit, ctx: AttackCtx, mul = 1) {
  if (!e.alive) return;
  let dmg = ctx.damage * mul;
  if (e.isBuilding && u.stats.buildingMul) dmg *= u.stats.buildingMul;
  const wasAlive = e.alive;
  const dealt = w.damage(u, e, dmg, { projectile: ctx.projectile });
  if (ctx.stun && e.alive) addStatus(e, 'stun', ctx.stun, 1, u.id);
  for (const s of u.active) SKILLS[s.id]?.onHit?.(w, u, s, e, dealt, ctx);
  if (wasAlive && !e.alive && u.alive) {
    for (const s of u.active) SKILLS[s.id]?.onKill?.(w, u, s, e, dmg);
  }
}

export const distU = (a: Unit, b: Unit) => dist(a.x, a.y, b.x, b.y);
