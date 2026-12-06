// Spell (Pháp thuật) behaviours, keyed by SpellStats.effect in data/cards.ts.
import type { CardDef } from '../data/types';
import type { World } from '../combat/World';
import { addStatus, removeStatuses } from '../combat/StatusSystem';
import { isDebuff } from '../entities/Status';
import { pushUnit } from './SkillRegistry';
import { enemiesInRadius as rawEnemiesInRadius, alliesInRadius } from '../combat/Targeting';

/** Opponent spell cards cannot touch a unit that is immune to them (Hoang in astral state). */
const enemiesInRadius: typeof rawEnemiesInRadius = (w, side, x, y, r, f) => rawEnemiesInRadius(w, side, x, y, r, (e) => !e.spellImmune && (!f || f(e)));
import { spellDamageAt, levelMul, spellDurMul } from '../cards/CardStats';
import { dist } from '../core/math';
import { datan2, dcos, dsin, hyp } from '../core/dmath';

/** Run fn after `delay` seconds of battle time (an invisible timer zone). */
function after(w: World, side: 0 | 1, delay: number, fn: () => void) {
  let fired = false;
  w.addZone({
    kind: 'timer', side, x: 0, y: 0, r: 0, remaining: delay, tickEvery: 0, color: 0, sourceId: 0, params: {},
    onUpdate: (z) => { if (!fired && z.remaining <= 0) { fired = true; fn(); } },
  });
}

function kingOf(w: World, side: 0 | 1, x: number, y: number) {
  const king = w.towers(side).find((t) => t.isKing) ?? w.towers(side)[0];
  return king ? { x: king.x, y: king.y } : { x, y };
}

type SpellFn = (w: World, side: 0 | 1, def: CardDef, x: number, y: number, level: number) => void;

const SPELLS: Record<string, SpellFn> = {
  // Phù Chú: talisman flies from the king tower and strikes the first enemy it meets inside the area.
  ofuda_shot(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage, towerDamage } = spellDamageAt(def, level);
    const king = w.towers(side).find((t) => t.isKing) ?? w.towers(side)[0];
    const sx = king ? king.x : x, sy = king ? king.y : y;
    const strike = (tx: number, ty: number, victim: ReturnType<World['getUnit']>) => {
      w.emit({ type: 'fx', fx: 'explode', x: tx, y: ty, r: 0.7, side, color: 0x9fe0ff });
      if (victim && victim.alive) w.damage(null, victim, victim.kind === 'tower' ? towerDamage : damage, { spell: true });
    };
    w.addProjectile({
      side, x: sx, y: sy, speed: sp.projectileSpeed, target: null, tx: x, ty: y, color: def.color, style: 'ofuda_blue',
      onStep: (p) => {
        if (dist(p.x, p.y, x, y) > sp.radius) return false;
        const e = enemiesInRadius(w, side, p.x, p.y, 0.35, (e) => !e.burrowed && !e.invisible)[0];
        if (!e) return false;
        strike(p.x, p.y, e);
        return true;
      },
      onArrive: () => {
        const e = enemiesInRadius(w, side, x, y, sp.radius, (e) => !e.burrowed && !e.invisible)
          .sort((a, b) => dist(x, y, a.x, a.y) - dist(x, y, b.x, b.y))[0];
        strike(e ? e.x : x, e ? e.y : y, e ?? null);
      },
    });
  },
  // Lôi Quang: lightning from the sky strikes every enemy in the area: heavy damage + stun (towers: reduced damage, no stun).
  thunder(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage, towerDamage } = spellDamageAt(def, level);
    // storm cloud gathers over the area, bolts hit every enemy, then a few slower stray bolts
    w.emit({ type: 'fx', fx: 'thunderstorm', x, y, r: sp.radius, side, color: 0xb8a8ff });
    // at most 4 targets: the sturdiest enemies in the area
    const foes = enemiesInRadius(w, side, x, y, sp.radius, (e) => !e.burrowed).sort((a, b) => b.hp - a.hp).slice(0, sp.params.max ?? 4);
    for (const e of foes) {
      w.emit({ type: 'fx', fx: 'thunderbolt', x: e.x, y: e.y, side, color: 0xc8b8ff });
      w.damage(null, e, e.kind === 'tower' ? towerDamage : damage, { spell: true });
      if (e.alive && e.kind !== 'tower') addStatus(e, 'stun', sp.params.stun, 1, 0, 'loiquang');
    }
    for (let i = 0; i < 4; i++) {
      const a = w.rng.next() * Math.PI * 2, r = Math.sqrt(w.rng.next()) * sp.radius * 0.9;
      w.emit({ type: 'fx', fx: 'thunderbolt', x: x + dcos(a) * r, y: y + dsin(a) * r, side, color: 0xc8b8ff, r: 0.7, delay: 0.15 + i * 0.25 });
    }
  },
  // Mắt Báo: allied ranged units in the area get extra attack range; stealthed / forest-hidden enemies there are exposed.
  hawkeye(w, side, def, x, y) {
    const sp = def.spell!;
    for (const a of alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind !== 'tower' && a.stats.range >= 2))
      addStatus(a, 'rangeUp', sp.duration, sp.params.range, 0, 'matbao');
    w.addZone({
      kind: 'eye', side, x, y, r: sp.radius, remaining: sp.duration, tickEvery: 0, color: def.color, sourceId: 0, params: {},
      onUpdate: (z) => {
        for (const e of enemiesInRadius(w, side, z.x, z.y, z.r)) e.exposed = 0.25;
      },
    });
  },
  // Ngôn Linh - Tinh: attack buff.
  buff_atk(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: def.color });
    for (const a of alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind !== 'tower')) addStatus(a, 'atkUp', sp.duration, sp.params.value, 0, 'tinh');
  },
  // Phù Chú - Sinh: defense buff.
  buff_def(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: def.color });
    for (const a of alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind !== 'tower')) addStatus(a, 'defUp', sp.duration, sp.params.value, 0, 'sinh');
  },
  // Tật Phong: attack speed + move speed.
  gale(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'gust', x, y, r: sp.radius, side, color: 0xff9ccf });
    for (const a of alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind === 'shikigami')) {
      addStatus(a, 'hasteAtk', sp.duration, sp.params.value, 0, 'gale_a');
      addStatus(a, 'hasteMove', sp.duration, sp.params.value, 0, 'gale_m');
    }
  },
  // Ngôn Linh - Thủ: shield own towers.
  tower_shield(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: def.color });
    for (const t of w.towers(side)) {
      t.shield = Math.max(t.shield, sp.params.shield);
      t.shieldTime = sp.duration;
    }
  },
  // Ngôn Linh - Trói: root enemies.
  root(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: def.color });
    w.addZone({ kind: 'root', side, x, y, r: sp.radius, remaining: 0.6, tickEvery: 0, color: def.color, sourceId: 0, params: {} });
    for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => e.kind === 'shikigami' && !e.burrowed)) { addStatus(e, 'root', sp.duration, 1, 0, 'troi'); addStatus(e, 'vuln', sp.duration, 0.15, 0, 'troi_v'); }
  },
  // Triệu Hồi - Luyện Ngục: burning zone that only hurts enemy shikigami.
  purgatory(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage } = spellDamageAt(def, level);
    w.addZone({
      kind: 'purgatory', side, x, y, r: sp.radius, remaining: sp.duration, tickEvery: sp.params.tick ?? 0.5,
      color: def.color, sourceId: 0, params: { damage },
      onTick: (z) => {
        for (const e of enemiesInRadius(w, side, z.x, z.y, z.r, (e) => e.kind === 'shikigami' && !e.burrowed)) w.damage(null, e, z.params.damage, { spell: true });
      },
    });
  },
  // Triệu Hồi - Tục Mệnh: allied shikigami that die inside become spirits (handled in World.kill).
  rebirth(w, side, def, x, y) {
    const sp = def.spell!;
    w.addZone({ kind: 'rebirth', side, x, y, r: sp.radius, remaining: sp.duration, tickEvery: 0, color: def.color, sourceId: 0, params: { ...sp.params } });
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: def.color });
  },
  // Thông Linh - Minh Điệp: pink dream butterflies; enemy shikigami inside heal less and may fall asleep.
  butterfly(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'sleepwave', x, y, r: sp.radius, side, color: 0xff9ad8 });
    w.addZone({
      kind: 'butterfly', side, x, y, r: sp.radius, remaining: sp.duration, tickEvery: sp.params.tick, tickTimer: 0.4, color: def.color, sourceId: 0, params: { ...sp.params },
      onUpdate: (z) => {
        for (const e of enemiesInRadius(w, side, z.x, z.y, z.r, (e) => e.kind === 'shikigami' && !e.burrowed)) addStatus(e, 'healCut', 0.3, z.params.healCut, 0, 'minhdiep');
      },
      onTick: (z) => {
        for (const e of enemiesInRadius(w, side, z.x, z.y, z.r, (e) => e.kind === 'shikigami' && !e.burrowed && !e.asleep)) {
          if (!w.rng.chance(z.params.chance)) continue;
          addStatus(e, 'sleep', z.params.sleep, 1, 0, 'sleep');
          w.emit({ type: 'fx', fx: 'sleepwave', x: e.x, y: e.y, r: 0.8, side, color: 0xff9ad8 });
        }
      },
    });
  },
  // Bí Thuật - Ảnh Phân Thân: every allied shikigami in the area gets a weak shadow copy after a short delay.
  shadow_clone(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: 0x6a4a9a });
    const src = alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind === 'shikigami' && !a.clone && a.spirit <= 0 && a.dormant <= 0 && !a.deploying && !!a.def);
    src.forEach((o, i) => {
      w.emit({ type: 'fx', fx: 'shadowclone', x: o.x, y: o.y, r: o.radius * 3, side, delay: i * 0.05 });
      after(w, side, sp.params.delay + i * 0.05, () => {
        if (w.phase === 'ended') return;
        const bx = o.alive ? o.x : x, by = o.alive ? o.y : y;
        const a = w.rng.next() * Math.PI * 2;
        const c = w.spawnUnit(o.def!, side, bx + dcos(a) * 0.6, by + dsin(a) * 0.4, o.level);
        c.stats = { ...o.stats };
        c.maxHp = Math.max(1, Math.round(o.maxHp * sp.params.hp));
        c.hp = c.maxHp;
        c.deployTimer = 0;
        c.clone = true;
        c.noRevive = true;
        c.spiritUsed = true;
        c.lifetime = sp.params.life;
        w.emit({ type: 'fx', fx: 'shadowclone', x: c.x, y: c.y, r: c.radius * 3, side });
      });
    });
  },
  // Tru Tà Tiễn: three volleys of arrows rain down on a wide area.
  arrow_rain(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage, towerDamage } = spellDamageAt(def, level);
    const n = sp.params.volleys;
    for (let i = 0; i < n; i++) {
      w.emit({ type: 'fx', fx: 'arrowrain', x, y, r: sp.radius, side, delay: i * sp.params.gap });
      after(w, side, 0.3 + i * sp.params.gap, () => {
        for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => !e.burrowed)) w.damage(null, e, (e.kind === 'tower' ? towerDamage : damage) / n, { spell: true });
      });
    }
  },
  // Tinh Chú: star seal locks the passive skills of enemy shikigami in the area.
  star_seal(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'starseal', x, y, r: sp.radius, side });
    for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => e.kind === 'shikigami')) {
      e.silenced = Math.max(e.silenced, sp.duration);
      e.burrowed = false;
      e.invisible = false;
    }
  },
  // Tiên Tri: phoenix wings bless allies with healing charges, each hit taken spends one.
  blessing(w, side, def, x, y, level) {
    const sp = def.spell!;
    const heal = Math.round(sp.params.heal * levelMul(level));
    w.emit({ type: 'fx', fx: 'phoenix', x, y, r: sp.radius, side });
    for (const a of alliesInRadius(w, side, x, y, sp.radius, (a) => a.kind === 'shikigami' && a.spirit <= 0)) {
      const ex = a.statuses.find((s) => s.type === 'mend');
      if (ex) { ex.value = Math.max(ex.value, sp.params.charges); ex.remaining = Math.max(ex.remaining, sp.duration); ex.amount = Math.max(ex.amount ?? 0, heal); }
      else a.statuses.push({ type: 'mend', key: 'tientri', remaining: sp.duration, value: sp.params.charges, sourceId: 0, amount: heal });
    }
  },
  // Lưu Tinh: a heavy star bolt flies from the king shrine and explodes on the chosen spot.
  meteor(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage, towerDamage } = spellDamageAt(def, level);
    const k = kingOf(w, side, x, y);
    w.addProjectile({
      side, x: k.x, y: k.y, ox: k.x, oy: k.y, speed: sp.projectileSpeed, target: null, tx: x, ty: y, color: def.color, style: 'star',
      onArrive: () => {
        w.emit({ type: 'fx', fx: 'meteorblast', x, y, r: sp.radius, side });
        for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => !e.burrowed)) w.damage(null, e, e.kind === 'tower' ? towerDamage : damage, { spell: true });
      },
    });
  },
  // Tịnh Hóa: a purifying light removes every debuff and the passive lock from allies in a small area.
  purify(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'purify', x, y, r: sp.radius, side });
    for (const a of alliesInRadius(w, side, x, y, sp.radius)) {
      removeStatuses(a, isDebuff);
      a.silenced = 0;
      a.asleep = false;
      a.stunned = false;
      a.rooted = false;
      if (a.kind !== 'tower') { addStatus(a, 'hasteMove', sp.params.haste ?? 2.5, 0.2, 0, 'purify_haste'); w.emit({ type: 'fx', fx: 'cleanse', x: a.x, y: a.y, r: 0.7, side }); }
    }
  },
  // Quỷ Thần Sách: red curse on enemy totems and shrines: they take extra damage for a while.
  doom_book(w, side, def, x, y) {
    const sp = def.spell!;
    w.emit({ type: 'fx', fx: 'redsigil', x, y, r: sp.radius, side });
    for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => e.kind !== 'shikigami')) addStatus(e, 'vuln', sp.duration, sp.params.value, 0, 'quythan');
  },
  // Phá Trận Tấu Khúc: three sound waves travel from the king shrine; each pushes enemies in the area back, the third hardest.
  war_song(w, side, def, x, y) {
    const sp = def.spell!;
    const k = kingOf(w, side, x, y);
    const pushes = [sp.params.push1, sp.params.push1, sp.params.push3];
    pushes.forEach((push, i) => {
      after(w, side, 0.02 + i * sp.params.gap, () => {
        w.addProjectile({
          side, x: k.x, y: k.y, ox: k.x, oy: k.y, speed: sp.projectileSpeed, target: null, tx: x, ty: y, color: i === 2 ? 0xffb347 : 0xffe0a0, style: 'soundwave',
          onArrive: () => {
            w.emit({ type: 'fx', fx: 'sonicpush', x, y, r: sp.radius * (i === 2 ? 1.15 : 1), side, angle: datan2(y - k.y, x - k.x) });
            for (const e of enemiesInRadius(w, side, x, y, sp.radius, (e) => !e.isBuilding && !e.burrowed)) {
              const dx = x - k.x, dy = y - k.y;
              // push away from our king, plus a little outward from the centre
              pushUnit(e, dx / (hyp(dx, dy) || 1) + (e.x - x) * 0.25, dy / (hyp(dx, dy) || 1) + (e.y - y) * 0.25, push / Math.max(1, e.stats.mass / 6));
              if (i === 2) addStatus(e, 'stun', sp.params.stun, 1, 0, 'phatran');
            }
          },
        });
      });
    });
  },
  // Thần Điểu Kinh Huyền: three divine rays from the sky strike up to three enemies, crippling their attack.
  bird_rays(w, side, def, x, y, level) {
    const sp = def.spell!;
    const { damage } = spellDamageAt(def, level);
    const foes = enemiesInRadius(w, side, x, y, sp.radius, (e) => e.kind !== 'tower' && !e.burrowed)
      .sort((a, b) => b.stats.damage / b.stats.hitSpeed - a.stats.damage / a.stats.hitSpeed).slice(0, sp.params.rays);
    w.emit({ type: 'fx', fx: 'spellcast', x, y, r: sp.radius, side, color: 0xfff2b0 });
    foes.forEach((e, i) => {
      w.emit({ type: 'fx', fx: 'divinebeam', x: e.x, y: e.y, side, delay: 0.1 + i * 0.15 });
      after(w, side, 0.25 + i * 0.15, () => {
        if (!e.alive) return;
        w.damage(null, e, damage, { spell: true });
        if (!e.alive) return;
        addStatus(e, 'atkSlow', sp.duration, sp.params.atkSlow, 0, 'thandieu_a');
        addStatus(e, 'weaken', sp.duration, sp.params.weaken, 0, 'thandieu_w');
      });
    });
  },
};

export function castSpell(w: World, side: 0 | 1, def: CardDef, x: number, y: number, level: number) {
  const fn = SPELLS[def.spell?.effect ?? ''];
  if (!fn) throw new Error(`Unknown spell effect ${def.spell?.effect}`);
  const dm = spellDurMul(def, level);
  if (dm !== 1) {
    const sp = def.spell!;
    const params = { ...sp.params };
    if (params.stun !== undefined) params.stun = Math.round(params.stun * dm * 100) / 100;
    if (sp.effect === 'purify') params.haste = Math.round((sp.params.haste ?? 1.5) * dm * 10) / 10;
    def = { ...def, spell: { ...sp, duration: Math.round(sp.duration * dm * 10) / 10, params } };
  }
  fn(w, side, def, x, y, level);
}

export const SPELL_IDS = Object.keys(SPELLS);
