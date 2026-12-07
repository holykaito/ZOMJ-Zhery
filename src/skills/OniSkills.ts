// Skills of the Bách Quỷ batch (Diêm Ma, Mạnh Bà, Phán Quan ...). Merged into SKILLS at the end of SkillRegistry.
// Everything here is deterministic: only w.rng and the sim clock, never Math.random / Date.
import type { SkillImpl } from './SkillTypes';
import type { Unit } from '../entities/Unit';
import { addStatus, removeStatuses } from '../combat/StatusSystem';
import { isDebuff } from '../entities/Status';
import { alliesInRadius, enemiesInRadius, canTarget, gap } from '../combat/Targeting';
import { hit } from '../combat/Attack';
import { ARENA } from '../data/config';
import { dist } from '../core/math';
import { angleDiff } from '../core/math';
import { datan2, dcos, dsin, hyp } from '../core/dmath';
import { SKILLS, pushUnit } from './SkillRegistry';

const powerOf = (u: Unit) => u.stats.damage / (u.def?.unit?.damage || u.stats.damage || 1);
const hpPowerOf = (u: Unit) => u.stats.hp / (u.def?.unit?.hp || u.stats.hp || 1);
const atk = (u: Unit) => u.stats.damage * u.dmgMul;
const inRiver = (y: number) => y > ARENA.riverTop && y < ARENA.riverBottom;
const onBridgeX = (x: number) => ARENA.bridges.some((b) => Math.abs(b - x) <= ARENA.bridgeHalfWidth);

function every(mem: Record<string, any>, key: string, interval: number, dt: number, startFull = false): boolean {
  if (mem[key] === undefined) mem[key] = startFull ? interval : 0;
  mem[key] += dt;
  if (mem[key] >= interval) { mem[key] -= interval; return true; }
  return false;
}

/** Interrupt every charge ("xung kích") state on a unit. */
export function breakCharge(w: any, e: Unit) {
  if (!e.charging) return;
  e.charging = false;
  for (const s of e.skills) SKILLS[s.id]?.onChargeBreak?.(w, e, s);
}

export const ONI_SKILLS: Record<string, SkillImpl> = {
  // Diêm Ma: hits mute shikigami and Đại Linh; shikigami may turn into a bun imp.
  mute_hit: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind === 'tower') return;
      addStatus(target, 'mute', s.params.duration, 1, u.id, 'mute');
      if (target.kind === 'shikigami' && !target.morphed && w.rng.chance(s.params.morphChance)) {
        addStatus(target, 'morph', s.params.morphDuration, 3, u.id, 'morph');
        w.emit({ type: 'fx', fx: 'moonmorph', x: target.x, y: target.y, x2: u.x, y2: u.y, side: u.side });
      }
    },
  },
  // Diêm Ma: enemies inside the radius cannot revive or summon (checked by World.summonBlocked).
  summon_seal: {
    onSpawn(w, u, s) { w.emit({ type: 'fx', fx: 'ring', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0xb04aff }); },
  },
  // Bạch Đồng Tử: each attack plants a flag; allies inside the blast area get a small shield.
  flag_shield: {
    onBeforeAttack(w, u, s, ctx) {
      const t = ctx.target, amt = s.params.amount * hpPowerOf(u);
      w.emit({ type: 'fx', fx: 'mourningflag', x: t.x, y: t.y, r: u.stats.aoeRadius, side: u.side, color: 0xff7a2a });
      for (const a of alliesInRadius(w, u.side, t.x, t.y, u.stats.aoeRadius, (a) => a.kind === 'shikigami' && a.dormant <= 0)) {
        a.shield = Math.max(a.shield, amt);
        a.shieldTime = Math.max(a.shieldTime, s.params.duration);
        a.quietShield = true;
      }
    },
  },
  // Phán Quan: the "Tử" glyph flies up to 15 tiles and hurts everything on its path, more the lower their HP.
  death_glyph: {
    onBeforeAttack(w, u, s, ctx) {
      ctx.cancel = true;
      const t = ctx.target, base = ctx.damage;
      const dd = hyp(t.x - u.x, t.y - u.y) || 1;
      const ex = Math.max(0.3, Math.min(ARENA.width - 0.3, u.x + ((t.x - u.x) / dd) * s.params.len));
      const ey = Math.max(0.3, Math.min(ARENA.height - 0.3, u.y + ((t.y - u.y) / dd) * s.params.len));
      const ox = u.x, oy = u.y - 0.3, seen = new Set<number>();
      w.addProjectile({
        side: u.side, x: ox, y: oy, speed: s.params.speed, target: null, tx: ex, ty: ey, color: 0x1a1020, ox, oy, style: 'ofuda',
        onStep: (p) => {
          for (const e of enemiesInRadius(w, u.side, p.x, p.y, s.params.width, (e) => canTarget(u, e))) {
            if (seen.has(e.id)) continue;
            seen.add(e.id);
            const lost = 1 - Math.max(0, Math.min(1, e.hp / e.maxHp));
            hit(w, u, e, { target: e, damage: base * (1 + s.params.bonus * lost), projectile: true });
          }
          return false;
        },
        onArrive: () => {},
      });
    },
  },
  // Mạnh Bà: mutes the enemies around her when she arrives; after 3 s of walking she charges, bumping shikigami away.
  charge_rush: {
    onSpawn(w, u, s) {
      w.emit({ type: 'fx', fx: 'purplepour', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0x9a4ae0 });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e.kind !== 'tower' && !e.burrowed))
        addStatus(e, 'mute', s.params.mute, 1, u.id, 'mute');
    },
    onUpdate(w, u, s, dt) {
      if (u.deploying) return;
      if (!s.mem.on) {
        if (u.moving) s.mem.t = (s.mem.t ?? 0) + dt;
        if ((s.mem.t ?? 0) >= s.params.delay) { s.mem.on = true; s.mem.bumped = new Set<number>(); w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xff8a3a }); }
        u.charging = !!s.mem.on;
        return;
      }
      u.charging = true;
      addStatus(u, 'hasteMove', 0.2, s.params.speed, u.id, 'charge');
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, u.radius + 0.6, (e) => e.kind === 'shikigami' && !e.burrowed && !s.mem.bumped.has(e.id))) {
        if (hyp(e.x - u.x, e.y - u.y) > u.radius + e.radius + 0.25) continue;
        s.mem.bumped.add(e.id);
        pushUnit(e, e.x - u.x, e.y - u.y, s.params.knock / Math.max(1, e.stats.mass / 6));
        addStatus(e, 'mute', s.params.mute, 1, u.id, 'mute');
        w.emit({ type: 'fx', fx: 'ring', x: e.x, y: e.y, r: 1.0, side: u.side, color: 0xffb04a });
      }
    },
    onBeforeAttack(w, u, s, ctx) {
      if (!s.mem.on) return;
      ctx.damage *= s.params.mul;
      s.mem.on = false; s.mem.t = 0; u.charging = false;
      removeStatuses(u, (st) => st.key === 'charge');
      w.emit({ type: 'fx', fx: 'explode', x: ctx.target.x, y: ctx.target.y, r: 1.5, side: u.side, color: 0xff8a3a });
    },
    onChargeBreak(w, u, s) {
      s.mem.on = false; s.mem.t = 0; u.charging = false;
      removeStatuses(u, (st) => st.key === 'charge');
    },
  },
  // Huệ Bỉ Thọ: plants a carp flag (heals nearby allies, gives 1 quỷ hỏa when it fades) and reels in targets with a rod.
  carp_flag: {
    onUpdate(w, u, s) {
      if (u.deploying) return;
      if (!s.mem.planted) {
        s.mem.planted = true;
        const side = u.side;
        let paid = false;
        w.emit({ type: 'fx', fx: 'ring', x: u.x, y: u.y, r: s.params.radius, side, color: 0x8fe0a8 });
        w.addZone({
          kind: 'carpmist', side, x: u.x, y: u.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 0.5,
          color: 0xff8a3a, sourceId: u.id, params: {},
          onTick: (z) => {
            for (const a of alliesInRadius(w, z.side, z.x, z.y, z.r, (a) => a.kind === 'shikigami' && a.dormant <= 0)) w.heal(a, a.maxHp * s.params.healPct);
          },
          onUpdate: (z) => { if (z.remaining <= 0 && !paid) { paid = true; w.addElixir(side, 1); } },
        });
      }
      const t = u.target;
      if (!t || !t.alive || t.kind !== 'shikigami' || u.stunned || w.time < (s.mem.pullAt ?? 0) || t.dormant > 0 || t.spirit > 0) return;
      const g = gap(u, t);
      if (g <= u.stats.range + 0.3 || g > s.params.pullRange || !canTarget(u, t)) return;
      const d = hyp(t.x - u.x, t.y - u.y) || 1, k = (u.radius + t.radius + 0.15) / d;
      const nx = u.x + (t.x - u.x) * k, ny = u.y + (t.y - u.y) * k;
      if (t.stats.movement === 'ground' && inRiver(ny) && !onBridgeX(nx)) return;
      s.mem.pullAt = w.time + s.params.pullCd;
      w.emit({ type: 'fx', fx: 'link', x: u.x, y: u.y, x2: t.x, y2: t.y, side: u.side, color: 0xff8a3a });
      t.x = nx; t.y = ny;
    },
  },
  // Dạ Xoa: every 3rd blow also spits a water jet 3 tiles ahead.
  water_jet: {
    onBeforeAttack(_w, _u, s) {
      s.mem.n = (s.mem.n ?? 0) + 1;
      s.mem.fire = s.mem.n % s.params.every === 0;
    },
    onHit(w, u, s, target) {
      if (!s.mem.fire) return;
      s.mem.fire = false;
      const ang = datan2(target.y - u.y, target.x - u.x), len = s.params.len;
      w.emit({ type: 'fx', fx: 'cone', x: u.x, y: u.y, r: len, angle: ang, spread: 0.22, side: u.side, color: 0x6fd0ff });
      const dmg = atk(u);
      let got = 0;
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, len + 0.6, (e) => canTarget(u, e))) {
        const a = datan2(e.y - u.y, e.x - u.x), d = hyp(e.x - u.x, e.y - u.y);
        if (Math.abs(Math.sin(angleDiff(a, ang))) * d > s.params.width + e.radius || d - e.radius > len) continue;
        if (Math.cos(angleDiff(a, ang)) < 0) continue;
        hit(w, u, e, { target: e, damage: dmg });
        got++;
      }
      if (got > 0) {
        u.shield += s.params.shield * got * hpPowerOf(u);
        u.shieldTime = Math.max(u.shieldTime, s.params.shieldTime);
      }
    },
  },
  // Cổ Lung Hỏa: a soul-fire seal slows attacks; when the marked unit dies its killer's side gains 1 quỷ hỏa (World.kill).
  soul_flame: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami') return;
      addStatus(target, 'atkSlow', s.params.duration, s.params.slow, u.id, 'soulfire');
    },
  },
  // Bách Mục Quỷ: 40% to strike a second target; 5 eye marks bloom into an explosion that may burn an enemy quỷ hỏa.
  multi_eye: {
    onBeforeAttack(w, u, s, ctx) {
      if (!w.rng.chance(s.params.chance)) return;
      const t = ctx.target;
      const e = enemiesInRadius(w, u.side, t.x, t.y, s.params.radius, (e) => e !== t && canTarget(u, e))
        .sort((a, b) => dist(t.x, t.y, a.x, a.y) - dist(t.x, t.y, b.x, b.y))[0];
      if (e) hit(w, u, e, { target: e, damage: ctx.damage, projectile: true });
    },
    onHit(w, u, s, target) {
      if (!target.alive || target.kind === 'tower') return;
      const eyes: Record<number, { n: number; at: number }> = (s.mem.eyes ??= {});
      const e = (eyes[target.id] ??= { n: 0, at: 0 });
      if (e.at > 0) return;
      if (++e.n >= s.params.stacks) { e.n = 0; e.at = w.time + s.params.fuse; w.emit({ type: 'fx', fx: 'ring', x: target.x, y: target.y, r: 0.9, side: u.side, color: 0x6a1a9a }); }
    },
    onUpdate(w, u, s) {
      const eyes: Record<number, { n: number; at: number }> | undefined = s.mem.eyes;
      if (!eyes) return;
      for (const k of Object.keys(eyes)) {
        const id = Number(k), e = eyes[id], t = w.getUnit(id);
        if (!t || !t.alive) { delete eyes[id]; continue; }
        if (e.at <= 0 || w.time < e.at) continue;
        e.at = 0;
        w.emit({ type: 'fx', fx: 'explode', x: t.x, y: t.y, r: 1.2, side: u.side, color: 0x8a2ae0 });
        w.damage(u, t, atk(u) * s.params.mul, { spell: true });
        if (w.rng.chance(s.params.elixirChance)) w.addElixir(t.side, -1);
      }
    },
  },
  // Huy Dạ Cơ: flag read by World.playCard / debtUnit.
  elixir_debt: {},
  // Ngôn Linh: flag read by World (enemy quỷ hỏa regenerates slower; every 3rd card the next costs +1).
  elixir_tax: {},
  // Ngôn Linh: attackers may be muted when they hit it (3 s cooldown per attacker).
  word_curse: {
    customFx: true,
    onBeforeAttack(w, u) {
      w.emit({ type: 'fx', fx: 'talismanburst', x: u.x, y: u.y, r: u.stats.aoeRadius, side: u.side, color: 0xff3a3a });
    },
    onDamaged(w, u, s, _amt, source) {
      if (source.kind === 'tower' || !source.alive) return;
      const cd: Record<number, number> = (s.mem.cd ??= {});
      if ((cd[source.id] ?? 0) > w.time || !w.rng.chance(s.params.chance)) return;
      cd[source.id] = w.time + s.params.cooldown;
      addStatus(source, 'mute', s.params.duration, 1, u.id, 'mute');
    },
  },
  // Tỳ Mộc Đồng Tử: every enemy crowding around it cuts its damage by 3% (max 30%).
  crowd_weaken: {
    onBeforeAttack(w, u, s, ctx) {
      const n = enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => canTarget(u, e) || e === ctx.target).length;
      ctx.damage *= 1 - Math.min(s.params.cap, n * s.params.per);
    },
  },
  // Chổi Thần: sweeping on arrival strips every buff (and shield) from nearby enemy shikigami.
  sweep_buffs: {
    onSpawn(w, u, s) {
      w.emit({ type: 'fx', fx: 'breeze', x: u.x, y: u.y, r: s.params.radius, side: u.side });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e.kind === 'shikigami' && !e.burrowed)) {
        removeStatuses(e, (st) => !isDebuff(st));
        e.shield = 0; e.shieldTime = 0; e.shieldKnock = 0;
      }
    },
  },
  // Cổ Độc Sư: poison moths; the poison leaps to the dead unit's neighbours.
  poison_moth: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami') return;
      const key = 'gudoc_' + u.id;
      addStatus(target, 'poison', s.params.duration, s.params.pct, u.id, key);
      const st = target.statuses.find((x) => x.key === key);
      if (st) st.spread = s.params.spread;
    },
  },
  // Li Miêu: hit enemy shikigami are forced to attack her.
  taunt_hit: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami') return;
      addStatus(target, 'taunt', s.params.duration, 1, u.id, 'taunt_' + u.id);
    },
  },
  // Hoang: each attack adds a star; at 6 the astral state rains meteors around it (kills call one more).
  astral: {
    onHit(w, u, s, target) {
      if (s.mem.on || !target) return;
      s.mem.stk = Math.min(s.params.max, (s.mem.stk ?? 0) + 1);
      if (s.mem.stk >= s.params.max) {
        s.mem.on = true; s.mem.until = w.time + s.params.duration; s.mem.k = 0; s.mem.nextAt = w.time;
        u.shield = Math.max(u.shield, u.maxHp * s.params.shield); u.shieldTime = Math.max(u.shieldTime, s.params.duration + 1);
        w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: 0xb070ff });
      }
    },
    onUpdate(w, u, s) {
      const pend: { at: number; x: number; y: number; bonus: boolean }[] = (s.mem.pend ??= []);
      if (s.mem.on) {
        if (w.time >= s.mem.until) { s.mem.on = false; s.mem.stk = 0; }
        else if (s.mem.k < s.params.count && w.time >= s.mem.nextAt) {
          // meteors alternate between the outer ring (radius = attack range) and the inner ring, six each
          const ring = s.mem.k % 2, idx = Math.floor(s.mem.k / 2), per = Math.max(1, Math.floor(s.params.count / 2));
          const a = (idx / per) * Math.PI * 2 + (ring ? Math.PI / per : 0), rad = ring ? s.params.inner : s.params.radius;
          const x = Math.max(0.5, Math.min(ARENA.width - 0.5, u.x + dcos(a) * rad)), y = Math.max(0.5, Math.min(ARENA.height - 0.5, u.y + dsin(a) * rad));
          w.emit({ type: 'fx', fx: 'meteorfall', x, y, r: s.params.hitR, side: u.side, color: 0xb070ff });
          pend.push({ at: w.time + 0.5, x, y, bonus: false });
          s.mem.k++; s.mem.nextAt = w.time + s.params.duration / s.params.count;
        }
      }
      if (!pend.length) return;
      for (let i = 0; i < pend.length; i++) {
        const m = pend[i];
        if (w.time < m.at) continue;
        pend.splice(i--, 1);
        w.emit({ type: 'fx', fx: 'meteorblast', x: m.x, y: m.y, r: s.params.hitR, side: u.side, color: 0x9a4aff });
        for (const e of enemiesInRadius(w, u.side, m.x, m.y, s.params.hitR, (e) => canTarget(u, e, true))) {
          const was = e.alive;
          w.damage(u, e, atk(u) * s.params.mul * (e.isBuilding ? 0.5 : 1), { spell: true });
          if (was && !e.alive && (s.mem.chain ?? 0) < s.params.chainMax) { s.mem.chain = (s.mem.chain ?? 0) + 1; pend.push({ at: w.time + 0.5, x: e.x, y: e.y, bonus: true }); w.emit({ type: 'fx', fx: 'meteorfall', x: e.x, y: e.y, r: s.params.hitR, side: u.side, color: 0xb070ff }); }
        }
      }
      if (!s.mem.on && !pend.length) s.mem.chain = 0;
    },
  },
  // Ngự Soạn Tân / Vũ Nữ-like: hit enemies run 20% slower (move only).
  move_slow_hit: {
    onBeforeAttack(w, u, s, ctx) {
      // the volley is a rain of arrows that stays stuck in the ground for as long as the slow lasts
      const t = ctx.target, fall = Math.max(0.4, hyp(t.x - u.x, t.y - u.y) / (u.stats.projectileSpeed || 13));
      w.addZone({ kind: 'arrowfield', side: u.side, x: t.x, y: t.y, r: u.stats.aoeRadius, remaining: fall + s.params.duration, tickEvery: 1, color: 0xe0b83a, sourceId: u.id, params: { fall, ox: u.x, oy: u.y } });
    },
    onHit(w, u, s, target) {
      if (target.alive && target.kind === 'shikigami') addStatus(target, 'slowMove', s.params.duration, s.params.value, u.id, 'slowmove_' + u.id);
    },
  },
  // Bất Tri Hỏa: butterfly barrier aura; first death -> butterfly -> revives as a burning melee fan dancer.
  butterfly_barrier: {
    deathPriority: 1,
    customFx: true,
    onBeforeAttack(w, u, s) {
      if (s.mem.rage) w.emit({ type: 'fx', fx: 'fanspin', x: u.x, y: u.y, r: s.params.fanR, side: u.side, color: 0xff7a1a });
    },
    onUpdate(w, u, s, dt) {
      if (s.mem.rage || u.deploying) return;
      if (every(s.mem, 'p', 2, dt, true)) w.emit({ type: 'fx', fx: 'shieldpulse', x: u.x, y: u.y, r: s.params.radius, side: u.side, color: 0x7fe0ff });
      if (!every(s.mem, 't', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0)) {
        addStatus(a, 'hasteAtk', 0.4, s.params.haste, u.id, 'bfly_haste');
        addStatus(a, 'atkUp', 0.4, s.params.dmg, u.id, 'bfly_atk');
      }
    },
    saveFromDeath(w, u, s, victim) {
      if (victim !== u || s.mem.rage || u.savedBy.has('butterfly')) return false;
      u.savedBy.add('butterfly');
      w.makeDormant(u, 'egg', s.params.eggTime, u.maxHp * s.params.eggHp, s.params.revive, 'butterfly_barrier');
      u.ghost = true; // butterfly form is just a picture: untargetable, always turns
      return true;
    },
    onHit(w, u, s, _t, dealt) {
      if (s.mem.rage && dealt > 0) w.heal(u, dealt * s.params.lifesteal);
    },
    onRevive(w, u, s) {
      s.mem.rage = true;
      u.stats = { ...u.stats, range: 0.8, attackShape: 'self', aoeRadius: s.params.fanR, projectileSpeed: 0, damage: Math.round(u.stats.damage * (1 + s.params.rageAtk)), hitSpeed: u.stats.hitSpeed * 0.85 };
      w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: s.params.fanR, side: u.side, color: 0xff7a1a });
    },
  },
  // Quỷ Thiết: extra slash under 70% HP, true-damage sweep under 35% (2 s cooldown, both may fire together).
  executioner: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind === 'tower' || w.time < (s.mem.cd ?? 0)) return;
      const frac = target.hp / target.maxHp, base = atk(u);
      let did = false;
      if (frac < s.params.t1) {
        did = true;
        w.emit({ type: 'fx', fx: 'slash', x: target.x, y: target.y, r: 1.2, angle: datan2(target.y - u.y, target.x - u.x), spread: Math.PI, side: u.side, color: 0xff4a4a });
        w.damage(u, target, base * s.params.slash, {});
      }
      if (frac < s.params.t2) {
        did = true;
        w.emit({ type: 'fx', fx: 'explode', x: target.x, y: target.y, r: s.params.r, side: u.side, color: 0xff2a2a });
        for (const e of enemiesInRadius(w, u.side, target.x, target.y, s.params.r, (e) => canTarget(u, e) || e === target))
          w.damage(u, e, base * s.params.sweep, { trueDmg: true });
      }
      if (did) s.mem.cd = w.time + s.params.cooldown;
    },
  },
  // Thực Phát Quỷ: every 3rd blow also breathes a 90° smoke cone that hurts, knocks back and breaks charge states.
  smoke_cone: {
    onBeforeAttack(w, u, s, ctx) {
      s.mem.n = (s.mem.n ?? 0) + 1;
      if (s.mem.n % s.params.every !== 0) return;
      const t = ctx.target, ang = datan2(t.y - u.y, t.x - u.x), half = (s.params.angle * Math.PI) / 180;
      w.emit({ type: 'fx', fx: 'cone', x: u.x, y: u.y, r: s.params.len, angle: ang, spread: half, side: u.side, color: 0xd8d8e8 });
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.len, (e) => canTarget(u, e) || e === t)) {
        if (e !== t && Math.abs(angleDiff(datan2(e.y - u.y, e.x - u.x), ang)) > half) continue;
        hit(w, u, e, { target: e, damage: ctx.damage * s.params.mul });
        if (!e.alive || e.isBuilding) continue;
        breakCharge(w, e);
        pushUnit(e, e.x - u.x, e.y - u.y, s.params.knock);
      }
    },
  },
  // Vũ Nữ: every 4 s (first after 2 s) a rain falls around her: cleanses allies (not morph), slows enemies.
  rain_dance: {
    onUpdate(w, u, s, dt) {
      if (u.deploying) return;
      if (s.mem.next === undefined) s.mem.next = w.time + s.params.first;
      if (!s.mem.until && w.time >= s.mem.next) {
        s.mem.until = w.time + s.params.duration; s.mem.next = w.time + s.params.every; s.mem.tick = 0;
        w.addZone({ kind: 'rainfield', side: u.side, x: u.x, y: u.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 1, color: 0x6fb0ff, sourceId: u.id, params: {},
          onUpdate: (z) => { const o = w.getUnit(z.sourceId); if (!o || !o.alive) z.remaining = 0; else { z.x = o.x; z.y = o.y; } } });
      }
      if (!s.mem.until) return;
      if (w.time >= s.mem.until) { s.mem.until = 0; return; }
      if (!every(s.mem, 'tick', 0.25, dt, true)) return;
      for (const a of alliesInRadius(w, u.side, u.x, u.y, s.params.radius, (a) => a.kind === 'shikigami' && a.dormant <= 0))
        removeStatuses(a, (st) => isDebuff(st) && st.type !== 'morph');
      for (const e of enemiesInRadius(w, u.side, u.x, u.y, s.params.radius, (e) => e.kind === 'shikigami' && !e.burrowed)) {
        addStatus(e, 'atkSlow', 0.4, s.params.slow, u.id, 'rain_atk');
        addStatus(e, 'slowMove', 0.4, s.params.slow, u.id, 'rain_move');
      }
    },
  },
  // Yên Yên La: a white smoke at the target slows enemy attacks and softens ranged hits on allies inside it.
  smoke_screen: {
    onHit(w, u, s, target) {
      if (!target.alive) return;
      (s.mem.zone as any)?.remaining !== undefined && ((s.mem.zone as any).remaining = 0);
      s.mem.zone = w.addZone({
        kind: 'smokeveil', side: u.side, x: target.x, y: target.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 0.25,
        color: 0xf2f2f2, sourceId: u.id, params: {},
        onTick: (z) => {
          for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => e.kind === 'shikigami' && !e.burrowed)) addStatus(e, 'atkSlow', 0.5, s.params.atkSlow, z.sourceId, 'smoke_atk');
          for (const a of alliesInRadius(w, z.side, z.x, z.y, z.r, (a) => a.kind === 'shikigami')) addStatus(a, 'rangedDef', 0.5, s.params.rangedDef, z.sourceId, 'smoke_def');
        },
      });
    },
  },
  // Bất Tương Hồ Thiền: the first hit on each target swaps max HP (lost HP% is kept), ATK, attack speed and move speed.
  stat_swap: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind !== 'shikigami' || target.dormant > 0 || target.spirit > 0 || target.morphed) return;
      const done: Record<number, number> = (s.mem.done ??= {});
      if (done[target.id]) return;
      done[target.id] = 1;
      const lostU = 1 - u.hp / u.maxHp, lostT = 1 - target.hp / target.maxHp;
      const su = u.stats, st = target.stats, nu = { ...su }, nt = { ...st };
      // each stat is swapped only when the enemy's value is better than ours (attack speed: shorter interval is better)
      if (target.maxHp > u.maxHp) {
        const mu = u.maxHp, mt = target.maxHp;
        u.maxHp = mt; target.maxHp = mu;
        u.hp = Math.max(1, mt * (1 - lostU)); target.hp = Math.max(1, mu * (1 - lostT));
      }
      if (st.damage > su.damage) { nu.damage = st.damage; nt.damage = su.damage; }
      if (st.hitSpeed < su.hitSpeed) { nu.hitSpeed = st.hitSpeed; nt.hitSpeed = su.hitSpeed; }
      if (st.speed > su.speed) { nu.speed = st.speed; nt.speed = su.speed; }
      u.stats = nu; target.stats = nt;
      w.emit({ type: 'fx', fx: 'dice', x: u.x, y: u.y, x2: target.x, y2: target.y, side: u.side });
    },
  },
  // Bất Tương Hồ Thiền: every 6 s a fox zone at the target hurts enemies and heals allies.
  fox_zone: {
    onUpdate(w, u, s) {
      if (u.deploying || !u.target || !u.target.alive) return;
      if (s.mem.next === undefined) s.mem.next = w.time + s.params.interval;
      if (w.time < s.mem.next) return;
      s.mem.next = w.time + s.params.interval;
      const t = u.target;
      w.addZone({
        kind: 'foxbloom', side: u.side, x: t.x, y: t.y, r: s.params.radius, remaining: s.params.duration, tickEvery: 0.5,
        color: 0xffa0d0, sourceId: u.id, params: {},
        onTick: (z) => {
          const src = w.getUnit(z.sourceId);
          for (const e of enemiesInRadius(w, z.side, z.x, z.y, z.r, (e) => !e.burrowed)) w.damage(src && src.alive ? src : null, e, (src ? atk(src) : 30) * s.params.dmg * (e.isBuilding ? 0.5 : 1), { spell: true });
          for (const a of alliesInRadius(w, z.side, z.x, z.y, z.r, (a) => a.kind === 'shikigami' && a.dormant <= 0)) w.heal(a, a.maxHp * s.params.heal);
        },
      });
    },
  },
  // Thanh Cơ: poison flames; each hit on a shikigami or Đại Linh adds an erosion stack (+5% damage taken from all sources).
  toxic_flame: {
    onHit(w, u, s, target) {
      if (!target.alive || target.kind === 'tower') return;
      if (target.kind === 'shikigami') addStatus(target, 'poison', s.params.duration, s.params.pct, u.id, 'thanhco_' + u.id);
      const ex = target.statuses.find((x) => x.key === 'erode');
      const v = Math.min(s.params.cap * s.params.erode, (ex?.value ?? 0) + s.params.erode);
      if (ex) { ex.value = v; ex.remaining = Math.max(ex.remaining, s.params.erodeTime); }
      else target.statuses.push({ type: 'vuln', key: 'erode', remaining: s.params.erodeTime, value: v, sourceId: u.id, tick: 0 });
    },
  },
};
export { powerOf };
