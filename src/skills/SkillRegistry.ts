// All Shikigami / Totem skills. Each entry is referenced by id from data/cards.ts.
import type { SkillImpl, AttackCtx } from './SkillTypes';
import type { Unit } from '../entities/Unit';
import { addStatus, removeStatuses } from '../combat/StatusSystem';
import { isDebuff } from '../entities/Status';
import { alliesInRadius, enemiesInRadius, canTarget, gap } from '../combat/Targeting';
import { hit } from '../combat/Attack';
import { dist } from '../core/math';
import { ARENA } from '../data/config';
import { getCard } from '../data/cards';
import { datan2, dcos, dsin, hyp } from '../core/dmath';
import { ONI_SKILLS } from './OniSkills';

/** Timer helper: returns true every `interval` seconds. */
function every(mem: Record<string, any>, key: string, interval: number, dt: number, startFull = false): boolean {
  if (mem[key] === undefined) mem[key] = startFull ? interval : 0;
  mem[key] += dt;
  if (mem[key] >= interval) {
    mem[key] -= interval;
    return true;
  }
  return false;
}

/** Move a unit `k` tiles along (dx, dy), keeping it on the map and ground units out of the river. */
export function pushUnit(target: Unit, dx: number, dy: number, k: number) {
  const d = hyp(dx, dy) || 1;
  const nx = target.x + (dx / d) * k;
  const ny = target.y + (dy / d) * k;
  target.x = Math.max(0.4, Math.min(ARENA.width - 0.4, nx));
  if (target.stats.movement === 'ground' && ny > ARENA.riverTop && ny < ARENA.riverBottom && !ARENA.bridges.some((b) => Math.abs(b - target.x) < ARENA.bridgeHalfWidth)) {
    target.y = target.y < (ARENA.riverTop + ARENA.riverBottom) / 2 ? ARENA.riverTop : ARENA.riverBottom;
  } else target.y = Math.max(0.4, Math.min(ARENA.height - 0.4, ny));
}

/** Stat scale of a unit relative to its level-1 card (level and swarm scale), for skill numbers. */
const powerOf = (u: Unit) => u.stats.damage / (u.def?.unit?.damage || u.stats.damage || 1);
const hpPowerOf = (u: Unit) => u.stats.hp / (u.def?.unit?.hp || u.stats.hp || 1);
const sameBank = (a: Unit, b: Unit) =>
  (a.y <= ARENA.riverTop && b.y <= ARENA.riverTop) || (a.y >= ARENA.riverBottom && b.y >= ARENA.riverBottom);

function markMaple(w: { time: number }, u: Unit, s: { params: Record<string, number> }, t: Unit) {
  if (!t.alive || t.kind === 'tower') return;
  t.mapleUntil = w.time + s.params.duration;
  t.mapleDmg = s.params.damage * powerOf(u);
  t.mapleR = s.params.radius;
  t.mapleSrc = u.id;
}

const lowestHpAlly = (list: Unit[]) =>
  list.filter((a) => a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];

/** Hồ Hỏa etc: skill numbers on totems scale with level like their HP (they deal no attack damage). */
const powerOf0 = (u: Unit) => (u.def?.unit?.hp ? u.stats.hp / u.def.unit.hp : 1);

/** Tỳ Cầu: put `n` pups on the field just in front of the totem. */
function spawnPups(w: import('../combat/World').World, u: Unit, n: number) {
  const fwd = u.side === 0 ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const ox = n > 1 ? (i - (n - 1) / 2) * 0.9 : (w.rng.next() - 0.5) * 0.8;
    const p = w.spawnUnit(getCard('tieutycau'), u.side, Math.max(0.5, Math.min(ARENA.width - 0.5, u.x + ox)), u.y + fwd * (u.radius + 0.5), u.level);
    p.deployTimer = 0.35;
    w.emit({ type: 'fx', fx: 'emerge', x: p.x, y: p.y, side: u.side, color: 0xe8c070 });
  }
}

/** Bát Kỳ Đại Xà: put one Xà Ma on the field next to the lord (or on the spot where an ally fell). */
function spawnSerpent(w: import('../combat/World').World, u: Unit, ox: number, fwd: number, x?: number, y?: number) {
  const px = x ?? Math.max(0.5, Math.min(ARENA.width - 0.5, u.x + ox));
  const py = y ?? u.y + fwd * (u.radius + 0.7);
  const n = w.spawnUnit(getCard('xama'), u.side, px, py, u.level);
  n.deployTimer = 0.4;
  n.ownerId = u.id;
  w.emit({ type: 'fx', fx: 'emerge', x: n.x, y: n.y, side: u.side, color: 0xb04aff });
  const lord = u.active.find((x) => x.id === 'serpent_lord');
  if (lord) (lord.mem.stk ??= []).push(w.time);
}

function lordOf(w: import('../combat/World').World, u: Unit) {
  return w.getUnit(u.ownerId)?.active.find((x) => x.id === 'serpent_lord');
}

/** Kim Ngư Cơ + her goldfish share one counter: every 3rd attack also sends bubbles at 2 more targets. */
function goldfishStrike(w: import('../combat/World').World, u: Unit, s: any, ctx: AttackCtx) {
  s.mem.n = (s.mem.n ?? 0) + 1;
  if (s.mem.n % s.params.every !== 0) return;
  const t = ctx.target;
  const foes = enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e !== t && canTarget(u, e))
    .sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y)).slice(0, s.params.extra);
  for (const e of foes) {
    w.addProjectile({
      side: u.side, x: u.x, y: u.y - 0.3, speed: 11, target: e, tx: e.x, ty: e.y, color: 0xffb02a, ox: u.x, oy: u.y, style: 'bubble',
      onArrive: (p) => { if (p.target?.alive) hit(w, u, p.target, { target: p.target, damage: ctx.damage, projectile: true }); },
    });
  }
}

export const SKILLS: Record<string, SkillImpl> = {
  // Thiên Tà Quỷ Kim: allies nearby attack faster.
  aura_haste_atk: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami'))
        addStatus(a, 'hasteAtk', 0.4, s.params.value, u.id, 'aura_kim');
    },
  },
  // Sơn Thố: allies nearby move faster.
  aura_haste_move: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami'))
        addStatus(a, 'hasteMove', 0.4, s.params.value, u.id, 'aura_tho');
    },
  },
  // Sơn Thố: allies nearby hit harder and move faster.
  aura_buff: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami')) {
        if (s.params.atk) addStatus(a, 'atkUp', 0.4, s.params.atk, u.id, 'aura_tho_atk');
        if (s.params.move) addStatus(a, 'hasteMove', 0.4, s.params.move, u.id, 'aura_tho');
      }
    },
  },
  // Tọa Phu Đồng Tử: generate elixir at the cost of its own health.
  elixir_gen: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      w.addElixir(u.side, 1);
      w.emit({ type: 'fx', fx: 'elixir', x: u.x, y: u.y, side: u.side });
      w.damage(null, u, u.maxHp * s.params.hpCostPct, { spell: true, dot: true, noLink: true });
    },
  },
  // Huỳnh Thảo: each attack heals the most injured nearby ally.
  heal_on_attack: {
    onBeforeAttack(w, u, s) {
      const a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind !== 'tower'));
      if (a) {
        w.heal(a, s.params.amount * hpPowerOf(u));
        w.emit({ type: 'fx', fx: 'heal', x: a.x, y: a.y, x2: u.x, y2: u.y, side: u.side });
      }
    },
  },
  // Tiêu Đồ: link nearby allies; damage to any linked unit is split across the group (handled in World.damage).
  damage_link: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', 1, dt, true)) return;
      for (const a of w.units) if (a.linkOwner === u.id) a.linkOwner = 0;
      if (u.linkCutUntil > w.time) { s.mem.links = []; return; }
      const near = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a !== u && a.kind === 'shikigami' && !a.linkOwner && a.linkCutUntil <= w.time)
        .sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))
        .slice(0, s.params.maxLinks);
      for (const a of near) a.linkOwner = u.id;
      s.mem.links = near.map((a) => a.id);
    },
  },
  // Thiết Thử: attacks bounce to nearby enemies.
  chain: {
    onHit(w, u, s, target, _dealt, ctx) {
      if (ctx.target !== target) return; // only the primary hit chains
      const hitIds = new Set([target.id]);
      let from = target;
      let mul = 1;
      for (let i = 0; i < s.params.bounces; i++) {
        mul *= s.params.falloff;
        const next = enemiesInRadius(w, u.side, from.x, from.y, s.params.radius, (e) => !hitIds.has(e.id) && canTarget(u, e))
          .sort((a, b) => dist(from.x, from.y, a.x, a.y) - dist(from.x, from.y, b.x, b.y))[0];
        if (!next) break;
        hitIds.add(next.id);
        w.addProjectile({ side: u.side, x: from.x, y: from.y - 0.4, speed: 8, target: next, tx: next.x, ty: next.y, color: 0xffd34d, style: 'coin', ox: from.x, oy: from.y, onArrive: () => {} });
        w.emit({ type: 'fx', fx: 'explode', x: next.x, y: next.y, r: 0.7, side: u.side, color: 0xffd34d });
        const sub = { ...ctx, target: next };
        w.damage(u, next, ctx.damage * mul, {});
        void sub;
        from = next;
      }
    },
  },
  // Binh Dũng: periodically petrify (stun) nearby enemies.
  petrify_pulse: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const es = enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e.kind === 'shikigami' && !e.burrowed);
      w.emit({ type: 'fx', fx: 'petrify', x: u.x, y: u.y, r: s.params.radius, side: u.side });
      for (const e of es) addStatus(e, 'stun', s.params.duration, 1, u.id, 'petrify');
    },
  },
  // Độc Nhãn Tiểu Tăng: reflect part of the damage taken.
  thorns: {
    onDamaged(w, u, s, amount, source) {
      if (!source.alive) return;
      s.mem.auraAt = w.time; // renderer shows a golden aura while reflecting
      if (!s.mem.fxAt || w.time - s.mem.fxAt > 0.35) { s.mem.fxAt = w.time; w.emit({ type: 'fx', fx: 'glow', x: u.x, y: u.y, r: Math.max(0.7, u.radius * 1.3), side: u.side, color: 0xffd24a }); }
      w.damage(u, source, amount * s.params.pct, { reflect: true });
    },
  },
  // Tuyết Nữ: slow on hit.
  slow_on_hit: {
    onHit(_w, u, s, target) {
      if (target.alive) addStatus(target, 'slow', s.params.duration, s.params.value, u.id, 'snow');
    },
  },
  // Khuyển Thần: pick a ward on spawn; when it is attacked, rush the attacker.
  guardian_bond: {
    onSpawn(w, u, s) {
      const ward = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a !== u && a.kind === 'shikigami')
        .sort((a, b) => dist(u.x, u.y, a.x, a.y) - dist(u.x, u.y, b.x, b.y))[0];
      s.mem.ward = ward?.id ?? 0;
      if (ward) w.emit({ type: 'fx', fx: 'link', x: u.x, y: u.y, x2: ward.x, y2: ward.y, side: u.side });
    },
    onAllyDamaged(w, u, s, ally, _amount, source) {
      if (ally.id !== s.mem.ward || u.deploying) return;
      addStatus(u, 'hasteMove', s.params.duration, s.params.speedBuff, u.id, 'bond');
      if (canTarget(u, source) && u.forcedTarget !== source) {
        u.forcedTarget = source;
        u.target = source;
        u.state = 'MOVE';
      }
    },
  },
  // Đào Hoa Yêu: heal the most injured ally, spread half to allies near it.
  heal_share: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind !== 'tower'));
      if (!a) {
        s.mem.t = s.params.interval; // ready again immediately
        return;
      }
      const amtH = s.params.amount * hpPowerOf(u);
      const healed = w.heal(a, amtH);
      w.emit({ type: 'fx', fx: 'sakura', x: a.x, y: a.y, r: 1, side: u.side });
      const share = Math.max(healed, amtH * 0.5) * s.params.sharePct;
      for (const o of alliesInRadius(w, u.side, a.x, a.y, s.params.shareRadius, (o) => o !== a && o.kind !== 'tower')) {
        w.heal(o, share);
        w.emit({ type: 'fx', fx: 'sakura', x: o.x, y: o.y, r: 0.5, side: u.side });
      }
    },
  },
  // Bạch Vô Thường: plant a flag zone that damages and cuts healing.
  flag_zone: {
    onUpdate(w, u, s, dt) {
      if (!u.target || u.state !== 'ATTACK') {
        s.mem.t = Math.min((s.mem.t ?? 0) + dt, s.params.interval);
        return;
      }
      if (!every(s.mem, 't', s.params.interval, dt, true)) return;
      const t = u.target;
      w.emit({ type: 'fx', fx: 'flag', x: t.x, y: t.y, r: s.params.radius, side: u.side });
      w.addZone({
        kind: 'flag', side: u.side, x: t.x, y: t.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 0.5,
        color: 0xffffff, sourceId: u.id, params: { ...s.params },
        onTick: (z) => {
          const src = w.getUnit(z.sourceId);
          for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => !e.burrowed)) {
            addStatus(e, 'healCut', 0.6, z.params.healCut, z.sourceId, 'flag');
            w.damage(src, e, z.params.dps * 0.5 * (e.isBuilding ? 0.5 : 1), { spell: true });
          }
        },
      });
    },
  },
  // Hắc Vô Thường: killing blow resets the attack timer.
  reset_on_kill: {
    onKill(w, u) {
      u.attackCd = 0.05;
      u.target = null;
      u.retargetTimer = 0;
      w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xb06bff });
    },
  },
  // Cốt Nữ: invisible and faster while moving; revealed when attacking.
  stealth: {
    onUpdate(w, u, s) {
      const recently = w.time - u.lastAttackAt < s.params.revealTime;
      const should = !recently && u.state !== 'ATTACK';
      if (should && !u.invisible) w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xd8d0e8 });
      u.invisible = should;
      if (u.invisible) addStatus(u, 'hasteMove', 0.3, s.params.speedBuff, u.id, 'stealth');
    },
    onBeforeAttack(_w, u) {
      u.invisible = false;
    },
  },
  // Hải Phường Chủ: periodic wave damaging enemies and healing allied shikigami.
  wave: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const es = enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed && !e.flying);
      const as = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami');
      if (!es.length && as.every((a) => a.hp >= a.maxHp)) {
        s.mem.t = s.params.interval * 0.8;
        return;
      }
      w.emit({ type: 'fx', fx: 'wave', x: u.x, y: u.y, r: s.params.radius, side: u.side });
      for (const e of es) w.damage(u, e, s.params.damage * powerOf(u) * u.dmgMul * (e.isBuilding ? 0.5 : 1), { spell: true });
      for (const a of as) w.heal(a, s.params.heal * hpPowerOf(u));
    },
  },
  // Liêm Dứu: underground while moving.
  burrow: {
    onUpdate(w, u) {
      const was = u.burrowed;
      u.burrowed = u.state !== 'ATTACK';
      if (was && !u.burrowed) w.emit({ type: 'fx', fx: 'emerge', x: u.x, y: u.y, side: u.side });
    },
    onSpawn(_w, u) {
      u.burrowed = true;
    },
  },
  // Tửu Thôn Đồng Tử: gain a stack every few seconds; each stack adds damage.
  rage_stacks: {
    onUpdate(w, u, s, dt) {
      s.mem.stacks ??= 0;
      if (s.mem.stacks >= s.params.maxStacks) return;
      if (every(s.mem, 't', s.params.interval, dt)) {
        s.mem.stacks++;
        w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xff7030 });
      }
    },
    onBeforeAttack(_w, _u, s, ctx) {
      ctx.damage *= 1 + (s.mem.stacks ?? 0) * s.params.perStack;
    },
    onHit(w, u, s, _t, dealt) {
      if ((s.mem.stacks ?? 0) >= s.params.maxStacks && s.params.lifesteal && dealt > 0) w.heal(u, dealt * s.params.lifesteal);
    },
  },
  // Tỳ Mộc Đồng Tử: killing blow explodes around the victim.
  kill_explode: {
    onKill(w, u, s, victim, base) {
      w.emit({ type: 'fx', fx: 'orb', x: victim.x, y: victim.y, r: s.params.radius, side: u.side, color: 0xd24aff });
      for (const e of enemiesInRadius(w, u.side, victim.x, victim.y, s.params.radius, (e) => canTarget(u, e)))
        w.damage(u, e, base * s.params.pct * (e.isBuilding ? 0.5 : 1), {});
    },
  },
  // Hoang Xuyên Chủ: strip the target's buffs; each one empowers the hit.
  devour_buffs: {
    onBeforeAttack(w, u, s, ctx) {
      const n = removeStatuses(ctx.target, (st) => !isDebuff(st));
      let extra = n;
      if (ctx.target.shield > 0) {
        ctx.target.shield = 0;
        ctx.target.shieldTime = 0;
        extra++;
      }
      // Tiêu Đồ's water link counts as a buff too: swallowing it cuts the link for a few seconds
      const t = ctx.target;
      const isOwner = t.skills.some((k) => k.id === 'damage_link') && w.units.some((a) => a.alive && a.linkOwner === t.id);
      if (t.linkOwner || isOwner) {
        if (isOwner) for (const a of w.units) if (a.linkOwner === t.id) a.linkOwner = 0;
        t.linkOwner = 0;
        t.linkCutUntil = w.time + s.params.linkCut;
        extra++;
      }
      if (extra > 0) {
        ctx.damage *= 1 + extra * s.params.perBuff;
        w.emit({ type: 'fx', fx: 'swallow', x: ctx.target.x, y: ctx.target.y, side: u.side });
      }
    },
  },
  // Đại Thiên Cẩu: the attack spawns a pulling tornado instead of a direct hit.
  tornado: {
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const t = ctx.target;
      const dmg = ctx.damage;
      w.addZone({
        kind: 'tornado', side: u.side, x: t.x, y: t.y, r: s.params.radius, remaining: s.params.duration,
        tickEvery: s.params.tick, color: 0xcfd8ff, sourceId: u.id, params: { ...s.params, dmg, n: 0 },
        onTick: (z) => {
          // damage ramps up each tick the tornado keeps spinning
          const src = w.getUnit(z.sourceId);
          const mul = 1 + (z.params.ramp ?? 0) * z.params.n++;
          for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => !e.burrowed && e.spirit <= 0))
            w.damage(src, e, z.params.dmg * mul * (e.isBuilding ? 0.4 : 1), { spell: true });
        },
      });
    },
  },
  // Đại Thiên Cẩu: wrapped in wind that blocks the first crowd-control effect (stun, sleep, root, morph).
  // The block itself happens in addStatus; here we only flash the wind when it breaks.
  wind_guard: {
    onUpdate(w, u, s) {
      if (s.mem.broke && !s.mem.shown) {
        s.mem.shown = 1;
        w.emit({ type: 'fx', fx: 'wave', x: u.x, y: u.y, r: Math.max(1.4, u.radius * 3), side: u.side, color: 0xdff4ff });
      }
    },
  },
  // Thanh Hằng Đăng: hits may steal enemy elixir.
  elixir_steal: {
    onHit(w, u, s, target) {
      if (s.mem.cd && w.time < s.mem.cd) return;
      if (target.kind === 'tower' && !w.rng.chance(0.5)) return;
      if (!w.rng.chance(s.params.chance)) return;
      const foe = 1 - u.side;
      if (w.sides[foe].elixir < 1) return;
      w.addElixir(foe, -1);
      w.addElixir(u.side, 1);
      s.mem.cd = w.time + 1.5;
      w.emit({ type: 'fx', fx: 'steal', x: target.x, y: target.y, x2: u.x, y2: u.y, side: u.side });
    },
  },
  // Lưỡng Diện Phật: odd attacks call lightning that stuns, even attacks whip up wind that heals itself.
  dual_face: {
    onBeforeAttack(w, u, s, ctx) {
      if (u.attackCount % 2 === 1) {
        ctx.stun = s.params.stun;
        w.emit({ type: 'fx', fx: 'skybolt', x: ctx.target.x, y: ctx.target.y, side: u.side, color: 0xfff27a });
      } else {
        w.emit({ type: 'fx', fx: 'updraft', x: u.x, y: u.y, r: 1.2, side: u.side });
        w.heal(u, s.params.heal * hpPowerOf(u));
      }
    },
  },
  // Bỉ Ngạn Hoa / Thần Long: chance to stun (kind 0) or root (kind 1) on hit.
  cc_chance: {
    onHit(w, u, s, target) {
      if (!target.alive || target.isBuilding) return;
      if (!w.rng.chance(s.params.chance)) return;
      addStatus(target, s.params.kind === 1 ? 'root' : 'stun', s.params.duration, 1, u.id);
    },
  },
  // Visual-only markers (renderer draws the attack differently).
  fx_lightning: {
    onBeforeAttack(w, u, _s, ctx) {
      w.emit({ type: 'fx', fx: 'lightning', x: u.x, y: u.y - 1, x2: ctx.target.x, y2: ctx.target.y, color: 0xfff27a, side: u.side });
    },
  },
  fx_flame: {
    onBeforeAttack(w, u, _s, ctx) {
      w.emit({ type: 'fx', fx: 'flame', x: u.x, y: u.y - 0.5, x2: ctx.target.x, y2: ctx.target.y, side: u.side });
    },
  },
  // Bạch Hỏa Hồ: burning damage over time.
  burn_on_hit: {
    onHit(_w, u, s, target) {
      if (target.alive) addStatus(target, 'burn', s.params.duration, s.params.dps * powerOf(u), u.id, 'burn_' + u.id);
    },
  },
  // Hắc Báo: flag only (World reads it on spawn).
  detect: {},
  // Khổng Tước: cleanse debuffs around.
  cleanse_aura: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      let any = false;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind !== 'tower')) {
        if (removeStatuses(a, isDebuff) > 0) any = true;
        if (a.silenced > 0) { a.silenced = 0; any = true; }
        if (w.heal(a, s.params.heal * hpPowerOf(u)) > 0) any = true;
      }
      if (any) w.emit({ type: 'fx', fx: 'cleanse', x: u.x, y: u.y, r: s.params.radius, side: u.side });
    },
  },
  // Khổng Tước: 3 blue feathers in a fan instead of the normal shot; each hits the first enemy it touches.
  feather_fan: {
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const base = datan2(ctx.target.y - u.y, ctx.target.x - u.x);
      const spread = (s.params.spread * Math.PI) / 180;
      const reach = u.stats.range + u.radius + 0.8;
      for (let i = 0; i < s.params.count; i++) {
        const an = base + spread * (i / (s.params.count - 1) - 0.5) * 2;
        let done = false;
        w.addProjectile({
          side: u.side, x: u.x, y: u.y - 0.6, speed: 11, target: null, tx: u.x + dcos(an) * reach, ty: u.y + dsin(an) * reach, color: 0x3a8ae8, style: 'peacock', ox: u.x, oy: u.y,
          onStep: (p) => {
            if (done) return true;
            const e = enemiesInRadius(w, u.side, p.x, p.y, 0.45, (e) => canTarget(u, e))[0];
            if (!e) return false;
            done = true;
            hit(w, u, e, { target: e, damage: ctx.damage * s.params.mul, projectile: true });
            return true;
          },
          onArrive: () => {},
        });
      }
    },
  },
  // Quản Hồ: +bonus damage when another Quản Hồ is attacking the same target.
  focus_fire: {
    onBeforeAttack(w, u, s, ctx) {
      if (w.units.some((a) => a !== u && a.alive && a.side === u.side && a.cardId === u.cardId && a.target === ctx.target)) ctx.damage *= 1 + s.params.bonus;
    },
  },
  // Sơn Đồng: tougher next to rocks (map edge, river banks) and hits buildings harder.
  rock_guard: {
    onBeforeAttack(_w, _u, s, ctx) {
      if (ctx.target.isBuilding) ctx.damage *= 1 + s.params.bonus;
    },
    modifyIncoming(_w, u, s, amount) {
      const e = s.params.edge;
      const nearRock = u.x < e || u.x > ARENA.width - e || Math.abs(u.y - ARENA.riverTop) < e || Math.abs(u.y - ARENA.riverBottom) < e;
      return nearRock ? amount * (1 - s.params.reduce) : amount;
    },
  },
  // Quỷ Binh Bộ: close targets take much heavier hits.
  dual_range: {
    onBeforeAttack(_w, u, s, ctx) {
      const d = dist(u.x, u.y, ctx.target.x, ctx.target.y) - u.radius - ctx.target.radius;
      if (d <= s.params.meleeRange) {
        ctx.damage = s.params.meleeDamage * (u.stats.damage / (u.def?.unit?.damage || u.stats.damage)) * u.dmgMul;
        ctx.cancel = true;
        hit(_w, u, ctx.target, ctx);
        _w.emit({ type: 'fx', fx: 'explode', x: ctx.target.x, y: ctx.target.y, r: 0.9, side: u.side });
      }
    },
  },
  // Quỷ Binh Bộ: shikigami dying near it come back as Đao / Cung Quỷ Binh on its side.
  raise_soldiers: {
    onEnemyDeath(w, u, s, victim) {
      if (victim.kind !== 'shikigami' || victim.clone || u.deploying || dist(u.x, u.y, victim.x, victim.y) > s.params.radius) return;
      const mine = w.units.filter((x) => x.alive && x.side === u.side && (x.cardId === 'daoquybinh' || x.cardId === 'cungquybinh')).length;
      if (mine >= s.params.cap) return;
      const id = w.rng.chance(0.5) ? 'daoquybinh' : 'cungquybinh';
      const n = w.spawnUnit(getCard(id), u.side, victim.x, victim.y, u.level);
      n.deployTimer = 0.5;
      w.emit({ type: 'fx', fx: 'emerge', x: n.x, y: n.y, side: u.side, color: 0xff4040 });
    },
  },
  // Bát Chỉ Ô: push the target away.
  knockback: {
    onHit(_w, u, s, target) {
      if (!target.alive || target.isBuilding) return;
      pushUnit(target, target.x - u.x, target.y - u.y, s.params.distance / Math.max(1, target.stats.mass / 6));
      _w.emit({ type: 'fx', fx: 'knock', x: target.x, y: target.y, side: u.side });
    },
  },
  // Generic: heal for part of the damage dealt.
  lifesteal: {
    onHit(w, u, s, _t, dealt) {
      if (dealt > 0) w.heal(u, dealt * s.params.pct);
    },
  },
  // Bỉ Ngạn Hoa: her attack is the flower field itself (drawn by the renderer), no strike animation.
  flower_field: { customFx: true },
  // Thanh Hằng Đăng: the cone attack draws souls in toward the lantern (visual).
  fx_suck: {
    customFx: true,
    onBeforeAttack(w, u, _s, ctx) {
      const ang = datan2(ctx.target.y - u.y, ctx.target.x - u.x);
      const half = ((u.stats.coneAngle ?? 45) * Math.PI) / 180;
      w.emit({ type: 'fx', fx: 'suck', x: u.x, y: u.y, r: Math.max(u.stats.aoeRadius, u.stats.range + u.radius), angle: ang, spread: half, side: u.side, color: 0x9fe8ff });
    },
  },
  // Thiên Tà Quỷ Kim: each attack is a sound wave.
  fx_sonic: {
    customFx: true,
    onBeforeAttack(w, u) {
      w.emit({ type: 'fx', fx: 'sonic', x: u.x, y: u.y, r: u.stats.aoeRadius, side: u.side, color: 0xffd34d });
    },
  },
  // Khuyển Thần: every hit adds a stack (+damage, +attack speed); stacks vanish after `decay` s without attacking.
  frenzy: {
    onUpdate(w, u, s) {
      if (s.mem.stacks && w.time - u.lastAttackAt > s.params.decay) {
        s.mem.stacks = 0;
        removeStatuses(u, (st) => st.key === 'frenzy');
      }
    },
    onBeforeAttack(w, u, s, ctx) {
      const prev = s.mem.stacks ?? 0;
      ctx.damage *= 1 + prev * s.params.perStack;
      s.mem.stacks = Math.min(s.params.maxStacks, prev + 1);
      removeStatuses(u, (st) => st.key === 'frenzy');
      addStatus(u, 'hasteAtk', s.params.decay, s.mem.stacks * s.params.perStack, u.id, 'frenzy');
    },
  },
  // Giác: every hit on a building / totem adds attack speed (up to `max`); fades `keep` s after the last hit.
  siege_haste: {
    onBeforeAttack(_w, u, s) {
      const n = Math.min(Math.round(s.params.max / s.params.per), (s.mem.n ?? 0) + 1);
      s.mem.n = n;
      removeStatuses(u, (st) => st.key === 'siege_haste');
      addStatus(u, 'hasteAtk', s.params.keep, n * s.params.per, u.id, 'siege_haste');
    },
    onUpdate(w, u, s) { if (s.mem.n && !u.statuses.some((st) => st.key === 'siege_haste')) s.mem.n = 0; },
  },
  // Bạch Hỏa Hồ: +perHit damage for every consecutive hit on the same target; switching target resets it.
  focus_ramp: {
    onBeforeAttack(_w, _u, s, ctx) {
      if (s.mem.tid === ctx.target.id) s.mem.n = (s.mem.n ?? 0) + 1; else { s.mem.tid = ctx.target.id; s.mem.n = 0; }
      ctx.damage *= 1 + s.mem.n * s.params.perHit;
    },
  },
  // Bạch Vô Thường: the basic attack is a 1-tile ward that follows the target; hellish hands tear at every
  // enemy inside it on each attack and cut their healing.
  hell_ring: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const t = ctx.target;
      let z = w.zones.find((z) => z.kind === 'hellring' && z.sourceId === u.id);
      const life = u.stats.hitSpeed * 1.6 + 0.4;
      if (!z) {
        z = w.addZone({
          kind: 'hellring', side: u.side, x: t.x, y: t.y, r: s.params.radius, remaining: life, tickEvery: 0, color: 0x3a1a3a,
          sourceId: u.id, params: { follow: t.id },
          onUpdate: (z) => {
            const f = w.getUnit(z.params.follow);
            if (f && f.alive) {
              z.x = f.x;
              z.y = f.y;
            } else z.remaining = Math.min(z.remaining, 0.3);
            for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => !e.burrowed)) addStatus(e, 'healCut', 0.3, s.params.healCut, z.sourceId, 'hellring');
          },
        });
      }
      z.params.follow = t.id;
      z.x = t.x;
      z.y = t.y;
      z.remaining = Math.max(z.remaining, life);
      z.params.pulse = w.time;
      for (const e of enemiesInRadius(w, u.side, t.x, t.y, s.params.radius, (e) => canTarget(u, e) || e === t)) hit(w, u, e, { ...ctx, target: e, cancel: false });
    },
  },
  // Thanh Hằng Đăng: pale-blue lantern light; enemies inside are exposed (stealth and forest cover stop working).
  lantern: {
    onUpdate(w, u, s) {
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius + u.radius)) e.exposed = 0.25;
    },
  },

  // ================================================================== new cards (batch 3)
  // Lý Ngư Tinh: every few seconds shields nearby allies; the shield is refreshed, never stacked.
  ally_shield: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt, true)) return;
      const amt = s.params.amount * hpPowerOf(u);
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0)) {
        a.shield = Math.max(a.shield, amt);
        a.shieldTime = Math.max(a.shieldTime, s.params.duration);
        a.quietShield = true;
      }
      w.emit({ type: 'fx', fx: 'shieldpulse', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0x7fd3ff });
    },
  },
  // Anh Hoa Yêu: a steady healing stream on one ally.
  heal_stream: {
    onUpdate(w, u, s, dt) {
      let a = s.mem.ally ? w.getUnit(s.mem.ally) : null;
      const ok = (x: Unit | null) => !!x && x.alive && x !== u && x.kind === 'shikigami' && x.dormant <= 0 && x.spirit <= 0 && dist(u.x, u.y, x.x, x.y) <= s.params.radius + 0.5;
      if (!ok(a) || a!.hp >= a!.maxHp) {
        a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (x) => ok(x))) ?? null;
        s.mem.ally = a?.id ?? 0;
      }
      if (!a) return;
      if (every(s.mem, 't', 0.5, dt)) w.heal(a, s.params.hps * 0.5 * hpPowerOf(u));
    },
  },
  // Anh Hoa Yêu: attacks with cherry petals; every attack leaves one more petal drifting around her (max 10) which
  // vanish after a while without attacking. A petal hitting an enemy lightly heals an ally nearby.
  petal_bloom: {
    onBeforeAttack(w, u, s, ctx) {
      ctx.style = 'petal';
      s.mem.petals = Math.min(s.params.max, (s.mem.petals ?? 0) + 1);
    },
    onUpdate(w, u, s, dt) {
      if (!s.mem.petals) return;
      if (w.time - u.lastAttackAt > s.params.idle) { s.mem.petals = 0; return; }
      if (!every(s.mem, 'fire', s.params.every / s.mem.petals, dt)) return;
      const foes = enemiesInRadius(w, u.side, u.x, u.y, u.stats.range, (e) => canTarget(u, e));
      if (!foes.length) return;
      const e = foes[(w.time * 997 | 0) % foes.length];
      const dmg = u.stats.damage * u.dmgMul * s.params.pct;
      w.addProjectile({
        side: u.side, x: u.x + dcos(w.time * 5) * 0.5, y: u.y - 0.3, speed: s.params.speed, target: e, tx: e.x, ty: e.y, color: 0xffb7d5, style: 'petal',
        onArrive: (p) => {
          const t = p.target;
          if (!t || !t.alive) return;
          hit(w, u, t, { target: t, damage: dmg, projectile: true });
          const a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (x) => x.kind === 'shikigami' && x.dormant <= 0 && x.spirit <= 0));
          if (a) w.heal(a, (s.params.heal) * hpPowerOf(u));
        },
      });
    },
  },
  // Bạch Lang: every card its owner plays after it arrives adds 5% attack speed.
  summon_haste: {
    onUpdate(w, u, s) {
      // Bạch Lang only grows when ANOTHER Bạch Lang card is played after this one
      const played = (w.sides[u.side].cardUses as Record<string, number>)[u.cardId] ?? 0;
      if (s.mem.base === undefined) s.mem.base = played;
      const n = Math.min(s.params.max, played - s.mem.base);
      if (n > 0) addStatus(u, 'hasteAtk', 0.3, s.params.per * n, u.id, 'bachlang_haste');
    },
  },
  // Hồ Điệp Tinh: every couple of seconds music notes heal the weakest ally nearby.
  note_heal: {
    onUpdate(w, u, s, dt) {
      if (u.deploying || u.deployTimer > 0 || !every(s.mem, 't', s.params.interval, dt)) return;
      const a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (x) => x !== u && x.kind === 'shikigami' && x.dormant <= 0 && x.spirit <= 0 && x.hp < x.maxHp));
      if (!a) { s.mem.t = s.params.interval; return; }
      w.heal(a, s.params.amount * hpPowerOf(u));
      if (s.params.cleanse) { removeStatuses(a, (st) => st.type === 'stun' || st.type === 'root' || st.type === 'slow' || st.type === 'sleep' || st.type === 'atkSlow'); a.silenced = 0; }
      w.emit({ type: 'fx', fx: 'notes', x: a.x, y: a.y, x2: u.x, y2: u.y, side: u.side, color: 0xff9ad8 });
    },
  },
  // Tuyết Nữ: the attack rolls a snowball that grows on its way, hurting everything it rolls over, and bursts at the end (+30%, slow).
  snowball: {
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const t = ctx.target, R = u.stats.aoeRadius;
      const base = ctx.damage;
      const seen = new Set<number>();
      const ox = u.x, oy = u.y - 0.2;
      // always rolls the full reach in the attack direction, not just up to the target
      const dd = hyp(t.x - u.x, t.y - u.y) || 1, reach = u.stats.range + u.radius;
      const ex = Math.max(0.3, Math.min(ARENA.width - 0.3, u.x + ((t.x - u.x) / dd) * reach));
      const ey = Math.max(0.3, Math.min(ARENA.height - 0.3, u.y + ((t.y - u.y) / dd) * reach));
      w.addProjectile({
        side: u.side, x: ox, y: oy, speed: s.params.speed, target: null, tx: ex, ty: ey,
        color: 0xe8f6ff, ox, oy, style: 'snowball',
        onStep: (p) => {
          const total = hyp(p.tx - ox, p.ty - oy) || 1;
          const prog = 1 - Math.min(1, hyp(p.tx - p.x, p.ty - p.y) / total);
          const width = s.params.width * (0.5 + 0.5 * prog);
          for (const e of enemiesInRadius(w, u.side, p.x, p.y, width, (e) => canTarget(u, e))) {
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            hit(w, u, e, { target: e, damage: base * s.params.pathMul, projectile: true });
          }
          return false;
        },
        onArrive: (p) => {
          w.emit({ type: 'fx', fx: 'snowburst', x: p.tx, y: p.ty, r: R, side: u.side });
          const c: AttackCtx = { target: t, damage: base * s.params.bonus, projectile: true };
          for (const e of enemiesInRadius(w, u.side, p.tx, p.ty, R, (e) => canTarget(u, e) || e === t)) hit(w, u, e, c);
        },
      });
    },
  },
  // Vạn Niên Trúc: dying leaves a bamboo on the spot; its owner may later summon another Vạn Niên Trúc onto it, even in enemy ground.
  bamboo_mark: {
    onDeath(w, u, s) {
      if (u.clone) return;
      const mine = w.bamboo.filter((b) => b.side === u.side);
      if (mine.length >= s.params.max) w.bamboo.splice(w.bamboo.indexOf(mine[0]), 1);
      w.bamboo.push({ x: u.x, y: u.y, side: u.side, born: w.time });
    },
  },
  // ================================================================== batch 2 (Dec) cards
  // Sơn Phong: unseen while standing in a forest (until it attacks); +25% speed for a while after leaving the forest.
  forest_ghost: {
    onUpdate(w, u, s) {
      const should = u.inForest && w.time - u.lastAttackAt >= s.params.revealTime && u.state !== 'ATTACK';
      if (should && !u.invisible) w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xbfe8b0 });
      u.invisible = should;
      if (s.mem.was && !u.inForest) s.mem.until = w.time + s.params.hasteTime;
      s.mem.was = u.inForest;
      if (s.mem.until && w.time < s.mem.until) addStatus(u, 'hasteMove', 0.3, s.params.haste, u.id, 'forest_ghost');
    },
    onBeforeAttack(_w, u) { u.invisible = false; },
  },
  // Sơn Phong: also strikes a second nearby enemy; hits on shikigami poison them and cut their healing.
  venom_hit: {
    onBeforeAttack(w, u, s, ctx) {
      const t = ctx.target;
      const e = enemiesInRadius(w, u.side, t.x, t.y, s.params.radius, (e) => e !== t && canTarget(u, e))
        .sort((a, b) => dist(t.x, t.y, a.x, a.y) - dist(t.x, t.y, b.x, b.y))[0];
      if (e) hit(w, u, e, { target: e, damage: ctx.damage });
    },
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami') return;
      addStatus(target, 'poison', s.params.duration, s.params.pct, u.id, 'venom_' + u.id);
      addStatus(target, 'healCut', s.params.duration, 1, u.id, 'venomcut_' + u.id);
    },
  },
  // Yêu Đao Cơ: after a kill, the next blow dashes to the target and strikes one extra time.
  blade_dash: {
    onKill(w, u, s) { s.mem.primed = true; },
    onUpdate(w, u, s) {
      if (!s.mem.primed || s.mem.dashed || u.deploying || u.stunned || u.rooted) return;
      const t = u.target;
      if (!t || !t.alive || !canTarget(u, t, true)) return;
      const g = gap(u, t);
      if (g > s.params.reach) return;
      s.mem.dashed = true;
      if (g > u.stats.range) {
        const d = dist(u.x, u.y, t.x, t.y) || 1, k = (d - u.radius - t.radius - 0.1) / d;
        w.emit({ type: 'fx', fx: 'dash', x: u.x, y: u.y, x2: u.x + (t.x - u.x) * k, y2: u.y + (t.y - u.y) * k, side: u.side, color: 0xff6a8a });
        u.x += (t.x - u.x) * k;
        u.y += (t.y - u.y) * k;
      }
    },
    onBeforeAttack(w, u, s, ctx) {
      if (!s.mem.primed) return;
      s.mem.primed = false; s.mem.dashed = false;
      s.mem.extra = ctx.target.id;
      s.mem.dmg = ctx.damage;
    },
    onHit(w, u, s, target) {
      if (s.mem.extra !== target.id) return;
      s.mem.extra = 0;
      if (!target.alive) return;
      w.emit({ type: 'fx', fx: 'slash', x: target.x, y: target.y, r: 1.2, angle: datan2(target.y - u.y, target.x - u.x), spread: Math.PI, side: u.side, color: 0xff6a8a });
      hit(w, u, target, { target, damage: s.mem.dmg });
    },
  },
  // Kim Ngư Cơ: every few seconds a goldfish joins the fight; it soaks up half of the damage she takes.
  goldfish: {
    onUpdate(w, u, s, dt) {
      if (u.deploying) return;
      const fish: number[] = (s.mem.fish ?? []).filter((id: number) => w.getUnit(id)?.alive);
      s.mem.fish = fish;
      if (fish.length >= s.params.max) { s.mem.reAt = undefined; return; }
      // first fish after `first` s; a lost fish is called again `respawn` s after it died
      if (s.mem.reAt === undefined) s.mem.reAt = w.time + (s.mem.started ? s.params.respawn : s.params.first);
      if (w.time < s.mem.reAt) return;
      s.mem.reAt = undefined; s.mem.started = 1;
      const fwd = u.side === 0 ? -1 : 1;
      const f = w.spawnUnit(getCard('kimngu'), u.side, Math.max(0.5, Math.min(ARENA.width - 0.5, u.x + (w.rng.next() - 0.5) * 1.2)), u.y + fwd * (u.radius + 0.6), u.level);
      f.deployTimer = 0.35;
      f.ownerId = u.id;
      fish.push(f.id);
      w.emit({ type: 'fx', fx: 'emerge', x: f.x, y: f.y, side: u.side, color: 0xffb02a });
    },
    onBeforeAttack(w, u, s, ctx) { goldfishStrike(w, u, s, ctx); },
    modifyIncoming(w, u, s, amount, source) {
      const f = ((s.mem.fish ?? []) as number[]).map((id) => w.getUnit(id)).find((x) => x && x.alive && x.dormant <= 0);
      if (!f || amount <= 0) return amount;
      const part = amount * s.params.share;
      w.emit({ type: 'fx', fx: 'link', x: u.x, y: u.y, x2: f.x, y2: f.y, side: u.side, color: 0xffb02a });
      w.damage(source, f, part, { shared: true, noLink: true, spell: true });
      return amount - part;
    },
  },
  // The goldfish counts its blows towards the owner's every-3rd-attack volley.
  fish_bubble: {
    onBeforeAttack(w, u, _s, ctx) {
      const o = w.getUnit(u.ownerId);
      const gs = o?.alive ? o.active.find((x) => x.id === 'goldfish') : undefined;
      if (o && gs) goldfishStrike(w, u, gs, ctx);
    },
  },
  // Tinh Hùng Đồng Tử: deploying throws the nearby enemy shikigami into chaos; hits may do it too.
  chaos_caster: {
    onUpdate(w, u, s) {
      if (s.mem.done || u.deploying || u.deployTimer > 0) return;
      s.mem.done = true;
      w.emit({ type: 'fx', fx: 'ring', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0xd04aff });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e.kind === 'shikigami' && !e.burrowed))
        addStatus(e, 'chaos', s.params.duration, 1, u.id, 'chaos');
    },
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami' || !w.rng.chance(s.params.chance)) return;
      addStatus(target, 'chaos', s.params.duration, 1, u.id, 'chaos');
    },
  },
  // Tiểu Tùng Hoàn: a small chance to turn the target into a pine cone; the first blow taken pops a cone, hops her back and slows.
  pine_nuts: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami' || target.morphed || !w.rng.chance(s.params.chance)) return;
      addStatus(target, 'morph', s.params.duration, 2, u.id, 'morph');
      w.emit({ type: 'fx', fx: 'moonmorph', x: target.x, y: target.y, x2: u.x, y2: u.y, side: u.side });
    },
    onDamaged(w, u, s, _amt, source) {
      if (s.mem.popped) return;
      s.mem.popped = true;
      w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0x9a6a3a });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed)) {
        addStatus(e, 'slow', s.params.slowTime, s.params.slow, u.id, 'pine');
        if (e.kind !== 'tower') w.damage(u, e, s.params.damage * powerOf(u) * u.dmgMul, { spell: true });
      }
      const dx = u.x - source.x, dy = u.y - source.y, d = hyp(dx, dy) || 1;
      const nx = Math.max(0.5, Math.min(ARENA.width - 0.5, u.x + (dx / d) * s.params.hop));
      let ny = Math.max(0.5, Math.min(ARENA.height - 0.5, u.y + (dy / d) * s.params.hop));
      const inRiver = (y: number) => y > ARENA.riverTop && y < ARENA.riverBottom;
      if (u.stats.movement === 'ground' && inRiver(ny) && !ARENA.bridges.some((b) => Math.abs(b - nx) <= ARENA.bridgeHalfWidth - 0.2)) ny = u.y;
      u.hopDur = u.hopLeft = 0.4;
      u.hopVx = (nx - u.x) / u.hopDur; u.hopVy = (ny - u.y) / u.hopDur;
    },
  },

  // Bát Kỳ Đại Xà: allied shikigami dying nearby become Xà Ma; each Xà Ma adds ATK; 4 of them empower; lethal damage eats one for a heal;
  // now and then it and its Xà Ma fire life-stealing purple beams.
  serpent_lord: {
    onUpdate(w, u, s, dt) {
      if (u.deploying || u.deployTimer > 0) return;
      const fwd = u.side === 0 ? -1 : 1;
      if (!s.mem.init) {
        s.mem.init = true;
        for (let i = 0; i < s.params.spawn; i++) spawnSerpent(w, u, (i - (s.params.spawn - 1) / 2) * 1.1, fwd);
      }
      const snakes = w.units.filter((x) => x.alive && x.side === u.side && x.cardId === 'xama');
      // ATK buff: every Xà Ma gained adds a permanent stack (max 8); Xà Ma dying never removes it
      const stk: number[] = (s.mem.stk = (s.mem.stk ?? []).slice(-s.params.cap));
      s.mem.snakes = stk.length;
      if (stk.length) addStatus(u, 'atkUp', 0.3, s.params.atk * stk.length, u.id, 'batky_atk');
      // empowered for good once enough stacks are gathered
      if (!(s.mem.emp > w.time) && stk.length >= s.params.empower) {
        s.mem.emp = Infinity;
        w.emit({ type: 'fx', fx: 'ring', x: u.x, y: u.y, r: 3, side: u.side, color: 0xc070ff });
      }
    },
    saveFromDeath(w, u, s, victim) {
      if (victim === u) {
        const snake = w.units.find((x) => x.alive && x.side === u.side && x.cardId === 'xama');
        if (!snake) return false;
        w.kill(snake);
        u.hp = Math.max(1, u.maxHp * s.params.heal);
        w.emit({ type: 'fx', fx: 'heal', x: u.x, y: u.y, side: u.side, color: 0xb04aff });
        return true;
      }
      if (victim.kind !== 'shikigami' || victim.clone || victim.cardId === 'xama' || victim.savedBy.has('batky')) return false;
      if (dist(u.x, u.y, victim.x, victim.y) > s.params.radius) return false;
      victim.savedBy.add('batky');
      if (w.units.filter((x) => x.alive && x.side === u.side && x.cardId === 'xama').length < s.params.cap) spawnSerpent(w, u, 0, 0, victim.x, victim.y);
      return false;
    },
    deathPriority: 9,
    modifyIncoming(w, u, s, amount) { return s.mem.emp > w.time ? amount * (1 - s.params.dr) : amount; },
    // empowered strikes burst into a wide purple blast that also drains life
    onHit(w, u, s, target) {
      if (!(s.mem.emp > w.time)) return;
      w.emit({ type: 'fx', fx: 'explode', x: target.x, y: target.y, r: s.params.blastR, side: u.side, color: 0xb04aff });
      let total = 0;
      for (const e of enemiesInRadius(w, u.side, target.x, target.y, s.params.blastR, (e) => e !== target && !e.burrowed))
        total += w.damage(u, e, u.stats.damage * u.dmgMul * s.params.blastMul * (e.isBuilding ? 0.5 : 1), { spell: true });
      if (total > 0) w.heal(u, total * s.params.steal);
    },
  },
  // Xà Ma: while its lord is empowered it takes 25% less damage too.
  serpent_minion: {
    modifyIncoming(w, u, _s, amount) { const l = lordOf(w, u); return l && l.mem.emp > w.time ? amount * (1 - l.params.dr) : amount; },
  },

  // Hắc Báo: its strikes leave black claw marks.
  fx_blackclaw: {
    onHit(w, u, s, target) {
      w.emit({ type: 'fx', fx: 'blackclaw', x: target.x, y: target.y, angle: datan2(target.y - u.y, target.x - u.x), side: u.side });
    },
  },
  // Khiêu Ca: allies dying near him turn into a coffin; if it survives, they rise again.
  coffin: {
    deathPriority: 2,
    saveFromDeath(w, u, s, victim) {
      if (victim === u || victim.kind !== 'shikigami' || victim.savedBy.has('coffin')) return false;
      if (dist(u.x, u.y, victim.x, victim.y) > s.params.radius) return false;
      victim.savedBy.add('coffin');
      w.makeDormant(victim, 'coffin', s.params.time, Math.min(victim.maxHp, s.params.coffinHp * hpPowerOf(u)), s.params.revive, 'coffin');
      return true;
    },
  },
  // Nhân Diện Thụ: life-draining hits, stronger while standing in the forest.
  forest_drain: {
    onBeforeAttack(_w, u, s, ctx) {
      if (u.inForest) ctx.damage *= 1 + s.params.forestDmg;
    },
    onHit(w, u, s, _t, dealt) {
      if (dealt > 0) w.heal(u, dealt * (u.inForest ? s.params.forestPct : s.params.pct));
    },
  },
  // Trậm: poison feathers at up to 3 enemies standing close together; 5 feathers burst for % max HP.
  poison_feathers: {
    onBeforeAttack(w, u, s, ctx) {
      const t = ctx.target;
      const extra = enemiesInRadius(w, u.side, t.x, t.y, s.params.radius, (e) => e !== t && canTarget(u, e))
        .sort((a, b) => dist(t.x, t.y, a.x, a.y) - dist(t.x, t.y, b.x, b.y))
        .slice(0, s.params.extra);
      for (const e of extra) {
        w.addProjectile({
          side: u.side, x: u.x, y: u.y - 0.2, speed: u.stats.projectileSpeed, target: e, tx: e.x, ty: e.y, color: u.color, style: 'feather',
          onArrive: (p) => { if (p.target && p.target.alive) hit(w, u, p.target, { target: p.target, damage: ctx.damage }); },
        });
      }
    },
    onHit(w, u, s, target) {
      if (!target.alive) return;
      if (w.time - target.poisonAt > s.params.decay) target.poisonStacks = 0;
      target.poisonAt = w.time;
      target.poisonStacks++;
      if (target.poisonStacks >= s.params.stacks) {
        target.poisonStacks = 0;
        const pct = target.isBuilding ? s.params.buildingPct : s.params.pct;
        w.emit({ type: 'fx', fx: 'featherburst', x: target.x, y: target.y, r: 0.9, side: u.side, color: 0x8ad13a });
        w.damage(u, target, target.maxHp * pct, { spell: true });
      }
    },
  },
  // Hỏa Phụng Hoàng: every 5th attack is a big stunning fireball; the first death becomes a fire egg.
  phoenix: {
    deathPriority: 1,
    onBeforeAttack(_w, u, s, ctx) {
      if (u.attackCount % s.params.every !== 0) return;
      ctx.damage *= s.params.bigMul;
      ctx.stun = s.params.stun;
      ctx.style = 'fireball';
    },
    saveFromDeath(w, u, s, victim) {
      if (victim !== u || u.savedBy.has('phoenix')) return false;
      u.savedBy.add('phoenix');
      w.makeDormant(u, 'egg', s.params.eggTime, u.maxHp * s.params.eggHp, s.params.revive, 'phoenix');
      return true;
    },
    onRevive(w, u, s) {
      w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: s.params.blastRadius, side: u.side, color: 0xff6a1a });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.blastRadius, (e) => !e.burrowed)) {
        w.damage(u, e, s.params.blastDmg * powerOf(u) * (e.isBuilding ? 0.4 : 1), { spell: true });
        if (!e.isBuilding && e.alive) pushUnit(e, e.x - u.x, e.y - u.y, s.params.knock / Math.max(1, e.stats.mass / 6));
      }
    },
  },
  // Huân: 3 s after arriving, binds one ally that cannot die inside her range while she lives; her death refunds quỷ hỏa.
  deathless: {
    deathPriority: 0,
    onUpdate(w, u, s, dt) {
      s.mem.age = (s.mem.age ?? 0) + dt;
      if (s.mem.age < s.params.delay || s.mem.spent) return;
      const cur = s.mem.ward ? w.getUnit(s.mem.ward) : null;
      if (cur && cur.alive) {
        // the protection ends once the ward has taken more than `cap` x its max HP in total
        if (cur.damageTaken - (s.mem.base ?? 0) > s.params.cap * cur.maxHp) {
          s.mem.spent = 1; s.mem.ward = 0; u.escort = 0;
          w.emit({ type: 'fx', fx: 'reveal', x: cur.x, y: cur.y, side: u.side, color: 0x9a9aa8 });
        }
        return;
      }
      if (!every(s.mem, 'pick', 0.5, dt, true)) return;
      const best = alliesInRadius(w, u.side, u.x, u.y, s.params.radius + 2, (a) => a !== u && a.kind === 'shikigami' && a.dormant <= 0 && a.spirit <= 0)
        .sort((a, b) => (b.def?.cost ?? 0) - (a.def?.cost ?? 0) || b.maxHp - a.maxHp)[0];
      if (best) {
        s.mem.ward = best.id;
        s.mem.base = best.damageTaken;
        u.escort = best.id;
        w.emit({ type: 'fx', fx: 'link', x: u.x, y: u.y, x2: best.x, y2: best.y, side: u.side, color: 0xc08aff });
      }
    },
    saveFromDeath(w, u, s, victim) {
      if (victim === u || victim.id !== s.mem.ward || s.mem.spent) return false;
      if (victim.damageTaken - (s.mem.base ?? 0) > s.params.cap * victim.maxHp) { s.mem.spent = 1; s.mem.ward = 0; u.escort = 0; return false; }
      if (dist(u.x, u.y, victim.x, victim.y) > s.params.radius + u.radius) return false;
      victim.hp = 1;
      if (!s.mem.fxAt || w.time - s.mem.fxAt > 0.6) {
        s.mem.fxAt = w.time;
        w.emit({ type: 'fx', fx: 'reveal', x: victim.x, y: victim.y, side: u.side, color: 0xc08aff });
      }
      return true;
    },
    onDeath(w, u, s) {
      w.addElixir(u.side, s.params.elixir);
      w.emit({ type: 'fx', fx: 'elixir', x: u.x, y: u.y, side: u.side });
    },
  },
  // Vạn Niên Trúc: the first time it spots a target it dashes in (faster from the forest).
  dash: {
    onUpdate(w, u, s, dt) {
      if (s.mem.dashing) {
        const t = s.mem.dashTarget ? w.getUnit(s.mem.dashTarget) : null;
        s.mem.left -= dt;
        if (!t || !t.alive || s.mem.left <= 0 || u.stunned || gap(u, t) <= u.stats.range) {
          s.mem.dashing = false;
          w.emit({ type: 'fx', fx: 'dash', x: s.mem.sx, y: s.mem.sy, x2: u.x, y2: u.y, side: u.side, color: 0x9be07a });
          return;
        }
        const dx = t.x - u.x, dy = t.y - u.y, d = hyp(dx, dy) || 1;
        const step = Math.min(d - 0.1, s.mem.speed * dt);
        u.x += (dx / d) * step;
        u.y += (dy / d) * step;
        u.moving = true;
        return;
      }
      if (s.mem.used || u.deploying || u.stunned || u.rooted) return;
      const t = u.target;
      if (!t || !t.alive || t.kind === 'tower' || !sameBank(u, t)) return;
      const g = gap(u, t);
      if (g > u.stats.sight) return;
      s.mem.used = true;
      if (g <= u.stats.range + 0.5) return;
      s.mem.dashing = true;
      s.mem.dashTarget = t.id;
      s.mem.left = 1.2;
      s.mem.sx = u.x;
      s.mem.sy = u.y;
      s.mem.speed = u.inForest ? s.params.forestSpeed : s.params.speed;
    },
  },
  // Trùng Sư: periodic healing pulse around itself.
  heal_pulse: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const as = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind !== 'tower' && a.dormant <= 0);
      if (!as.some((a) => a.hp < a.maxHp)) {
        s.mem.t = s.params.interval * 0.8;
        return;
      }
      w.emit({ type: 'fx', fx: 'swarmheal', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0x9dff7a });
      for (const a of as) w.heal(a, s.params.amount * hpPowerOf(u));
    },
  },
  // Trùng Sư: 50% chance to take only half damage.
  evade: {
    modifyIncoming(w, _u, s, amount) {
      return w.rng.chance(s.params.chance) ? amount * (1 - s.params.reduce) : amount;
    },
  },
  // Tiểu Lộc Nam: cannot be rooted.
  unrootable: {},
  // Tiểu Lộc Nam: periodic charge that carries it through units, knocking them back; buildings take a heavy stunning blow.
  charge: {
    onUpdate(w, u, s, dt) {
      s.mem.cd = (s.mem.cd ?? s.params.interval * 0.5) - dt;
      if (s.mem.cd > 0 || u.state !== 'ATTACK' || u.stunned) return;
      const t = u.target;
      if (!t || !t.alive) return;
      s.mem.cd = s.params.interval;
      const dmg = u.stats.damage * u.dmgMul;
      if (t.isBuilding) {
        w.emit({ type: 'fx', fx: 'charge', x: u.x, y: u.y, x2: t.x, y2: t.y, side: u.side, color: 0xffe0a0 });
        w.damage(u, t, dmg * s.params.buildingMul, {});
        // buildings normally ignore crowd control; the charge stuns them anyway
        const ex = t.statuses.find((st) => st.key === 'charge_stun');
        if (ex) ex.remaining = Math.max(ex.remaining, s.params.buildingStun);
        else t.statuses.push({ type: 'stun', key: 'charge_stun', remaining: s.params.buildingStun, value: 1, sourceId: u.id, tick: 0 });
        return;
      }
      const dx = t.x - u.x, dy = t.y - u.y, d = hyp(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const x0 = u.x, y0 = u.y;
      const probe = { ...u, x: u.x, y: u.y, stats: u.stats } as Unit;
      pushUnit(probe, ux, uy, s.params.distance);
      const x1 = probe.x, y1 = probe.y;
      const segLen = hyp(x1 - x0, y1 - y0) || 1;
      for (const e of enemiesInRadius(w, u.side, (x0 + x1) / 2, (y0 + y1) / 2, segLen / 2 + 1.2, (e) => !e.isBuilding && canTarget(u, e))) {
        const along = ((e.x - x0) * ux + (e.y - y0) * uy);
        const off = Math.abs((e.x - x0) * uy - (e.y - y0) * ux);
        if (along < -0.3 || along > segLen + 0.6 || off > s.params.width + e.radius) continue;
        w.damage(u, e, dmg * s.params.mul, {});
        if (e.alive) pushUnit(e, ux + (off > 0.05 ? ((e.x - x0) * uy - (e.y - y0) * ux > 0 ? uy : -uy) * 0.4 : 0), uy, s.params.knock / Math.max(1, e.stats.mass / 6));
      }
      u.x = x1;
      u.y = y1;
      w.emit({ type: 'fx', fx: 'charge', x: x0, y: y0, x2: x1, y2: y1, side: u.side, color: 0xffe0a0 });
    },
  },
  // Tiểu Lộc Nam: after a few seconds without attacking it enters a ramming state: faster, can't be rooted,
  // and its first attack in that state knocks the target back 1 tile, deals bonus damage and stuns it.
  ram_state: {
    onUpdate(w, u, s) {
      if (u.deployTimer > 0) { s.mem.born = w.time; s.mem.on = false; return; }
      // the idle timer counts from the last attack, or from the moment the deploy animation ended
      if (s.mem.born === undefined) s.mem.born = w.time;
      const on = w.time - Math.max(u.lastAttackAt, s.mem.born) >= s.params.idle;
      s.mem.on = on;
      u.charging = on;
      if (!on) return;
      addStatus(u, 'hasteMove', 0.2, s.params.speed, u.id, 'ram');
      if (u.rooted || u.statuses.some((st) => st.type === 'root')) removeStatuses(u, (st) => st.type === 'root');
    },
    onChargeBreak(w, u, s) {
      s.mem.born = w.time; s.mem.on = false; u.charging = false;
      removeStatuses(u, (st) => st.key === 'ram');
    },
    onBeforeAttack(w, u, s, ctx) {
      if (!s.mem.on) return;
      s.mem.on = false;
      u.charging = false;
      s.mem.ram = ctx.target.id;
      ctx.damage += u.stats.damage * u.dmgMul * s.params.bonus;
      removeStatuses(u, (st) => st.key === 'ram');
    },
    onHit(w, u, s, target) {
      if (s.mem.ram !== target.id) return;
      s.mem.ram = 0;
      w.emit({ type: 'fx', fx: 'charge', x: u.x, y: u.y, x2: target.x, y2: target.y, side: u.side, color: 0xffd34d });
      // heavy first-contact impact: shock ring, gold burst and a second dust ring
      w.emit({ type: 'fx', fx: 'explode', x: target.x, y: target.y, r: 1.7, side: u.side, color: 0xffc23a });
      w.emit({ type: 'fx', fx: 'ring', x: target.x, y: target.y, r: 2.4, side: u.side, color: 0xfff0c0 });
      w.emit({ type: 'fx', fx: 'ring', x: target.x, y: target.y, r: 1.2, side: u.side, color: 0xffffff });
      if (!target.alive) return;
      if (target.isBuilding) {
        const ex = target.statuses.find((st) => st.key === 'ram_stun');
        if (ex) ex.remaining = Math.max(ex.remaining, s.params.stun);
        else target.statuses.push({ type: 'stun', key: 'ram_stun', remaining: s.params.stun, value: 1, sourceId: u.id, tick: 0 });
        return;
      }
      pushUnit(target, target.x - u.x, target.y - u.y, s.params.knock / Math.max(1, target.stats.mass / 6));
      addStatus(target, 'stun', s.params.stun, 1, u.id, 'ram_stun');
    },
  },
  // Ngọc Tảo Tiền: her attack is a cursed blast (drawn by the hit fx), no strike animation.
  fx_curse: { customFx: true },

  // ================================================================== batch 4
  // Bát Nhã: hits lock the target's passive skills for a few seconds.
  silence_on_hit: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind === 'tower') return;
      if (target.silenced <= 0) w.emit({ type: 'fx', fx: 'reveal', x: target.x, y: target.y, side: u.side, color: 0x9a6bff });
      target.silenced = Math.max(target.silenced, s.params.duration);
      target.burrowed = false;
      target.invisible = false;
    },
  },
  // Dũng Sĩ Chi Linh: explodes when killed.
  death_blast: {
    onDeath(w, u, s) {
      w.emit({ type: 'fx', fx: s.params.soul ? 'soulblast' : 'explode', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: s.params.soul ? 0x5fd8ff : 0xffb04a });
      if (s.params.refund && w.rng.chance(s.params.refund)) {
        const key = u.groupId || -u.id;
        const n = w.groupRefunds.get(key) ?? 0;
        if (n < s.params.refundMax) {
          w.groupRefunds.set(key, n + 1);
          w.addElixir(u.side, 1);
          w.emit({ type: 'fx', fx: 'elixir', x: u.x, y: u.y, side: u.side });
        }
      }
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed && (e.layer !== 'air' || u.flying || !!s.params.air)))
        w.damage(u, e, s.params.damage * (u.stats.damage ? powerOf(u) : powerOf0(u)) * (e.isBuilding ? 0.5 : 1), { spell: true });
    },
  },
  // Huy Dạ Cơ: bamboo grove around her; allies inside take less damage and may gain quỷ hỏa when hit.
  bamboo_grove: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami'))
        addStatus(a, 'defUp', 0.4, s.params.reduce, u.id, 'bamboo');
    },
    onAllyDamaged(w, u, s, ally, amount) {
      if (amount <= 0 || ally.kind !== 'shikigami' || dist(u.x, u.y, ally.x, ally.y) > s.params.radius) return;
      if (s.mem.cd && w.time < s.mem.cd) return;
      if (!w.rng.chance(s.params.chance)) return;
      s.mem.cd = w.time + s.params.cooldown;
      w.addElixir(u.side, 1);
      w.emit({ type: 'fx', fx: 'elixir', x: ally.x, y: ally.y, side: u.side });
    },
    onDamaged(w, u, s, amount) {
      // she stands in her own grove too
      SKILLS.bamboo_grove.onAllyDamaged!(w, u, s, u, amount, u);
    },
  },
  // Đồng Nam: on death, shields nearby allies.
  death_shield: {
    onDeath(w, u, s) {
      const amt = s.params.amount * hpPowerOf(u);
      const side = u.side, x = u.x, y = u.y, uid = u.id;
      // feathers drift down over the area first, then the shields form
      w.emit({ type: 'fx', fx: 'featherfall', x, y, r: s.params.radius, side });
      w.later(0.9, () => {
        for (const a of alliesInRadius(w, side, x, y, s.params.radius, (a) => a.id !== uid && a.kind === 'shikigami' && a.dormant <= 0)) {
          a.shield = Math.max(a.shield, amt);
          a.shieldTime = Math.max(a.shieldTime, s.params.duration);
        }
        w.emit({ type: 'fx', fx: 'shieldpulse', x, y, r: s.params.radius, side, color: 0x7fd3ff });
      });
    },
  },
  // Đồng Nữ: periodically gives 20% of her own HP to heal nearby shikigami.
  blood_heal: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const as = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a !== u && a.kind === 'shikigami' && a.dormant <= 0 && a.hp < a.maxHp);
      const cost = Math.min(u.maxHp * s.params.pct, u.hp - 1);
      if (!as.length || cost < u.maxHp * 0.05) {
        s.mem.t = s.params.interval * 0.8;
        return;
      }
      w.damage(null, u, cost, { spell: true, dot: true, noLink: true });
      w.emit({ type: 'fx', fx: 'swarmheal', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0xff8ab0 });
      for (const a of as) {
        w.heal(a, cost * s.params.ratio);
        w.emit({ type: 'fx', fx: 'heal', x: a.x, y: a.y, x2: u.x, y2: u.y, side: u.side });
      }
    },
  },
  // Tam Vĩ Hồ: every 3rd attack strikes three times.
  triple_strike: {
    onBeforeAttack(w, u, s, ctx) {
      if (u.attackCount % s.params.every !== 0) return;
      ctx.damage *= s.params.hits;
      w.emit({ type: 'fx', fx: 'claws', x: ctx.target.x, y: ctx.target.y, side: u.side, color: 0xffe0f0 });
    },
  },
  // Yêu Hồ: a crescent wind blade that flies to max range and cuts every enemy it passes.
  wind_blade: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const t = ctx.target;
      const dx = t.x - u.x, dy = t.y - u.y, d = hyp(dx, dy) || 1;
      const reach = u.stats.range + u.rangeBonus + u.radius + 0.6;
      const tx = u.x + (dx / d) * reach, ty = u.y + (dy / d) * reach;
      const hitIds = new Set<number>();
      const dmg = ctx.damage;
      const cut = (x: number, y: number) => {
        for (const e of enemiesInRadius(w, u.side, x, y, s.params.width, (e) => !hitIds.has(e.id) && (canTarget(u, e) || e === t))) {
          hitIds.add(e.id);
          hit(w, u, e, { target: e, damage: dmg });
        }
      };
      w.addProjectile({
        side: u.side, x: u.x, y: u.y - 0.2, speed: u.stats.projectileSpeed, target: null, tx, ty, color: 0xbff0ff, style: 'crescent', ox: u.x, oy: u.y,
        onStep: (p) => { cut(p.x, p.y); return false; },
        onArrive: (p) => cut(p.x, p.y),
      });
    },
  },

  // ================================================================== batch 5
  // Đăng Lung Quỷ: blows itself up on the first enemy it reaches.
  kamikaze: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      if (s.mem.leap) return;
      // first it jumps onto the target, then it blows up where it lands
      const t = ctx.target;
      s.mem.leap = { id: t.id, left: s.params.leap, x: t.x, y: t.y, dmg: ctx.damage };
      const d = hyp(t.x - u.x, t.y - u.y) || 1, k = Math.max(0, d - 0.2) / d;
      u.hopDur = u.hopLeft = s.params.leap;
      u.hopVx = ((t.x - u.x) * k) / u.hopDur; u.hopVy = ((t.y - u.y) * k) / u.hopDur;
      w.emit({ type: 'fx', fx: 'dash', x: u.x, y: u.y, x2: t.x, y2: t.y, side: u.side, color: 0xffa040 });
    },
    onUpdate(w, u, s, dt) {
      const L = s.mem.leap;
      if (!L) return;
      L.left -= dt;
      const t = w.getUnit(L.id);
      if (t && t.alive) { L.x = t.x; L.y = t.y; }
      if (L.left > 0) return;
      s.mem.leap = null;
      w.emit({ type: 'fx', fx: 'explode', x: L.x, y: L.y, r: s.params.radius, side: u.side, color: 0xffa040 });
      const ctx = { target: t ?? u, damage: L.dmg };
      for (const e of enemiesInRadius(w, u.side, L.x, L.y, s.params.radius, (e) => canTarget(u, e) || e === t))
        hit(w, u, e, { ...ctx, target: e }, e.isBuilding ? 0.6 : 1);
      u.noRevive = true;
      w.kill(u);
    },
  },
  // Khổng Tước Minh Vương: on arrival, a peacock-feather barrier slows enemy attacks inside it.
  peacock_barrier: {
    onSpawn(w, u, s) {
      w.addZone({
        kind: 'peacock', side: u.side, x: u.x, y: u.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 0, color: 0x3ad0b0,
        sourceId: u.id, params: {},
        onUpdate: (z) => {
          for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => e.kind !== 'tower' && !e.burrowed))
            addStatus(e, 'atkSlow', 0.3, s.params.value, z.sourceId, 'peacock');
        },
      });
    },
  },
  // Khổng Tước Minh Vương: each attack grows a tail feather; at 5 it fires 5 feathers in a fan.
  peacock_tails: {
    onBeforeAttack(w, u, s, ctx) {
      s.mem.tails = (s.mem.tails ?? 0) + 1;
      if (s.mem.tails < s.params.stacks) return;
      s.mem.tails = 0;
      s.mem.vol = s.params.volleys; s.mem.vt = 0; s.mem.vdmg = ctx.damage * s.params.mul;
      s.mem.vang = datan2(ctx.target.y - u.y, ctx.target.x - u.x); s.mem.vtgt = ctx.target.id;
    },
    // 5 tails: a fan of 15 feathers, fired 3 times in a row
    onUpdate(w, u, s, dt) {
      if (!(s.mem.vol > 0)) return;
      s.mem.vt -= dt;
      if (s.mem.vt > 0) return;
      s.mem.vt = s.params.gap; s.mem.vol--;
      const tg = w.getUnit(s.mem.vtgt);
      const base = tg && tg.alive ? datan2(tg.y - u.y, tg.x - u.x) : s.mem.vang;
      const spread = (s.params.spread * Math.PI) / 180;
      const reach = u.stats.range + u.radius + 1;
      for (let i = 0; i < s.params.count; i++) {
        const an = base + spread * (i / (s.params.count - 1) - 0.5) * 2;
        let done = false;
        w.addProjectile({
          side: u.side, x: u.x, y: u.y - 0.6, speed: 12, target: null, tx: u.x + dcos(an) * reach, ty: u.y + dsin(an) * reach, color: 0x3ad0b0, style: 'peacock', ox: u.x, oy: u.y,
          onStep: (p) => {
            if (done) return true;
            const e = enemiesInRadius(w, u.side, p.x, p.y, 0.45, (e) => canTarget(u, e))[0];
            if (!e) return false;
            done = true;
            hit(w, u, e, { target: e, damage: s.mem.vdmg, projectile: true });
            return true;
          },
          onArrive: () => {},
        });
      }
    },
  },
  // Nhất Mục Liên: thick wind shields on nearby allies; a breaking shield blows enemies back.
  wind_shield: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt, true)) return;
      const amt = s.params.amount * hpPowerOf(u);
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0)) {
        a.shield = Math.max(a.shield, amt);
        a.shieldTime = Math.max(a.shieldTime, s.params.duration);
        a.shieldKnock = s.params.knockRadius;
        a.shieldKnockDist = s.params.knock;
      }
      w.emit({ type: 'fx', fx: 'breeze', x: u.x, y: u.y, r: s.params.radius, side: u.side });
    },
  },
  // Tản Yêu: projectile hits are ignored (handled in World.damage).
  projectile_immune: {},
  // Quản Hồ: at low HP it hides in a bamboo tube with 80% of its max HP (once). The tube breaking, or 5 s
  // without being hit, brings it back out with the HP it had.
  bamboo_tube: {
    deathPriority: 3,
    afterDamaged(w, u, s) {
      if (s.mem.used || u.hp <= 0 || u.hp > u.maxHp * s.params.threshold) return;
      s.mem.used = true;
      const keep = u.hp / u.maxHp;
      w.makeDormant(u, 'tube', s.params.idle, u.maxHp * s.params.hpPct, keep, 'bamboo_tube');
    },
    saveFromDeath(w, u, s, victim) {
      // a big hit that skips the 20% window still sends it into the tube, coming back at 10%
      if (victim !== u || s.mem.used) return false;
      s.mem.used = true;
      w.makeDormant(u, 'tube', s.params.idle, u.maxHp * s.params.hpPct, 0.1, 'bamboo_tube');
      return true;
    },
  },
  // Hoa Điểu Quyển: after striking, the bird flies back to heal the most injured ally nearby.
  bird_heal: {
    onHit(w, u, s, target) {
      const a = lowestHpAlly(alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0 && a.spirit <= 0));
      if (!a) return;
      const amt = s.params.heal * hpPowerOf(u);
      w.addProjectile({
        side: u.side, x: target.x, y: target.y, speed: 9, target: a, tx: a.x, ty: a.y, color: 0xe08aff, style: 'bird',
        onArrive: (p) => { if (p.target && p.target.alive) w.heal(p.target, amt); },
      });
    },
  },
  // Hoa Điểu Quyển: periodic bloom of pink-violet birds healing everyone around.
  bird_bloom: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const as = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0);
      if (!as.some((a) => a.hp < a.maxHp)) {
        s.mem.t = s.params.interval * 0.8;
        return;
      }
      w.emit({ type: 'fx', fx: 'birdbloom', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0xe08aff });
      for (const a of as) w.heal(a, s.params.heal * hpPowerOf(u));
    },
  },
  // Sơn Đồng: hits stun totems and shrines.
  stun_buildings: {
    onHit(w, u, s, target) {
      if (!target.alive || !target.isBuilding) return;
      const ex = target.statuses.find((st) => st.key === 'sondong_stun');
      if (ex) ex.remaining = Math.max(ex.remaining, s.params.duration);
      else target.statuses.push({ type: 'stun', key: 'sondong_stun', remaining: s.params.duration, value: 1, sourceId: u.id, tick: 0 });
    },
  },
  // Khôi Lỗi Sư: the puppet strikes far or near; close targets are hit much faster.
  puppet: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      const near = gap(u, ctx.target) <= s.params.meleeRange;
      w.emit({ type: 'fx', fx: 'puppet', x: u.x, y: u.y, x2: ctx.target.x, y2: ctx.target.y, r: near ? 0 : 1, side: u.side, color: 0xd8b070 });
      if (near) u.attackCd -= u.stats.hitSpeed * (1 - s.params.meleeSpeed);
    },
  },

  // ================================================================== batch 6
  // Truy Nguyệt Thần: faster quỷ hỏa while on the field (read by World.elixirBoost).
  elixir_boost: {},
  // Truy Nguyệt Thần: grows 3 moon orbs; the next attack hurls them (area damage) and shields itself.
  moon_orbs: {
    onUpdate(w, u, s, dt) {
      if ((s.mem.orbs ?? 0) >= s.params.count) return;
      if (every(s.mem, 't', s.params.interval, dt)) s.mem.orbs = s.params.count;
    },
    onBeforeAttack(w, u, s, ctx) {
      if (!s.mem.orbs) return;
      s.mem.orbs = 0;
      const t = ctx.target;
      const dmg = ctx.damage * s.params.mul;
      for (let i = 0; i < s.params.count; i++) {
        const ox = (i - 1) * 0.5;
        w.addProjectile({
          side: u.side, x: u.x + ox, y: u.y - 0.8, speed: 9 + i, target: t, tx: t.x, ty: t.y, color: 0xdfe8ff, style: 'moon',
          onArrive: (p) => {
            w.emit({ type: 'fx', fx: 'explode', x: p.tx, y: p.ty, r: s.params.radius, side: u.side, color: 0xc8d8ff });
            for (const e of enemiesInRadius(w, u.side, p.tx, p.ty, s.params.radius, (e) => canTarget(u, e) || e === p.target))
              hit(w, u, e, { target: e, damage: dmg, projectile: true });
          },
        });
      }
      u.shield = Math.max(u.shield, s.params.shield * hpPowerOf(u));
      u.shieldTime = Math.max(u.shieldTime, s.params.shieldTime);
    },
  },
  // Nha Thiên Cẩu: any control effect or debuff is shaken off after 1 s.
  quick_cleanse: {
    onUpdate(w, u, s) {
      const bad = u.statuses.some(isDebuff) || u.silenced > 0;
      if (!bad) {
        s.mem.since = undefined;
        return;
      }
      s.mem.since ??= w.time;
      if (w.time - s.mem.since >= s.params.delay) {
        removeStatuses(u, isDebuff);
        u.silenced = 0;
        u.asleep = false;
        s.mem.since = undefined;
        w.emit({ type: 'fx', fx: 'cleanse', x: u.x, y: u.y, r: 0.7, side: u.side });
      }
    },
  },
  // Thiên Cơ: every 6th attack refunds 1 quỷ hỏa and sends a 3-tile-wide wave to the map edge, knocking enemies back.
  tidal_wave: {
    onBeforeAttack(w, u, s, ctx) {
      if (u.attackCount % s.params.every !== 0) return;
      w.addElixir(u.side, s.params.elixir);
      w.emit({ type: 'fx', fx: 'elixir', x: u.x, y: u.y, side: u.side });
      const dx = ctx.target.x - u.x, dy = ctx.target.y - u.y, d = hyp(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      // run to the edge of the map
      let k = 0;
      while (k < 60) {
        const nx = u.x + ux * k, ny = u.y + uy * k;
        if (nx < 0 || nx > ARENA.width || ny < 0 || ny > ARENA.height) break;
        k += 0.5;
      }
      const hitIds = new Set<number>();
      const dmg = s.params.damage * powerOf(u) * u.dmgMul;
      const half = s.params.width / 2;
      w.addProjectile({
        side: u.side, x: u.x, y: u.y, speed: s.params.speed, target: null, tx: u.x + ux * k, ty: u.y + uy * k, color: 0x6fd0ff, style: 'tide', ox: u.x, oy: u.y,
        onStep: (p) => {
          for (const e of w.units) {
            if (!e.alive || e.side === u.side || hitIds.has(e.id) || e.spirit > 0 || e.burrowed) continue;
            const along = (e.x - p.x) * ux + (e.y - p.y) * uy;
            const off = Math.abs((e.x - p.x) * uy - (e.y - p.y) * ux);
            if (Math.abs(along) > 0.6 + e.radius || off > half + e.radius) continue;
            hitIds.add(e.id);
            w.damage(u.alive ? u : null, e, dmg * (e.isBuilding ? 0.4 : 1), { spell: true });
            if (e.alive && !e.isBuilding) pushUnit(e, ux, uy, s.params.knock / Math.max(1, e.stats.mass / 6));
          }
          return false;
        },
        onArrive: () => {},
      });
    },
  },
  // Bì Sa Thiên Môn: each time it is hurt it hardens: +5% damage reduction and move speed, up to 20%.
  harden: {
    afterDamaged(w, u, s) {
      if (s.mem.cd && w.time < s.mem.cd) return;
      const n = Math.min(s.params.max / s.params.per, (s.mem.n ?? 0) + 1);
      if (n === s.mem.n) return;
      s.mem.n = n;
      s.mem.cd = w.time + s.params.cooldown;
      removeStatuses(u, (st) => st.key === 'harden_def' || st.key === 'harden_move');
      addStatus(u, 'defUp', 999, n * s.params.per, u.id, 'harden_def');
      addStatus(u, 'hasteMove', 999, n * s.params.per, u.id, 'harden_move');
    },
  },
  // Thực Mộng Mô: puts everything around to sleep on arrival; hits may send awake enemies to sleep.
  sleep_wave: {
    customFx: true,
    onSpawn(w, u, s) {
      w.emit({ type: 'fx', fx: 'sleepwave', x: u.x, y: u.y, r: s.params.spawnRadius, side: u.side, color: 0xb08aff });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.spawnRadius, (e) => !e.burrowed))
        addStatus(e, 'sleep', s.params.spawnDur, 1, u.id, 'sleep');
    },
    onBeforeAttack(w, u) {
      w.emit({ type: 'fx', fx: 'sleepwave', x: u.x, y: u.y, r: u.stats.aoeRadius, side: u.side, color: 0xb08aff });
    },
    onHit(w, u, s, target) {
      if (!target.alive || target.asleep || target.statuses.some((st) => st.type === 'sleep')) return;
      if (w.rng.chance(s.params.chance)) addStatus(target, 'sleep', s.params.dur, 1, u.id, 'sleep');
    },
  },
  // Hồ Điệp Tinh: on arrival, frees nearby allies from control effects.
  spawn_cleanse: {
    onSpawn(w, u, s) {
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind !== 'tower')) {
        removeStatuses(a, (st) => st.type === 'stun' || st.type === 'root' || st.type === 'slow' || st.type === 'sleep' || st.type === 'atkSlow');
        a.silenced = 0;
      }
      w.emit({ type: 'fx', fx: 'cleanse', x: u.x, y: u.y, r: s.params.radius, side: u.side });
    },
  },
  // Quỷ Nữ Hồng Diệp: every hit pins a maple leaf for 3 s; a pinned enemy that dies bursts.
  maple_mark: {
    onHit(w, u, s, target) {
      markMaple(w, u, s, target);
    },
  },
  // Quỷ Nữ Hồng Diệp: every 10 s, a maple storm hurts every enemy within 4 tiles.
  maple_pulse: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const es = enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed);
      if (!es.length) {
        s.mem.t = s.params.interval * 0.9;
        return;
      }
      w.emit({ type: 'fx', fx: 'maplestorm', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0xe0402a });
      const mark = u.active.find((m) => m.id === 'maple_mark');
      for (const e of es) {
        if (mark) markMaple(w, u, mark, e);
        w.damage(u, e, s.params.damage * powerOf(u) * (e.isBuilding ? 0.5 : 1), { spell: true });
      }
    },
  },

  // Hắc Đồng Tử: spinning strikes; for every 20% HP lost, a 10% chance of an extra 60% spin.
  dark_spin: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      const R = u.stats.aoeRadius;
      w.emit({ type: 'fx', fx: 'spin', x: u.x, y: u.y, r: R, angle: w.rng.next() * Math.PI * 2, side: u.side, color: 0x6a2a8a });
      const tiers = Math.floor((1 - u.hp / u.maxHp) / s.params.perLost + 1e-6);
      let extra = 0;
      for (let i = 0; i < tiers; i++) if (w.rng.chance(s.params.chance)) extra++;
      for (let i = 0; i < extra; i++) {
        w.emit({ type: 'fx', fx: 'spin', x: u.x, y: u.y, r: R * 1.05, angle: w.rng.next() * Math.PI * 2, side: u.side, color: 0xb04aff, delay: 0.12 * (i + 1) });
        for (const e of enemiesInRadius(w, u.side, u.x, u.y, R, (e) => canTarget(u, e))) hit(w, u, e, { ...ctx, target: e }, s.params.mul);
      }
    },
  },
  // Hắc Đồng Tử: the first time it would die it hangs on at 1 HP for 2 s.
  last_stand: {
    deathPriority: -1,
    saveFromDeath(w, u, s, victim) {
      if (victim !== u) return false;
      if (s.mem.until === undefined) {
        s.mem.until = w.time + s.params.duration;
        w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xff2a4a });
      }
      if (w.time >= s.mem.until) return false;
      u.hp = 1;
      return true;
    },
  },
  // Trấn Mộ Thú: thunder-claw sweep around itself that hits harder the more HP it has lost.
  low_hp_rage: {
    customFx: true,
    onBeforeAttack(w, u, s, ctx) {
      const lost = 1 - u.hp / u.maxHp;
      ctx.damage *= 1 + s.params.max * lost;
      // the claws are drawn on the enemies it actually hits (allies are never touched)
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, u.stats.aoeRadius, (e) => canTarget(u, e)))
        w.emit({ type: 'fx', fx: 'thunderclaw', x: e.x, y: e.y, r: 1.1, side: u.side, angle: w.rng.next() * Math.PI * 2, spread: lost });
    },
    // below half HP it roars now and then: allies nearby hit 30% harder for a while
    onUpdate(w, u, s) {
      if (u.deploying || u.deployTimer > 0 || u.hp / u.maxHp >= s.params.roarBelow || s.mem.roarT > w.time) return;
      s.mem.roarT = w.time + s.params.roarEvery;
      w.emit({ type: 'fx', fx: 'roar', x: u.x, y: u.y, r: s.params.roarRadius, side: u.side, color: 0xff9a3a });
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.roarRadius, (a) => a.kind === 'shikigami' && a.dormant <= 0))
        addStatus(a, 'atkUp', s.params.roarTime, s.params.roarAtk, u.id, 'tranmo_roar');
    },
  },
  // Tỳ Cầu: summons a pup every few seconds, and a litter when it falls.
  summon_pups: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      spawnPups(w, u, 1);
    },
    onDeath(w, u, s) {
      spawnPups(w, u, s.params.onDeath);
    },
  },
  // Châm Nữ: every Nth needle also deals a share of the target's max HP.
  pct_strike: {
    onBeforeAttack(w, u, s, ctx) {
      if (u.attackCount % s.params.every !== 0) return;
      ctx.damage += ctx.target.maxHp * s.params.pct;
      w.emit({ type: 'fx', fx: 'pierce', x: ctx.target.x, y: ctx.target.y, side: u.side, delay: 0.25 });
    },
  },
  // Hồ Hỏa: fox fire around it keeps every enemy nearby burning (air too).
  fire_aura: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.tick, dt, true)) return;
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed))
        w.damage(u, e, s.params.dmg * powerOf0(u), { spell: true });
    },
  },
  // Nguyệt Ma Thố: every few seconds turns the strongest enemy shikigami in range into a rabbit.
  morph_shot: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt, true)) return;
      const r = u.stats.range + u.radius;
      const foe = enemiesInRadius(w, u.side, u.x, u.y, r, (e) => e.kind === 'shikigami' && !e.morphed && canTarget(u, e))
        .sort((a, b) => (b.def?.cost ?? 0) - (a.def?.cost ?? 0) || b.hp - a.hp)[0];
      if (!foe) { s.mem.t = s.params.interval; return; }
      addStatus(foe, 'morph', s.params.duration, 1, u.id, 'morph');
      w.emit({ type: 'fx', fx: 'moonmorph', x: foe.x, y: foe.y, x2: u.x, y2: u.y, side: u.side });
    },
  },
  // Tiểu Hắc: a healing wave every few seconds for allied shikigami around it.
  heal_wave: {
    onUpdate(w, u, s, dt) {
      if (!every(s.mem, 't', s.params.interval, dt)) return;
      const as = alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0);
      w.emit({ type: 'fx', fx: 'healwave', x: u.x, y: u.y, r: s.params.radius, side: u.side });
      for (const a of as) w.heal(a, s.params.amount * powerOf0(u));
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => !e.burrowed && !e.isBuilding)) w.damage(u, e, s.params.damage * powerOf0(u), { spell: true });
    },
  },
  // Thế Hồn: flag; World.damage moves part of the damage allies take onto this totem.
  soul_share: {},
};
Object.assign(SKILLS, ONI_SKILLS);
