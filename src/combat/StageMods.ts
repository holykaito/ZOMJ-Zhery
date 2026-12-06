// Thám hiểm stage mechanics (per-stage rules and chapter bosses). Everything here is optional:
// a match without `rules.mods` runs exactly as before. World calls these hooks at a few fixed points.
import type { World } from './World';
import type { Unit } from '../entities/Unit';
import { ARENA } from '../data/config';
import { CARDS, CARD_MAP, getCard } from '../data/cards';
import { addStatus } from './StatusSystem';
import { pushUnit } from '../skills/SkillRegistry';
import { dist } from '../core/math';

export type BossKind = 'daxa' | 'xuyen' | 'tuu' | 'phong';

export interface StageModRules {
  /** short text shown when the match starts */
  note?: string;
  /** shrine hp multiplier per side [player, AI] */
  towerHp?: [number, number];
  /** 1-3: the match is won by keeping the player's main shrine standing until time runs out */
  defend?: boolean;
  /** 2-8, 4-9: multiplies all healing */
  healMul?: number;
  /** 3-1: melee shikigami (range <= 1.6) of both sides get +ATK */
  meleeAtk?: number;
  /** 3-3: shikigami under 50% HP attack this much faster */
  lowHpHaste?: number;
  /** 2-1: ground units on the bridge / river band move this much slower */
  bridgeSlow?: number;
  /** 2-3: slowing pools appear now and then */
  tide?: { every: number; life: number };
  /** 2-6: two holy pools that heal units standing in them (6% max HP per second) */
  holy?: boolean;
  /** 2-7: left lane = slowing mud pools, right lane = healing spring pools */
  lanes?: boolean;
  /** 2-4: AI Đại Linh last this many times longer */
  aiTotemLife?: number;
  /** 2-5: the player's deploy area is narrower */
  deployNarrow?: boolean;
  /** 2-9: in the last N seconds the AI gets quỷ hỏa and plays far faster */
  aiRush?: number;
  /** units the AI starts the match with (free) */
  startUnits?: { id: string; n: number; perm?: boolean; elite?: number; name?: string; x?: number; y?: number }[];
  /** 1-5: free waves of small units arrive for the AI */
  waves?: { first: number; every: number; ids: string[]; n: number };
  /** 3-4: the AI's guard shrines summon quỷ binh */
  summon?: { first: number; every: number; id: string; n: number };
  /** 3-6: shikigami next to a fallen ally take +25% damage for a while */
  bloodBattle?: boolean;
  /** 3-8: AI shikigami hit harder the longer they live (per second) */
  grow?: number;
  /** 4-2: the first shikigami of each side to fall comes back once */
  revive1?: boolean;
  /** 4-3: two power seals boost units inside (+30% ATK, -20% damage taken) */
  power?: boolean;
  /** 4-4: every N seconds two hand cards change cost by ±1 */
  costShuffle?: number;
  /** 4-8: one of the player's hand slots is sealed for `dur` seconds every `every` seconds */
  seal?: { every: number; dur: number };
  /** 4-6: a fallen shikigami may leave a weak spirit */
  reincarnate?: number;
  /** 4-7: the AI copies one of its fighting shikigami every N seconds */
  mirage?: number;
  /** chapter boss */
  boss?: { kind: BossKind; card: string; name: string; hp: number; dmg: number; at: number };
}

interface State {
  tick1: number;
  next: Record<string, number>;
  waveNo: number;
  boss: Unit | null;
  bossSpawned: boolean;
  /** how many times the boss has appeared (it comes back twice after it falls) */
  bossCount: number;
  bossDeadAt: number;
  rage: number;
  casts: number;
}
const states = new WeakMap<World, State>();
const st = (w: World) => states.get(w)!;
const ONE = { move: 1, atkSpd: 1, dmg: 1, taken: 1 };
const LANE_X = [ARENA.bridges[0], ARENA.bridges[1]];
const note = (w: World, text: string, big = false) => w.emit({ type: 'note', text, big });
const zoneDefaults = { side: 0 as const, sourceId: 0, params: {} };

function realCard(id: string) {
  return CARD_MAP[id] ? id : 'daithiencau';
}

/** Spawn a free unit for a side (no quỷ hỏa, no hand). */
function conjure(w: World, side: 0 | 1, id: string, x: number, y: number, o: { name?: string; elite?: number; life?: number; color?: number; perm?: boolean } = {}) {
  const def = getCard(realCard(id));
  const lv = w.levelOf(side, def.id);
  w.cardSpawn = true; // stage waves are not summons: Diêm Ma's seal never stops them
  const u = w.spawnUnit(def, side, Math.max(0.6, Math.min(ARENA.width - 0.6, x)), y, lv);
  w.cardSpawn = false;
  if (o.name) u.name = o.name;
  if (o.color !== undefined) u.color = o.color;
  if (o.elite) {
    u.stats = { ...u.stats, hp: Math.round(u.stats.hp * o.elite), damage: Math.round(u.stats.damage * o.elite) };
    u.maxHp = u.stats.hp;
    u.hp = u.maxHp;
  }
  if (o.life) {
    u.clone = true;
    u.noRevive = true;
    u.spiritUsed = true;
    u.lifetime = o.life;
  }
  if (o.perm) u.lifetime = 99999;
  u.deployTimer = Math.min(u.deployTimer, 0.6);
  return u;
}

function spawnPool(w: World, kind: 'tide' | 'holy' | 'power', x: number, y: number, r: number, life: number) {
  const color = kind === 'tide' ? 0x3a8fbf : kind === 'holy' ? 0x7fe0b0 : 0xffc24a;
  const z = w.addZone({
    ...zoneDefaults, kind, x, y, r, remaining: life, tickEvery: kind === 'holy' ? 1 : 0.25, color,
    onTick: () => {
      for (const u of w.units) {
        if (!u.alive || u.isBuilding || u.spirit > 0 || dist(u.x, u.y, x, y) - u.radius * 0.5 > r) continue;
        if (kind === 'tide') { if (u.stats.movement === 'ground' || u.stats.movement === 'burrow') addStatus(u, 'slow', 0.5, 0.4, 0, 'tide'); }
        else if (kind === 'holy') w.heal(u, u.maxHp * 0.06);
        else { addStatus(u, 'atkUp', 0.5, 0.3, 0, 'power'); addStatus(u, 'defUp', 0.5, 0.2, 0, 'power'); }
      }
    },
  });
  return z;
}

export function modsInit(w: World) {
  const m = w.rules.mods;
  if (!m) return;
  states.set(w, { tick1: 0, next: {}, waveNo: 0, boss: null, bossSpawned: false, bossCount: 0, bossDeadAt: -1, rage: 0, casts: 0 });
  const s = st(w);
  const N = (k: string, t: number) => { s.next[k] = t; };
  if (m.note) note(w, m.note, true);
  for (const e of m.startUnits ?? []) {
    for (let i = 0; i < e.n; i++) {
      const lane = i % 2;
      const x = e.x ?? (e.n === 1 ? ARENA.width / 2 : LANE_X[lane] + (lane ? -1 : 1));
      const y = e.y ?? (e.perm ? 4.5 : 10.5);
      conjure(w, 1, e.id, x, y, { name: e.name, elite: e.elite, perm: e.perm });
    }
  }
  if (m.holy) {
    spawnPool(w, 'holy', 4.5, 11.5, 2.2, 1e9);
    spawnPool(w, 'holy', 13.5, 20.5, 2.2, 1e9);
  }
  if (m.lanes) {
    for (const y of [9, 12.5, 19.5, 23]) {
      spawnPool(w, 'tide', LANE_X[0], y, 2.1, 1e9);
      spawnPool(w, 'holy', LANE_X[1], y, 2.1, 1e9);
    }
  }
  if (m.power) {
    spawnPool(w, 'power', LANE_X[0] + 0.5, 11, 2.3, 1e9);
    spawnPool(w, 'power', LANE_X[1] - 0.5, 21, 2.3, 1e9);
  }
  if (m.tide) N('tide', m.tide.every * 0.6);
  if (m.waves) N('wave', m.waves.first);
  if (m.summon) N('summon', m.summon.first);
  if (m.costShuffle) N('cost', m.costShuffle);
  if (m.seal) N('seal', m.seal.every * 0.6);
  if (m.mirage) N('mirage', m.mirage);
  if (m.boss) N('boss', m.boss.at);
}

export function modsModsActive(w: World) { return !!w.rules.mods; }

export function modsHealMul(w: World) {
  return w.rules.mods?.healMul ?? 1;
}

export function modsTerrainMul(w: World, u: Unit) {
  const m = w.rules.mods;
  if (!m || !m.bridgeSlow) return 1;
  if (u.kind === 'shikigami' && u.stats.movement === 'ground' && u.y > ARENA.riverTop - 0.3 && u.y < ARENA.riverBottom + 0.3) return 1 - m.bridgeSlow;
  return 1;
}

/** Extra multipliers for one unit, applied every frame in updateStatuses. */
export function modsUnitMul(w: World, u: Unit) {
  const m = w.rules.mods;
  if (!m || u.kind !== 'shikigami') return ONE;
  let move = 1, atkSpd = 1, dmg = 1, taken = 1;
  if (m.meleeAtk && u.stats.range <= 1.6) dmg *= 1 + m.meleeAtk;
  if (m.lowHpHaste && u.hp < u.maxHp * 0.5) atkSpd *= 1 + m.lowHpHaste;
  if (m.grow && u.side === 1 && !u.boss) {
    const age = Math.max(0, w.time - u.bornAt);
    dmg *= 1 + Math.min(0.6, age * m.grow);
    atkSpd *= 1 + Math.min(0.3, age * m.grow * 0.5);
  }
  if (u.boss) {
    const s = states.get(w);
    if (u.boss === 'tuu' && s) { dmg *= 1 + 0.25 * s.rage; atkSpd *= 1 + 0.2 * s.rage; move *= 1 + 0.1 * s.rage; }
    if (u.boss === 'phong') { move *= 1.5; atkSpd *= 1.15; }
  }
  return { move, atkSpd, dmg, taken };
}

export function modsOnSpawn(w: World, u: Unit) {
  const m = w.rules.mods;
  if (!m) return;
  if (m.aiTotemLife && u.side === 1 && u.kind === 'totem') u.lifetime *= m.aiTotemLife;
}

/** Called when a unit is about to die. Returns true when it was brought back instead. */
export function modsOnKill(w: World, t: Unit): boolean {
  const m = w.rules.mods;
  if (!m || t.kind !== 'shikigami' || t.clone) return false;
  if (m.revive1 && !w.sides[t.side].reviveUsed && !t.boss) {
    w.sides[t.side].reviveUsed = true;
    t.hp = t.maxHp * 0.5;
    t.statuses = [];
    t.target = null;
    w.emit({ type: 'fx', fx: 'revive', x: t.x, y: t.y, side: t.side, color: 0xb9a3ff });
    note(w, t.side === 0 ? 'Tiếng gọi linh hồn: thức thần của bạn hồi sinh!' : 'Tiếng gọi linh hồn: thức thần địch hồi sinh!');
    return true;
  }
  if (m.bloodBattle) {
    for (const a of w.units) {
      if (!a.alive || a === t || a.side !== t.side || a.kind !== 'shikigami' || dist(a.x, a.y, t.x, t.y) > 3) continue;
      addStatus(a, 'vuln', 5, 0.25, 0, 'blood');
    }
    w.emit({ type: 'fx', fx: 'curse', x: t.x, y: t.y, r: 3, side: t.side, color: 0xb3262e });
  }
  if (m.reincarnate && !t.boss && w.rng.chance(m.reincarnate)) {
    const c = conjure(w, t.side, 'xich', t.x, t.y, { name: 'Linh hồn', life: 9, color: 0xbfd2ff });
    c.deployTimer = 0;
    w.emit({ type: 'fx', fx: 'spirit', x: t.x, y: t.y, side: t.side });
  }
  return false;
}

function spawnBoss(w: World, b: NonNullable<StageModRules['boss']>) {
  const s = st(w);
  const def = getCard(realCard(b.card));
  const lv = w.levelOf(1, def.id) + 1;
  s.bossCount++;
  w.cardSpawn = true;
  const u = w.spawnUnit(def, 1, ARENA.width / 2, 9.5, lv);
  w.cardSpawn = false;
  // each return hits a bit harder
  const stronger = 1 + 0.15 * (s.bossCount - 1);
  u.stats = { ...u.stats, hp: Math.round(u.stats.hp * b.hp), damage: Math.round(u.stats.damage * b.dmg * stronger), radius: u.stats.radius * 1.35, mass: u.stats.mass * 3 };
  u.maxHp = u.stats.hp;
  u.hp = u.maxHp;
  u.name = b.name;
  u.boss = b.kind;
  u.noRevive = true;
  u.deployTimer = 1.2;
  s.boss = u;
  s.bossSpawned = true;
  s.rage = 0; s.casts = 0;
  for (const k of Object.keys(s.next)) if (k.startsWith('b_')) delete s.next[k];
  note(w, s.bossCount === 1 ? `${b.name} xuất hiện!` : `${b.name} trở lại! (lần ${s.bossCount}/3)`, true);
  w.emit({ type: 'fx', fx: 'explode', x: u.x, y: u.y, r: 3, side: 1, color: 0xff3b3b });
}

export function tideWave(w: World, lane: number) {
  const x0 = LANE_X[lane];
  const hit = new Set<number>();
  w.emit({ type: 'fx', fx: 'tide', x: x0, y: 6, r: 3, side: 1 });
  const z = w.addZone({
    ...zoneDefaults, side: 1, kind: 'wave', x: x0, y: 5, r: 2.3, remaining: 3.2, tickEvery: 0.1, color: 0x3a8fbf,
    onUpdate: (zz, dt) => { zz.y += 9 * dt; },
    onTick: (zz) => {
      for (const e of w.units) {
        if (!e.alive || e.side !== 0 || e.isBuilding || hit.has(e.id) || e.flying) continue;
        if (dist(e.x, e.y, zz.x, zz.y) > zz.r + e.radius * 0.5) continue;
        hit.add(e.id);
        pushUnit(e, 0, 1, 3.4 / Math.max(1, e.stats.mass / 6));
        addStatus(e, 'slow', 1.5, 0.35, 0, 'wave');
        w.emit({ type: 'fx', fx: 'splash', x: e.x, y: e.y, r: 1, side: 0 });
      }
    },
  });
  return z;
}

export function modsUpdate(w: World, dt: number) {
  const m = w.rules.mods;
  if (!m) return;
  const s = st(w);
  const t = w.time;
  const due = (k: string, every: number) => {
    if (s.next[k] === undefined || t < s.next[k]) return false;
    s.next[k] = t + every;
    return true;
  };

  if (m.tide && due('tide', m.tide.every)) {
    const x = 3 + w.rng.next() * 12, y = w.rng.next() < 0.5 ? 6 + w.rng.next() * 6 : 20 + w.rng.next() * 6;
    spawnPool(w, 'tide', x, y, 2.4, m.tide.life);
    w.emit({ type: 'fx', fx: 'tide', x, y, r: 2.4, side: 0 });
  }

  if (m.waves && due('wave', m.waves.every)) {
    s.waveNo++;
    note(w, `Đợt thức thần thứ ${s.waveNo} xuất hiện!`);
    for (let i = 0; i < m.waves.n; i++) {
      const id = m.waves.ids[(s.waveNo + i) % m.waves.ids.length];
      conjure(w, 1, id, LANE_X[i % 2] + (w.rng.next() - 0.5) * 2, 9 + w.rng.next() * 1.5);
    }
  }

  if (m.summon && due('summon', m.summon.every)) {
    for (const tw of w.towers(1)) {
      for (let i = 0; i < m.summon.n; i++) conjure(w, 1, m.summon.id, tw.x + (i - 0.5) * 0.9, tw.y + 1.8, { name: 'Quỷ binh', life: 22 });
      w.emit({ type: 'fx', fx: 'reveal', x: tw.x, y: tw.y + 1.5, side: 1, color: 0xb3262e });
    }
  }

  if (m.costShuffle && due('cost', m.costShuffle)) {
    for (const side of [0, 1] as const) {
      const ss = w.sides[side];
      ss.costMod = {};
      const hand = ss.deck.hand.slice().sort(() => w.rng.next() - 0.5).slice(0, 2);
      for (const id of hand) {
        const base = getCard(id).cost;
        let d = w.rng.next() < 0.5 ? -1 : 1;
        if (base + d < 1 || base + d > 10) d = -d;
        ss.costMod[id] = d;
      }
    }
    note(w, 'Giấc mộng đảo chiều: chi phí thẻ trên tay thay đổi!');
  }

  if (m.seal && due('seal', m.seal.every)) {
    const ss = w.sides[0];
    ss.sealedSlot = Math.floor(w.rng.next() * 4);
    ss.sealedUntil = t + m.seal.dur;
    note(w, 'Phong ấn linh giới: một thẻ bị khóa!');
  }

  if (m.mirage && due('mirage', m.mirage)) {
    const pool = w.units.filter((u) => u.alive && u.side === 1 && u.kind === 'shikigami' && !u.clone && !u.boss && !u.deploying && u.dormant <= 0 && u.spirit <= 0 && !!u.def && u.state === 'ATTACK');
    if (pool.length) {
      const o = pool[Math.floor(w.rng.next() * pool.length)];
      const c = w.spawnUnit(o.def!, 1, o.x + 0.7, o.y + 0.3, o.level);
      c.stats = { ...o.stats };
      c.maxHp = Math.max(1, Math.round(o.maxHp * 0.5));
      c.hp = c.maxHp;
      c.deployTimer = 0;
      c.clone = true;
      c.noRevive = true;
      c.spiritUsed = true;
      c.lifetime = 12;
      w.emit({ type: 'fx', fx: 'shadowclone', x: c.x, y: c.y, r: c.radius * 3, side: 1 });
      note(w, 'Mộng ảnh: địch có thêm một bản sao!');
    }
  }

  // periodic heal (holy pools heal through their own tick)
  s.tick1 += dt;
  if (s.tick1 >= 1) s.tick1 -= 1;

  // ---- boss
  if (m.boss) {
    if (!s.bossSpawned && due('boss', 1e9)) spawnBoss(w, m.boss);
    else if (s.bossSpawned && s.boss && !s.boss.alive && s.bossCount < 3) {
      // the boss returns 8 s after it falls: three appearances per boss stage
      if (s.bossDeadAt < 0) s.bossDeadAt = t;
      else if (t - s.bossDeadAt >= 8) { s.bossDeadAt = -1; spawnBoss(w, m.boss); }
    }
    const b = s.boss;
    if (b && b.alive) {
      const bt = (k: string, every: number, first = every) => {
        if (s.next[k] === undefined) s.next[k] = t + first;
        return due(k, every);
      };
      switch (m.boss.kind) {
        case 'daxa':
          if (bt('b_sum', 13, 5)) {
            s.casts++;
            note(w, 'Bát Kỳ Đại Xà triệu hồi xà ma!');
            for (const lane of [0, 1]) {
              for (let i = 0; i < 2; i++) conjure(w, 1, 'xama', LANE_X[lane] + (i - 0.5), Math.max(6, Math.min(12, b.y)), { life: 24 });
              w.emit({ type: 'fx', fx: 'reveal', x: LANE_X[lane], y: Math.max(6, Math.min(12, b.y)), side: 1, color: 0xb04aff });
            }
            if (s.casts % 3 === 0) { b.shield += b.maxHp * 0.1; b.shieldTime = 8; }
          }
          break;
        case 'xuyen':
          if (bt('b_wave', 11, 6)) {
            const lane = w.rng.next() < 0.5 ? 0 : 1;
            note(w, lane === 0 ? 'Sóng nước dâng ở đường trái!' : 'Sóng nước dâng ở đường phải!');
            tideWave(w, lane);
          }
          break;
        case 'tuu': {
          const f = b.hp / b.maxHp;
          const want = f < 0.25 ? 3 : f < 0.5 ? 2 : f < 0.75 ? 1 : 0;
          if (want > s.rage) {
            s.rage = want;
            note(w, `${m.boss.name} cuồng nộ! (${want}/3)`, true);
            w.emit({ type: 'fx', fx: 'explode', x: b.x, y: b.y, r: 3.5, side: 1, color: 0xff3b3b });
            for (const e of w.units) {
              if (!e.alive || e.side !== 0 || e.isBuilding || dist(e.x, e.y, b.x, b.y) - e.radius > 3.5) continue;
              addStatus(e, 'stun', 1.2, 1, b.id, 'rage');
              pushUnit(e, e.x - b.x, e.y - b.y, 1.5 / Math.max(1, e.stats.mass / 6));
            }
          }
          break;
        }
        case 'phong':
          if (bt('b_blink', 9, 8)) {
            w.emit({ type: 'fx', fx: 'dash', x: b.x, y: b.y, side: 1, color: 0x9fe8ff });
            b.x = Math.max(1, Math.min(ARENA.width - 1, ARENA.width - b.x));
            b.target = null;
            b.forcedTarget = null;
            b.retargetTimer = 0;
            addStatus(b, 'hasteAtk', 2.5, 0.35, b.id, 'blink');
            note(w, 'Sơn Phong chuyển sang đường còn lại!');
            w.emit({ type: 'fx', fx: 'dash', x: b.x, y: b.y, side: 1, color: 0x9fe8ff });
          }
          break;
      }
    }
  }
}
