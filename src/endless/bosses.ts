// Vô Tận Dạ Hành: elite traits, bosses and boss structures. Runs inside the controller's per-frame update.
import type { World } from '../combat/World';
import type { Unit } from '../entities/Unit';
import { ARENA } from '../data/config';
import { getCard, CARD_MAP } from '../data/cards';
import { isDebuff } from '../entities/Status';
import { pushUnit } from '../skills/SkillRegistry';
import { tideWave } from '../combat/StageMods';
import { dist } from '../core/math';
import { ENDLESS } from './config';
import { BOSSES, type BossDef, type EliteTrait } from './waves';

/** what the boss / elite code needs from the controller */
export interface Host {
  w: World;
  note(text: string, big?: boolean): void;
  /** free enemy unit (counts for clearing the wave, scaled like the wave's other units) */
  conjure(id: string, x: number, y: number, o?: { life?: number; name?: string }): Unit | null;
  stat(key: 'structKills'): void;
}

const LANE_X = [ARENA.bridges[0], ARENA.bridges[1]];

interface BossRun {
  def: BossDef;
  unit: Unit;
  next: Record<string, number>;
  rage: number;
  structs: number;
  enraged: boolean;
}
export interface EliteRun { unit: Unit; trait: EliteTrait; next: number; minions: number; shieldAt: number }
type Mul = { move: number; atkSpd: number; dmg: number; taken: number };

export class BossSystem {
  boss: BossRun | null = null;
  elites: EliteRun[] = [];
  /** structures alive (for the wave-clear check and Chấn Động / Phá Linh) */
  structs: Unit[] = [];
  private eggs = new Map<Unit, { next: number; n: number }>();

  constructor(private h: Host) {}

  reset() { this.boss = null; this.elites = []; this.structs = []; this.eggs.clear(); }

  addElite(u: Unit, trait: EliteTrait) {
    u.tier = 'elite';
    u.tag = trait;
    this.elites.push({ unit: u, trait, next: this.h.w.time + 6, minions: 0, shieldAt: this.h.w.time + 10 });
    this.h.note(`Tinh Anh xuất hiện: ${u.name}`, true);
  }

  addBoss(def: BossDef, u: Unit) {
    u.tier = 'boss';
    u.tag = def.id;
    u.noRevive = true;
    const t = this.h.w.time;
    this.boss = { def, unit: u, next: { sum: t + 5, wave: t + 6, struct: t + 7, whirl: t + 6 }, rage: 0, structs: 0, enraged: false };
    this.h.note(`${def.name} xuất hiện!`, true);
    this.h.w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: 3, side: 1, color: 0xa83cff });
  }

  /** extra multipliers for one enemy unit (called every frame from the controller's unitMul) */
  mul(u: Unit): Mul | null {
    if (u.tier === 'elite') {
      const e = this.elites.find((x) => x.unit === u);
      if (!e) return null;
      let dmg = 1, taken = 1;
      if (e.trait === 'cuongbao' && u.hp < u.maxHp * 0.4) dmg *= 1.3;
      if (e.trait === 'kiencoo') taken *= 0.8;
      return dmg === 1 && taken === 1 ? null : { move: 1, atkSpd: 1, dmg, taken };
    }
    const b = this.boss;
    if (b && u === b.unit) {
      let dmg = 1, atkSpd = 1, move = 1;
      if (b.def.id === 'tuuthon') dmg *= 1 + 0.25 * b.rage;
      if (b.def.id === 'batky' && b.enraged) { dmg *= 1.4; atkSpd *= 1.2; move *= 1.1; }
      if (this.structs.some((s) => s.alive && s.tag === 'tuudan')) dmg *= 1.2;
      return { move, atkSpd, dmg, taken: 1 };
    }
    return null;
  }

  update(dt: number) {
    const w = this.h.w;
    this.structs = this.structs.filter((s) => s.alive);
    // crowd-control resistance: statuses on elites / the boss wear off faster
    const shorten = (u: Unit, extra: number) => { for (const s of u.statuses) if (isDebuff(s) && s.type !== 'burn' && s.type !== 'poison') s.remaining -= dt * extra; };
    for (const e of this.elites) {
      const u = e.unit;
      if (!u.alive) continue;
      if (e.trait === 'kiendinh') shorten(u, 0.667);
      if (e.trait === 'taisinh') u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.02 * dt);
      if (e.trait === 'hothe' && w.time >= e.shieldAt) { e.shieldAt = w.time + 10; u.shield = Math.max(u.shield, u.maxHp * 0.1); u.shieldTime = 10; }
      if (e.trait === 'linhtrieu' && w.time >= e.next && !u.deploying) {
        e.next = w.time + 12;
        if (e.minions < 6) {
          for (let i = 0; i < 2; i++) { const m = this.h.conjure('xich', u.x + (i ? 0.8 : -0.8), u.y + 0.8, { life: 20, name: 'Tùy tùng' }); if (m) e.minions++; }
          w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: 1, color: 0xffc24a });
        }
      }
    }
    for (const s of this.structs) {
      if (s.tag !== 'trung' || s.deploying) continue;
      let egg = this.eggs.get(s);
      if (!egg) { egg = { next: w.time + 5, n: 0 }; this.eggs.set(s, egg); }
      if (w.time >= egg.next && egg.n < 4) {
        egg.next = w.time + 5; egg.n++;
        const m = this.h.conjure('xama', s.x, s.y + 1, { life: 24, name: 'Xà Ma' });
        if (m) m.tag = 'xama';
      }
    }
    const b = this.boss;
    if (!b || !b.unit.alive) return;
    const u = b.unit;
    if (u.deploying) return;
    shorten(u, ENDLESS.boss.cc);
    const due = (k: string, every: number) => { if (w.time < (b.next[k] ?? 1e9)) return false; b.next[k] = w.time + every; return true; };
    const structAlive = (tag: string) => this.structs.some((s) => s.alive && s.tag === tag);
    switch (b.def.id) {
      case 'tieuloc':
        if (due('sum', 14)) {
          const live = w.units.filter((x) => x.alive && x.side === 1 && x.tag === 'minion').length;
          if (live < 8) {
            this.h.note('Tiểu Lộc Nam triệu hồi thuộc hạ!');
            for (let i = 0; i < 4; i++) {
              const m = this.h.conjure(['xich', 'luc', 'kim', 'tanyeu'][i], u.x + (i % 2 ? 1 : -1), u.y + 1 + (i > 1 ? 0.8 : 0), { life: 25, name: 'Thuộc hạ' });
              if (m) m.tag = 'minion';
            }
            w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: 1, color: 0xff7a3a });
          }
        }
        break;
      case 'tuuthon': {
        const f = u.hp / u.maxHp;
        const want = f < 0.25 ? 3 : f < 0.5 ? 2 : f < 0.75 ? 1 : 0;
        if (want > b.rage) {
          b.rage = want;
          this.h.note(`${b.def.name} cuồng nộ! (${want}/3)`, true);
          w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: 3.5, side: 1, color: 0xff3b3b });
        }
        if (due('struct', 22) && !structAlive('tuudan') && b.structs < 6) this.makeStruct(b, 'tuudan', u.x + (u.x < ARENA.width / 2 ? 2.2 : -2.2), u.y + 0.5);
        break;
      }
      case 'hoangxuyen': {
        if (due('wave', 11)) {
          const lane = w.rng.next() < 0.5 ? 0 : 1;
          this.h.note(lane === 0 ? 'Sóng nước sắp dâng ở đường trái!' : 'Sóng nước sắp dâng ở đường phải!');
          w.emit({ type: 'fx', fx: 'ring', x: LANE_X[lane], y: 14, r: 2.5, side: 1, color: 0x3a8fbf });
          w.later(1.6, () => { if (u.alive) tideWave(w, lane); });
        }
        if (due('struct', 30) && !structAlive('thuytru') && b.structs < 6) this.makeStruct(b, 'thuytru', u.x + (w.rng.next() < 0.5 ? -2.4 : 2.4), u.y + 1);
        if (structAlive('thuytru') && due('shield', 5)) { u.shield = Math.max(u.shield, u.maxHp * 0.06); u.shieldTime = 6; w.emit({ type: 'fx', fx: 'shieldpulse', x: u.x, y: u.y, r: 1.5, side: 1 }); }
        break;
      }
      case 'daithiencau': {
        const every = structAlive('phongan') ? 6 : 12;
        if (due('whirl', every)) {
          const prey = w.units.filter((x) => x.alive && x.side === 0 && x.kind !== 'totem' && !x.deploying);
          const t = prey.length ? prey[Math.floor(w.rng.next() * prey.length)] : null;
          const tx = t ? t.x : ARENA.width / 2, ty = t ? t.y : ARENA.height - 8;
          this.h.note('Đại Thiên Cẩu sắp tạo xoáy gió!');
          w.emit({ type: 'fx', fx: 'ring', x: tx, y: ty, r: 2.8, side: 1, color: 0x9fe8ff });
          w.later(1.7, () => {
            if (!u.alive) return;
            w.emit({ type: 'fx', fx: 'gust', x: tx, y: ty, r: 2.8, side: 1, color: 0x9fe8ff });
            for (const e of w.units) {
              if (!e.alive || e.side !== 0 || dist(e.x, e.y, tx, ty) - e.radius > 2.8) continue;
              w.damage(u, e, u.stats.damage * u.dmgMul * (e.isBuilding ? 0.8 : 2.2), { spell: true });
              if (!e.isBuilding) pushUnit(e, e.x - tx, e.y - ty, 1.8 / Math.max(1, e.stats.mass / 6));
            }
          });
        }
        if (due('struct', 28) && !structAlive('phongan') && b.structs < 6) this.makeStruct(b, 'phongan', u.x + (u.x < ARENA.width / 2 ? 2.2 : -2.2), u.y + 0.8);
        break;
      }
      case 'batky': {
        if (!b.enraged && u.hp < u.maxHp * 0.3) { b.enraged = true; this.h.note('Bát Kỳ Đại Xà cuồng bạo!', true); w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: 4, side: 1, color: 0xff3b3b }); }
        if (due('sum', b.enraged ? 9 : 13)) {
          const live = w.units.filter((x) => x.alive && x.side === 1 && x.tag === 'xama').length;
          if (live < 8) {
            this.h.note('Bát Kỳ Đại Xà triệu hồi Xà Ma!');
            for (const lane of [0, 1]) for (let i = 0; i < 2; i++) { const m = this.h.conjure('xama', LANE_X[lane] + (i - 0.5), Math.max(6, Math.min(12, u.y)), { life: 24, name: 'Xà Ma' }); if (m) m.tag = 'xama'; }
          }
        }
        if (due('struct', 30) && !structAlive('trung') && b.structs < 6) this.makeStruct(b, 'trung', u.x + (w.rng.next() < 0.5 ? -2.4 : 2.4), u.y + 0.5);
        break;
      }
    }
  }

  private makeStruct(b: BossRun, tag: 'tuudan' | 'thuytru' | 'phongan' | 'trung', x: number, y: number) {
    const w = this.h.w;
    const sd = b.def.struct!;
    const donor = CARD_MAP[sd.donor] ? getCard(sd.donor) : getCard('hoalinh');
    w.cardSpawn = true;
    const u = w.spawnUnit(donor, 1, Math.max(1, Math.min(ARENA.width - 1, x)), Math.max(2, Math.min(12, y)), w.levelOf(1, donor.id));
    w.cardSpawn = false;
    if (!u.alive) return;
    const hp = Math.round(b.unit.maxHp * 0.12);
    u.stats = { ...u.stats, hp, damage: 0, targets: [], lifetime: ENDLESS.boss.structLife, radius: Math.max(u.stats.radius, 0.7) };
    u.maxHp = hp; u.hp = hp;
    u.skills = [];
    u.lifetime = ENDLESS.boss.structLife;
    u.name = sd.name;
    u.tier = 'struct';
    u.tag = tag;
    u.color = 0xb04aff;
    u.deployTimer = 0.8;
    b.structs++;
    this.structs.push(u);
    this.h.note(`${sd.name} xuất hiện! Phá nó để vô hiệu hóa hỗ trợ của Boss.`);
    w.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: 1, color: 0xb04aff });
  }

  /** a structure died (destroyed or timed out) */
  structDown(u: Unit, destroyed: boolean) {
    this.structs = this.structs.filter((s) => s !== u);
    this.eggs.delete(u);
    if (destroyed) this.h.stat('structKills');
    this.h.note(destroyed ? `${u.name} bị phá hủy!` : `${u.name} tan biến.`);
  }
}

export const bossDefOf = (id: string) => BOSSES.find((b) => b.id === id)!;
