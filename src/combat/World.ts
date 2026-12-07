import { onBridge, ignoresRiver, bandOf } from '../movement/Pathing';
import { ARENA, MATCH, TOWERS, TOWER_LAYOUT, type TowerStats } from '../data/config';
import type { CardDef, UnitStats } from '../data/types';
import { getCard } from '../data/cards';
import { Unit } from '../entities/Unit';
import type { Projectile } from '../entities/Projectile';
import type { Zone } from '../entities/Zone';
import type { BattleEvent } from '../core/events';
import { Rng } from '../core/rng';
import { dist, directionRow } from '../core/math';
import { DeckCycle } from '../cards/Deck';
import { unitStatsAt, spawnList, levelMul } from '../cards/CardStats';
import { canDeploy } from '../cards/Deploy';
import { updateStatuses, addStatus } from './StatusSystem';
import { canTarget, findTarget, inRange } from './Targeting';
import { performAttack } from './Attack';
import { moveToward, resolveCollisions } from '../movement/Movement';
import { SKILLS, pushUnit } from '../skills/SkillRegistry';
import { castSpell } from '../skills/Spells';
import { updateForest } from './Forest';
import { type StageModRules, modsInit, modsUpdate, modsOnKill, modsOnSpawn, modsTerrainMul, modsHealMul } from './StageMods';
import { dcos, dsin, hyp } from '../core/dmath';
import type { WorldExt } from './ext';

export interface SideState {
  elixir: number;
  crowns: number;
  deck: DeckCycle;
  levels: Record<string, number>;
  cardsPlayed: number;
  elixirSpent: number;
  /** times each card was played this match */
  cardUses: Record<string, number>;
  /** Thám hiểm: per-card quỷ hỏa cost change (4-4) and a sealed hand slot (4-8) */
  costMod: Record<string, number>;
  sealedSlot: number;
  sealedUntil: number;
  reviveUsed: boolean;
}

export type Phase = 'regular' | 'overtime' | 'ended';
export interface MatchResult {
  winner: 0 | 1 | -1;
  crowns: [number, number];
  reason: 'king' | 'crowns' | 'overtime' | 'hp' | 'draw' | 'surrender' | 'defend';
}

export interface DamageOpts {
  spell?: boolean;
  dot?: boolean;
  reflect?: boolean;
  noLink?: boolean;
  /** already split by Thế Hồn */
  shared?: boolean;
  /** carried by a projectile */
  projectile?: boolean;
  /** Sát thương thực: ignores shields and hits HP directly */
  trueDmg?: boolean;
}

/**
 * The whole battle simulation. Engine independent: Phaser only reads it to draw,
 * which also lets tests run full AI-vs-AI matches headlessly.
 */
/** Per-match rule changes (Thám hiểm stages). Missing fields keep the normal MATCH / TOWERS values. */
export interface MatchRules {
  /** multiplies the time per quỷ hỏa (0.8 = 25% faster) */
  elixirIntervalMul?: number;
  startElixir?: number;
  /** multiplies every shrine's hp */
  towerHpMul?: number;
  /** regular time in seconds */
  duration?: number;
  /** double quỷ hỏa when this many seconds remain (>= duration = whole match) */
  doubleElixirAt?: number;
  /** Vô Tận: the AI side has no shrines of its own (the mode adds portals) */
  noAiTowers?: boolean;
  /** everything below is handled by combat/StageMods.ts */
  mods?: StageModRules;
}

export class World {
  time = 0;
  timeLeft = MATCH.duration;
  phase: Phase = 'regular';
  result: MatchResult | null = null;
  units: Unit[] = [];
  projectiles: Projectile[] = [];
  zones: Zone[] = [];
  /** Bamboo left by dying Vạn Niên Trúc: that side may deploy another one on the spot (max 4 per side). */
  bamboo: { x: number; y: number; side: 0 | 1; born: number }[] = [];
  events: BattleEvent[] = [];
  /** Deterministic delayed callbacks (run in update order). */
  private timers: { at: number; fn: () => void }[] = [];
  later(delay: number, fn: () => void) { this.timers.push({ at: this.time + delay, fn }); }
  sides: [SideState, SideState];
  /** 2v2: the second player of each team (own deck, hand, quỷ hỏa); null in 1v1 */
  partner: [SideState, SideState] | null = null;
  rng: Rng;
  private nextId = 1;
  private byId = new Map<number, Unit>();
  private elixirTimer: [number, number] = [0, 0];
  private partnerTimer: [number, number] = [0, 0];

  readonly rules: MatchRules;
  /** game-mode hooks (Vô Tận); null for every normal match */
  ext: WorldExt | null = null;

  constructor(opts: { decks: [string[], string[]]; levels: [Record<string, number>, Record<string, number>]; seed?: number; rules?: MatchRules; towerLevels?: [number | undefined, number | undefined];
    /** 2v2: each team's second player. Shrine HP = sum of both players' level-based HP. */
    partner?: { decks: [string[], string[]]; levels: [Record<string, number>, Record<string, number>]; towerLevels: [number | undefined, number | undefined] } }) {
    this.rng = new Rng(opts.seed ?? Date.now());
    this.rules = opts.rules ?? {};
    this.timeLeft = this.rules.duration ?? MATCH.duration;
    this.sides = [0, 1].map((s) => ({
      elixir: this.rules?.startElixir ?? MATCH.startElixir,
      crowns: 0,
      deck: new DeckCycle(opts.decks[s], this.rng),
      levels: opts.levels[s],
      cardsPlayed: 0,
      elixirSpent: 0,
      cardUses: {},
      costMod: {},
      sealedSlot: -1,
      sealedUntil: 0,
      reviveUsed: false,
    })) as [SideState, SideState];
    const mkSide = (deck: string[], levels: Record<string, number>): SideState => ({
      elixir: this.rules?.startElixir ?? MATCH.startElixir, crowns: 0, deck: new DeckCycle(deck, this.rng), levels,
      cardsPlayed: 0, elixirSpent: 0, cardUses: {}, costMod: {}, sealedSlot: -1, sealedUntil: 0, reviveUsed: false,
    });
    if (opts.partner) this.partner = [mkSide(opts.partner.decks[0], opts.partner.levels[0]), mkSide(opts.partner.decks[1], opts.partner.levels[1])];
    for (const side of [0, 1] as const) {
      // Shrines level with their side's deck (average card level), so tower fights keep the same pace at any level.
      const deck = opts.decks[side];
      const lv = opts.towerLevels?.[side] ?? (deck.length ? Math.round(deck.reduce((s, id) => s + (opts.levels[side][id] ?? 1), 0) / deck.length) : 1);
      if (side === 1 && this.rules.noAiTowers) continue;
      let tl = lv, hpMul = 1;
      if (opts.partner) {
        // shared shrines: HP is the sum of what each player's level would give; damage uses the average level
        const l2 = opts.partner.towerLevels[side] ?? lv;
        tl = Math.max(1, Math.round((lv + l2) / 2));
        hpMul = (levelMul(lv) + levelMul(l2)) / levelMul(tl);
      }
      for (const g of TOWER_LAYOUT.guards) this.addTower(side, g.x, side === 0 ? g.y : ARENA.height - g.y, false, tl, { hpMul });
      const k = TOWER_LAYOUT.king;
      this.addTower(side, k.x, side === 0 ? k.y : ARENA.height - k.y, true, tl, { hpMul });
    }
    modsInit(this);
  }

  // ------------------------------------------------------------------ helpers
  emit(e: BattleEvent) {
    this.events.push(e);
  }
  getUnit(id: number) {
    return this.byId.get(id) ?? null;
  }
  newId() {
    return this.nextId++;
  }
  get doubleElixir() {
    return this.phase === 'overtime' || (this.phase === 'regular' && this.timeLeft <= (this.rules.doubleElixirAt ?? MATCH.doubleElixirAt));
  }
  towers(side: number) {
    return this.units.filter((u) => u.kind === 'tower' && u.side === side);
  }
  /** Current quỷ hỏa cost of a card for a side (Thám hiểm can shift it by ±1). */
  /** 2v2: run fn with team `side`'s second player's hand/quỷ hỏa swapped into sides[side] (pl 0 runs fn as is). */
  asPlayer<T>(side: 0 | 1, pl: number, fn: () => T): T {
    if (!pl || !this.partner) return fn();
    this.swapPartner(side);
    try { return fn(); } finally { this.swapPartner(side); }
  }
  private swapPartner(side: 0 | 1) {
    const a = this.sides[side], b = this.partner![side];
    for (const k of ['elixir', 'deck', 'levels', 'cardsPlayed', 'elixirSpent', 'cardUses', 'costMod', 'sealedSlot', 'sealedUntil', 'reviveUsed'] as const) {
      const t = a[k]; (a as any)[k] = b[k]; (b as any)[k] = t;
    }
    const tt = this.elixirTimer[side]; this.elixirTimer[side] = this.partnerTimer[side]; this.partnerTimer[side] = tt;
  }
  /** the state of one player (pl 1 = the 2v2 partner) */
  ps(side: 0 | 1, pl: number): SideState { return pl && this.partner ? this.partner[side] : this.sides[side]; }
  costOf(side: number, cardId: string) {
    const base = getCard(cardId).cost;
    const c = Math.max(1, Math.min(10, base + (this.sides[side].costMod[cardId] ?? 0) + (this.taxPending[side] && this.elixirTax(1 - side) ? this.elixirTax(1 - side)!.add : 0)));
    return this.ext?.costAdjust ? Math.max(1, Math.min(10, this.ext.costAdjust(this, side as 0 | 1, cardId, c))) : c;
  }
  /** Ngôn Linh on the field: the enemy's quỷ hỏa regenerates slower and every few cards the next one costs more. */
  taxPending = [false, false];
  taxCount = [0, 0];
  elixirTax(side: number): { regen: number; every: number; add: number } | null {
    let best: { regen: number; every: number; add: number } | null = null;
    for (const u of this.units) {
      if (!u.alive || u.side !== side || u.deploying || u.dormant > 0) continue;
      const s = u.active.find((s) => s.id === 'elixir_tax');
      if (s && (!best || s.params.regen > best.regen)) best = { regen: s.params.regen, every: s.params.every, add: s.params.add };
    }
    return best;
  }
  /** Is (x, y) inside a seal of the other side (Diêm Ma): no revives and no summons there. */
  summonBlocked(side: number, x: number, y: number) {
    for (const u of this.units) {
      if (!u.alive || u.side === side || u.deploying || u.dormant > 0) continue;
      for (const s of u.active) if (s.id === 'summon_seal' && dist(u.x, u.y, x, y) <= s.params.radius) return true;
    }
    return false;
  }
  /** true while cards are being played (cards always deploy; only skill summons can be sealed) */
  cardSpawn = false;
  levelOf(side: number, cardId: string) {
    return this.sides[side].levels[cardId] ?? 1;
  }

  /** Vô Tận: `portal` makes a Cổng Quỷ Môn (a shrine that never attacks); `hp` overrides its health. */
  addTower(side: 0 | 1, x: number, y: number, king: boolean, level = 1, o: { portal?: boolean; hp?: number; hpMul?: number } = {}): Unit {
    const t: TowerStats = king ? TOWERS.king : TOWERS.guard;
    const m = levelMul(level);
    const stats: UnitStats = {
      hp: o.hp ?? Math.round(t.hp * m * (o.hpMul ?? 1) * (this.rules.towerHpMul ?? 1) * (this.rules.mods?.towerHp?.[side] ?? 1)), damage: o.portal ? 0 : Math.round(t.damage * m), hitSpeed: t.hitSpeed, firstHitDelay: t.firstHitDelay, range: t.range,
      aoeRadius: 0, attackShape: 'single', speed: 0, sight: t.range, projectileSpeed: t.projectileSpeed,
      targets: o.portal ? [] : ['shikigami'], targetLayers: ['ground', 'air', 'water'], movement: 'none', count: 1,
      deployTime: 0, radius: t.radius, mass: 1000,
    };
    const u = new Unit({
      id: this.newId(), side, kind: 'tower', cardId: o.portal ? 'portal' : king ? 'king' : 'guard', name: o.portal ? 'Cổng Quỷ Môn' : king ? 'Đền chính' : 'Đền phòng thủ',
      color: o.portal ? 0x9b6bff : side === 0 ? 0x3a7bd5 : 0xd5403a, glyph: o.portal ? '門' : king ? '王' : '社', level: Math.round(level), stats, x, y,
    });
    u.isKing = king;
    u.activated = !king;
    this.register(u);
    return u;
  }

  register(u: Unit) {
    this.units.push(u);
    this.byId.set(u.id, u);
    this.emit({ type: 'spawn', id: u.id });
  }

  /** Create a shikigami or totem from a card definition. */
  groupRefunds = new Map<number, number>();
  private nextGroup = 1;

  spawnUnit(def: CardDef, side: 0 | 1, x: number, y: number, level: number, scale = 1): Unit {
    const stats = unitStatsAt(def, level, scale);
    const u = new Unit({
      id: this.newId(), side, kind: def.type === 'totem' ? 'totem' : 'shikigami', cardId: def.id, name: def.name,
      color: def.color, glyph: def.glyph, level, stats, x, y, def,
    });
    u.skills = def.skills.map((s) => ({ id: s.id, params: { ...s.params }, mem: {} }));
    u.detect = def.skills.some((s) => s.id === 'detect');
    u.bornAt = this.time;
    if (!this.cardSpawn && this.summonBlocked(side, x, y)) { // sealed (Diêm Ma): the summon never appears
      u.alive = false; u.hp = 0;
      this.emit({ type: 'fx', fx: 'reveal', x, y, side, color: 0xb04aff });
      return u;
    }
    modsOnSpawn(this, u);
    this.ext?.onSpawn?.(this, u);
    this.register(u);
    return u;
  }

  addProjectile(p: Omit<Projectile, 'id' | 'done'>) {
    this.projectiles.push({ ...p, id: this.newId(), done: false });
  }

  addZone(z: Omit<Zone, 'id' | 'tickTimer' | 'duration'> & { tickTimer?: number }) {
    const zone: Zone = { tickTimer: 0, ...z, id: this.newId(), duration: z.remaining };
    this.zones.push(zone);
    return zone;
  }

  // ------------------------------------------------------------------ cards
  /** Huy Dạ Cơ on the field that can still lend HP in place of missing quỷ hỏa. */
  debtUnit(side: 0 | 1): Unit | null {
    for (const u of this.units) {
      if (u.alive && u.side === side && u.dormant <= 0 && !u.deploying && u.hp > 1) { const s = u.skill('elixir_debt'); if (s && !s.mem.used) return u; }
    }
    return null;
  }

  /** Try to play hand slot `slot` at (x, y). Same rules for the player and the AI. */
  playCard(side: 0 | 1, slot: number, x: number, y: number): { ok: boolean; reason?: string } {
    if (this.phase === 'ended') return { ok: false, reason: 'ended' };
    if (this.ext?.canPlay && !this.ext.canPlay(this, side)) return { ok: false, reason: 'rest' };
    const st = this.sides[side];
    const cardId = st.deck.hand[slot];
    if (!cardId) return { ok: false, reason: 'slot' };
    const def = getCard(cardId);
    if (st.sealedSlot === slot && st.sealedUntil > this.time) return { ok: false, reason: 'sealed' };
    const cost = this.costOf(side, cardId);
    const debtor = st.elixir < cost ? this.debtUnit(side) : null;
    if (st.elixir < cost && !debtor) return { ok: false, reason: 'elixir' };
    if (!canDeploy(this, side, def, x, y)) return { ok: false, reason: 'zone' };
    let onBamboo = false;
    if (def.id === 'vannien') {
      const i = this.bamboo.findIndex((b) => b.side === side && hyp(b.x - x, b.y - y) <= 1.1);
      if (i >= 0) { this.bamboo.splice(i, 1); onBamboo = true; }
    }
    const tx = this.elixirTax(1 - side);
    if (this.taxPending[side]) this.taxPending[side] = false;
    else if (tx && ++this.taxCount[side] >= tx.every) { this.taxCount[side] = 0; this.taxPending[side] = true; }
    if (debtor) {
      // Huy Dạ Cơ: pay the missing quỷ hỏa with her own HP (once per Huy Dạ Cơ, never lethal)
      const sk = debtor.skill('elixir_debt')!, short = cost - st.elixir;
      debtor.hp = Math.max(1, debtor.hp - Math.min(debtor.maxHp * sk.params.pct * short, debtor.hp - 1));
      sk.mem.used = true;
      st.elixir = 0;
      this.emit({ type: 'fx', fx: 'ring', x: debtor.x, y: debtor.y, r: 1.2, side, color: 0xff4a4a });
    } else st.elixir -= cost;
    st.elixirSpent += cost;
    st.cardsPlayed++;
    st.cardUses[cardId] = (st.cardUses[cardId] ?? 0) + 1;
    st.deck.play(slot);
    const level = this.levelOf(side, def.id);
    this.emit({ type: 'card', side, cardId, x, y });
    const spawned: Unit[] = [];
    if (def.type === 'spell') {
      castSpell(this, side, def, x, y, this.ext?.spellLevel ? this.ext.spellLevel(this, side, def, level) : level);
    } else {
      const list = spawnList(def);
      const n = list.length;
      const gid = this.nextGroup++;
      this.cardSpawn = true;
      list.forEach((entry, i) => {
        const a = (i / n) * Math.PI * 2 + (side ? Math.PI : 0);
        const r = n > 1 ? 0.55 + n * 0.08 : 0;
        const ux = Math.max(0.5, Math.min(ARENA.width - 0.5, x + dcos(a) * r));
        const uy = y + dsin(a) * r;
        const nu = this.spawnUnit(entry.def, side, ux, uy, level, entry.scale);
        nu.groupId = gid;
        nu.srcCard = def.id;
        spawned.push(nu);
        if (onBamboo) nu.deployTimer = 0; // appears out of the bamboo at once
      });
      this.cardSpawn = false;
    }
    this.ext?.onCard?.(this, side, def, x, y, spawned);
    return { ok: true };
  }

  // ------------------------------------------------------------------ damage / heal
  damage(source: Unit | null, target: Unit, amount: number, opts: DamageOpts): number {
    if (!target.alive || target.spirit > 0 || target.ghost || amount <= 0) return 0;
    if (target.burrowed && !(source && source.detect && source.silenced <= 0)) return 0;
    // Đại Linh (totems) never harm buildings: not enemy totems, not shrines (Toàn's rule), whatever the source of damage.
    if (source && source.kind === 'totem' && target.kind === 'tower') return 0;

    // Tiêu Đồ link: split raw damage evenly across the linked group.
    if (!opts.noLink && target.linkOwner) {
      const owner = this.getUnit(target.linkOwner);
      if (owner && owner.alive) {
        const group = this.units.filter((u) => u.alive && u.spirit <= 0 && (u === owner || u.linkOwner === owner.id));
        if (group.length > 1) {
          let total = 0;
          const share = amount / group.length;
          this.emit({ type: 'fx', fx: 'link', x: target.x, y: target.y, x2: owner.x, y2: owner.y, side: target.side });
          for (const g of group) total += this.damage(source, g, share, { ...opts, noLink: true });
          return total;
        }
      }
    }

    // Tản Yêu: projectile hits from units and totems deal only 20% (shrines and spells still hurt)
    if (opts.projectile && source && source.kind !== 'tower' && target.silenced <= 0 && target.hasSkill('projectile_immune')) {
      if (this.rng.chance(0.3)) this.emit({ type: 'fx', fx: 'reveal', x: target.x, y: target.y, side: target.side, color: 0xffffff });
      amount *= 0.2; // 80% less damage from projectiles of units and totems
    }
    if (this.ext?.damageIn) amount = this.ext.damageIn(this, source, target, amount, opts);
    if (amount <= 0) return 0;
    let dmg = amount * target.takenMul;
    if (target.rangedTakenMul < 1 && source && source.kind !== 'tower' && !opts.spell && !opts.dot && source.stats.range >= 2.5) dmg *= target.rangedTakenMul;
    for (const s of target.active) {
      const f = SKILLS[s.id]?.modifyIncoming;
      if (f) dmg = f(this, target, s, dmg, source);
    }
    // Thế Hồn: a share of the damage an allied shikigami takes goes to the totem instead
    if (dmg > 0 && target.kind === 'shikigami' && !opts.shared) {
      const g = this.soulGuard(target);
      if (g) {
        const part = dmg * g.pct;
        dmg -= part;
        if (this.rng.chance(0.2)) this.emit({ type: 'fx', fx: 'link', x: target.x, y: target.y, x2: g.u.x, y2: g.u.y, side: target.side, color: 0x9fd0ff });
        this.damage(source, g.u, part, { ...opts, shared: true, noLink: true });
      }
    }
    if (target.shield > 0 && !opts.trueDmg) {
      const absorbed = Math.min(target.shield, dmg);
      target.shield -= absorbed;
      dmg -= absorbed;
      this.ext?.onShield?.(this, target, absorbed);
      if (target.shield <= 0 && target.shieldKnock > 0) this.windShieldBurst(target);
    }
    if (this.ext?.damageFinal) dmg = this.ext.damageFinal(this, source, target, dmg, opts);
    if (target.dormantKind === 'tube') target.dormant = target.dormantIdle; // hit again: stay in the tube
    // Ngủ: any damage wakes the target, except Thực Mộng Mô's own
    if (dmg > 0 && target.statuses.length && !(source && source.cardId === 'thucmong')) {
      const n = target.statuses.length;
      target.statuses = target.statuses.filter((s) => s.type !== 'sleep');
      if (target.statuses.length !== n) target.asleep = false;
    }
    if (dmg > 0) {
      target.hp -= dmg;
      target.damageTaken += dmg;
      this.emit({ type: 'damage', id: target.id, amount: dmg, x: target.x, y: target.y });
      // Tiên Tri: a blessing charge heals the unit each time it is hit
      if (target.hp > 0 && !opts.dot) {
        const m = target.statuses.find((s) => s.type === 'mend');
        if (m) {
          m.value -= 1;
          if (m.value <= 0) m.remaining = 0;
          this.heal(target, m.amount ?? 0);
        }
      }
    }
    if (source && source.alive && source !== target) target.lastDamagedBy = source;
    if (target.isKing && !target.activated) target.activated = true;

    if (source && source.alive && !opts.spell && !opts.dot && !opts.reflect) {
      for (const s of target.active) SKILLS[s.id]?.onDamaged?.(this, target, s, dmg, source);
      for (const g of this.units) {
        if (!g.alive || g.side !== target.side || g === target) continue;
        for (const s of g.active) SKILLS[s.id]?.onAllyDamaged?.(this, g, s, target, dmg, source);
      }
    }
    if (target.alive && target.dormant <= 0) for (const s of target.active) SKILLS[s.id]?.afterDamaged?.(this, target, s);
    if (target.hp <= 0) this.kill(target);
    return dmg;
  }

  /** Thế Hồn guarding this unit, if any. */
  private soulGuard(t: Unit): { u: Unit; pct: number } | null {
    for (const g of this.units) {
      if (!g.alive || g.side !== t.side || g.kind !== 'totem' || g.deploying) continue;
      const s = g.active.find((s) => s.id === 'soul_share');
      if (s && dist(g.x, g.y, t.x, t.y) - t.radius <= s.params.radius) return { u: g, pct: s.params.pct };
    }
    return null;
  }

  /** Quỷ Nữ Hồng Diệp: a unit dying with a maple leaf on it bursts, hurting its own allies around it. */
  private mapleBurst(t: Unit) {
    const src = this.getUnit(t.mapleSrc);
    const dmg = t.mapleDmg, r = t.mapleR;
    t.mapleUntil = 0;
    this.emit({ type: 'fx', fx: 'explode', x: t.x, y: t.y, r, side: 1 - t.side, color: 0xe0402a });
    for (const e of this.units) {
      if (!e.alive || e.side !== t.side || e === t || e.spirit > 0 || dist(t.x, t.y, e.x, e.y) - e.radius > r) continue;
      this.damage(src && src.alive ? src : null, e, dmg * (e.isBuilding ? 0.5 : 1), { spell: true });
    }
  }

  /** Nhất Mục Liên: a wind shield breaking blows nearby enemies back a little. */
  private windShieldBurst(u: Unit) {
    const r = u.shieldKnock, k = u.shieldKnockDist;
    u.shieldKnock = 0;
    this.emit({ type: 'fx', fx: 'breeze', x: u.x, y: u.y, r, side: u.side });
    for (const e of this.units) {
      if (!e.alive || e.side === u.side || e.isBuilding || e.burrowed || dist(u.x, u.y, e.x, e.y) - e.radius > r) continue;
      pushUnit(e, e.x - u.x, e.y - u.y, k / Math.max(1, e.stats.mass / 6));
    }
  }

  heal(target: Unit, amount: number) {
    if (!target.alive || target.kind === 'tower' || target.spirit > 0) return 0;
    const h = Math.min(target.maxHp - target.hp, amount * target.healMul * modsHealMul(this) * (this.ext?.healMul?.(this, target) ?? 1));
    if (h <= 0) return 0;
    target.hp += h;
    this.ext?.onHeal?.(this, target, h);
    this.emit({ type: 'heal', id: target.id, amount: h, x: target.x, y: target.y });
    return h;
  }

  kill(target: Unit) {
    if (!target.alive) return;
    if (target.dormantKind === 'tube' && target.dormant > 0) {
      // Quản Hồ's bamboo tube broke: the fox pops back out with the HP it had
      this.wake(target);
      return;
    }
    if (target.dormant > 0) {
      // a coffin / egg that gets destroyed: the unit is gone for good
      target.dormant = 0;
      target.dormantKind = '';
    } else if (target.kind === 'shikigami' && this.trySaveFromDeath(target)) return;
    // Tục Mệnh: allied shikigami dying inside the zone become spirits instead.
    if (target.kind === 'shikigami' && !target.spiritUsed && !target.clone) {
      const z = this.zones.find((z) => z.kind === 'rebirth' && z.side === target.side && dist(z.x, z.y, target.x, target.y) <= z.r);
      if (z) {
        target.spiritUsed = true;
        target.spirit = z.params.spiritTime ?? 5;
        target.hp = target.maxHp * 0.5;
        target.statuses = [];
        target.invisible = false;
        this.emit({ type: 'fx', fx: 'spirit', x: target.x, y: target.y, side: target.side });
        return;
      }
    }
    if (modsOnKill(this, target)) return;
    if (this.ext?.onKill?.(this, target)) return;
    if (target.kind === 'shikigami' && !target.clone) {
      if (target.statuses.some((s) => s.key === 'soulfire')) this.addElixir(1 - target.side, 1); // Cổ Lung Hỏa's soul-fire mark
      for (const s of target.statuses) {
        if (s.type !== 'poison' || !s.spread || s.remaining <= 0) continue;
        for (const a of this.units) {
          if (!a.alive || a === target || a.side !== target.side || a.kind !== 'shikigami' || a.burrowed || dist(a.x, a.y, target.x, target.y) > s.spread) continue;
          addStatus(a, 'poison', s.remaining, s.value, s.sourceId, s.key);
          this.emit({ type: 'fx', fx: 'mothswarm', x: target.x, y: target.y, x2: a.x, y2: a.y, side: 1 - target.side });
        }
      }
    }
    target.alive = false;
    target.hp = 0;
    if (target.mapleUntil > this.time) this.mapleBurst(target);
    if (!target.clone) for (const s of target.active) SKILLS[s.id]?.onDeath?.(this, target, s);
    if (target.kind === 'shikigami' && !target.clone) {
      for (const g of this.units) {
        if (!g.alive || g.side === target.side || g === target) continue;
        for (const s of g.active) SKILLS[s.id]?.onEnemyDeath?.(this, g, s, target);
      }
    }
    this.emit({ type: 'death', id: target.id, x: target.x, y: target.y, kind: target.kind, side: target.side, color: target.color, flying: target.flying });
    if (target.kind === 'tower' && target.cardId !== 'portal') this.onTowerDestroyed(target);
    else if (target.kind === 'tower') this.emit({ type: 'tower', side: target.side, king: false });
    this.ext?.onDeath?.(this, target);
  }

  /** Death-save skills on the victim itself and on its allies (Huân, Hỏa Phụng Hoàng, Khiêu Ca). */
  private trySaveFromDeath(victim: Unit): boolean {
    if (victim.spirit > 0 || victim.noRevive) return false;
    if (victim.dormant <= 0 && this.summonBlocked(victim.side, victim.x, victim.y)) return false;
    const savers: { g: Unit; s: Unit['skills'][number]; p: number }[] = [];
    for (const g of this.units) {
      if (!g.alive || g.side !== victim.side || g.deploying || g.dormant > 0) continue;
      for (const s of g.active) {
        const impl = SKILLS[s.id];
        if (impl?.saveFromDeath) savers.push({ g, s, p: impl.deathPriority ?? 5 });
      }
    }
    if (victim.deploying || victim.dormant > 0) {
      for (const s of victim.active) if (SKILLS[s.id]?.saveFromDeath && !savers.some((x) => x.s === s)) savers.push({ g: victim, s, p: SKILLS[s.id].deathPriority ?? 5 });
    }
    savers.sort((a, b) => a.p - b.p);
    for (const { g, s } of savers) if (SKILLS[s.id].saveFromDeath!(this, g, s, victim)) return true;
    return false;
  }

  /** End a dormant state: the unit comes back with reviveFrac of its max HP. */
  private wake(u: Unit) {
    const kind = u.dormantKind;
    u.dormant = 0;
    u.dormantKind = '';
    u.ghost = false;
    u.hp = Math.max(1, u.maxHp * u.reviveFrac);
    u.attackCd = 0;
    this.emit({ type: 'fx', fx: kind === 'tube' ? 'reveal' : 'revive', x: u.x, y: u.y, side: u.side, color: 0x7fc85a });
    // the skill that started the dormancy may belong to someone else (Khiêu Ca): only the unit's own runs here
    const s = u.skills.find((s) => s.id === u.dormantSkill);
    if (s) SKILLS[s.id]?.onRevive?.(this, u, s);
  }

  /** Put a unit into a dormant state (coffin / egg) that revives it after `time` seconds unless destroyed. */
  makeDormant(u: Unit, kind: 'coffin' | 'egg' | 'tube', time: number, hp: number, reviveFrac: number, skillId: string) {
    u.dormant = time;
    u.dormantKind = kind;
    u.dormantMax = Math.max(1, hp);
    u.hp = u.dormantMax;
    u.reviveFrac = reviveFrac;
    u.dormantSkill = skillId;
    u.statuses = [];
    u.invisible = false;
    u.burrowed = false;
    u.target = null;
    u.forcedTarget = null;
    u.state = 'IDLE';
    u.vx = u.vy = 0;
    u.shield = 0;
    u.shieldTime = 0;
    u.dormantIdle = time;
    this.emit({ type: 'fx', fx: 'reveal', x: u.x, y: u.y, side: u.side, color: kind === 'egg' ? 0xff7a1a : kind === 'tube' ? 0x7fc85a : 0x6b4a2a });
  }

  private onTowerDestroyed(t: Unit) {
    const other = (1 - t.side) as 0 | 1;
    this.emit({ type: 'tower', side: t.side, king: t.isKing });
    if (this.ext?.towerDown?.(this, t)) return;
    if (t.isKing) {
      this.sides[other].crowns = 3;
      this.end(other, 'king');
      return;
    }
    this.sides[other].crowns = Math.min(3, this.sides[other].crowns + 1);
    for (const k of this.towers(t.side)) if (k.isKing) k.activated = true;
    if (this.phase === 'overtime') this.end(other, 'overtime');
  }

  surrender(side: 0 | 1) {
    this.end((1 - side) as 0 | 1, 'surrender');
  }

  private end(winner: 0 | 1 | -1, reason: MatchResult['reason']) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.result = { winner, crowns: [this.sides[0].crowns, this.sides[1].crowns], reason };
  }

  // ------------------------------------------------------------------ main loop
  update(dt: number) {
    if (this.phase === 'ended') return;
    this.time += dt;
    if (this.timers.length) {
      const due = this.timers.filter((t) => t.at <= this.time);
      if (due.length) { this.timers = this.timers.filter((t) => t.at > this.time); for (const t of due) { try { t.fn(); } catch { /* ignore */ } } }
    }
    this.updateClock(dt);
    if ((this.phase as Phase) === 'ended') return;
    this.updateElixir(dt);
    updateForest(this, dt);
    modsUpdate(this, dt);
    this.ext?.update?.(this, dt);
    if ((this.phase as Phase) === 'ended') return;

    for (const u of this.units) {
      if (!u.alive) continue;
      // A bug in one unit's skill must never freeze the whole match: drop that unit and carry on.
      try {
        this.updateUnit(u, dt);
        if (!Number.isFinite(u.hp)) throw new Error('non-finite hp');
      } catch (err) {
        this.reportFault(err, u.name);
        u.alive = false;
      }
    }
    resolveCollisions(this);
    this.sanitizeUnits();
    this.updateProjectiles(dt);
    this.updateZones(dt);

    if (this.units.some((u) => !u.alive)) {
      for (const u of this.units) if (!u.alive) this.byId.delete(u.id);
      this.units = this.units.filter((u) => u.alive);
    }
  }

  private faults = 0;
  /** Log a recovered simulation fault (once in a while) instead of letting it stop the game. */
  private reportFault(err: unknown, what: string) {
    if (this.faults++ < 5) console.error('[zomj] recovered from a fault in', what, err);
  }

  /** Guard: a NaN position breaks the renderer's depth sort and hides every unit, so snap back to the last good spot. */
  private sanitizeUnits() {
    for (const u of this.units) {
      if (Number.isFinite(u.x) && Number.isFinite(u.y)) {
        u.safeX = u.x;
        u.safeY = u.y;
      } else {
        if (!this.badPosLogged) console.warn('[zomj] non-finite position fixed:', u.name);
        this.badPosLogged = true;
        u.x = Number.isFinite(u.safeX) && (u.safeX || u.safeY) ? u.safeX : ARENA.width / 2;
        u.y = Number.isFinite(u.safeY) && (u.safeX || u.safeY) ? u.safeY : ARENA.height / 2;
      }
      if (!Number.isFinite(u.vx)) u.vx = 0;
      if (!Number.isFinite(u.vy)) u.vy = 0;
      if (!Number.isFinite(u.hp)) u.hp = 1;
    }
  }
  private badPosLogged = false;

  private updateClock(dt: number) {
    this.timeLeft -= dt;
    if (this.timeLeft > 0) return;
    const [a, b] = [this.sides[0].crowns, this.sides[1].crowns];
    if (this.rules.mods?.defend && this.phase === 'regular') return this.end(0, 'defend');
    if (this.phase === 'regular') {
      if (a !== b) return this.end(a > b ? 0 : 1, 'crowns');
      this.phase = 'overtime';
      this.timeLeft = MATCH.overtime;
      return;
    }
    // End of overtime: still tied -> compare remaining tower health.
    const hpRatio = (s: number) => this.towers(s).reduce((sum, t) => sum + t.hp / t.maxHp, 0);
    const ha = hpRatio(0), hb = hpRatio(1);
    if (Math.abs(ha - hb) < 0.001) this.end(-1, 'draw');
    else this.end(ha > hb ? 0 : 1, 'hp');
  }

  private updateElixir(dt: number) {
    this.regenElixir(dt);
    if (this.partner) for (const s of [0, 1] as const) this.asPlayer(s, 1, () => this.regenElixirOf(s, dt));
  }
  private regenElixir(dt: number) {
    for (const s of [0, 1] as const) this.regenElixirOf(s, dt);
  }
  private regenElixirOf(s: 0 | 1, dt: number) {
    const interval = (MATCH.elixirInterval * (this.rules.elixirIntervalMul ?? 1)) / (this.doubleElixir ? 2 : 1);
    {
      const st = this.sides[s];
      const maxE = this.maxElixirOf(s);
      if (st.elixir >= maxE) {
        st.elixir = Math.min(st.elixir, maxE);
        this.elixirTimer[s] = 0;
        return;
      }
      this.elixirTimer[s] += dt * (this.ext?.elixirMul?.(this, s) ?? 1) * Math.max(0.1, 1 + this.elixirBoost(s) - (this.elixirTax(1 - s)?.regen ?? 0) + (s === 1 && this.rules.mods?.aiRush && this.timeLeft <= this.rules.mods.aiRush ? 1.2 : 0));
      if (!Number.isFinite(this.elixirTimer[s])) this.elixirTimer[s] = 0;
      while (this.elixirTimer[s] >= interval && st.elixir < maxE) {
        this.elixirTimer[s] -= interval;
        st.elixir = Math.min(maxE, st.elixir + 1);
      }
    }
  }

  maxElixirOf(side: 0 | 1) { return this.ext?.maxElixir?.(side) ?? MATCH.maxElixir; }

  /** Truy Nguyệt Thần: faster quỷ hỏa regeneration while it is on the field. */
  elixirBoost(side: number) {
    let b = 0;
    for (const u of this.units) {
      if (!u.alive || u.side !== side || u.deploying || u.dormant > 0) continue;
      const s = u.active.find((s) => s.id === 'elixir_boost');
      if (s) b = Math.max(b, s.params.value);
    }
    return b;
  }

  /** Fraction (0..1) toward the next elixir point, for the HUD. */
  elixirProgress(side: 0 | 1, pl = 0): number {
    if (pl && this.partner) return this.asPlayer(side, 1, () => this.elixirProgress(side));
    const interval = (MATCH.elixirInterval * (this.rules.elixirIntervalMul ?? 1)) / (this.doubleElixir ? 2 : 1);
    return this.sides[side].elixir >= this.maxElixirOf(side) ? 0 : this.elixirTimer[side] / interval;
  }

  addElixir(side: number, n: number) {
    const st = this.sides[side];
    st.elixir = Math.max(0, Math.min(this.maxElixirOf(side as 0 | 1), st.elixir + n));
  }

  /** IDLE / MOVE / ATTACK state machine for every entity. */
  private updateUnit(u: Unit, dt: number) {
    if (u.deployTimer > 0) {
      u.deployTimer -= dt;
      if (u.deployTimer <= 0) for (const s of u.active) SKILLS[s.id]?.onSpawn?.(this, u, s);
      return;
    }
    if (u.dormant > 0) {
      u.dormant -= dt;
      u.moving = false;
      u.state = 'IDLE';
      u.vx = u.vy = 0;
      if (u.dormant <= 0) {
        if (u.dormantKind !== 'tube' && this.summonBlocked(u.side, u.x, u.y)) { u.dormantKind = ''; u.hp = 0; this.kill(u); } // sealed: cannot come back
        else this.wake(u);
      }
      return;
    }
    updateStatuses(this, u, dt);
    if (!u.alive) return;

    if (u.kind === 'totem' || u.clone) {
      u.lifetime -= dt;
      if (u.lifetime <= 0) return this.kill(u);
    }
    if (u.spirit > 0) {
      u.spirit -= dt;
      if (u.spirit <= 0) {
        u.spiritUsed = true;
        u.spirit = 0;
        return this.kill(u);
      }
    }
    if (u.shieldTime > 0) {
      u.shieldTime -= dt;
      if (u.shieldTime <= 0) {
        u.shield = 0;
        u.shieldKnock = 0;
      }
    }

    for (const s of u.active) SKILLS[s.id]?.onUpdate?.(this, u, s, dt);
    if (!u.alive) return;
    if (u.hopLeft > 0) { // mid-jump: carried along the arc, no walking or attacking
      const k = Math.min(dt, u.hopLeft);
      u.hopLeft -= k;
      u.x += u.hopVx * k; u.y += u.hopVy * k;
      u.vx = u.vy = 0; u.moving = false;
      return;
    }

    u.moving = false;
    if (u.kind === 'tower' && !u.activated) {
      u.state = 'IDLE';
      return;
    }
    if (u.stats.attackShape === 'none') {
      u.state = 'IDLE';
      return;
    }
    if (u.stunned) {
      u.state = 'IDLE';
      u.vx = u.vy = 0;
      return;
    }

    u.attackCd -= dt * u.atkSpdMul;

    // --- target selection
    if (u.target && !canTarget(u, u.target, true)) u.target = null;
    if (u.forcedTarget) {
      if (canTarget(u, u.forcedTarget)) u.target = u.forcedTarget;
      else u.forcedTarget = null;
    }
    u.retargetTimer -= dt;
    if (!u.target || (u.state !== 'ATTACK' && u.retargetTimer <= 0 && !u.forcedTarget)) {
      u.target = findTarget(this, u);
      u.retargetTimer = 0.25;
    }
    const t = u.target;
    // Escort (Huân): with nothing in range, stay with the bonded ally instead of marching off alone.
    const esc = u.escort ? this.getUnit(u.escort) : null;
    if (u.escort && (!esc || !esc.alive)) u.escort = 0;
    if (esc && esc.alive && u.kind === 'shikigami' && !(t && inRange(u, t, u.state === 'ATTACK' ? 0.35 : 0))) {
      const d = hyp(esc.x - u.x, esc.y - u.y);
      const nearWard = (e: Unit) => hyp(e.x - esc.x, e.y - esc.y) <= 3.5;
      if (d > 1.8 || !t || t.kind === 'tower' || !nearWard(t)) {
        if (d > 1.4) {
          u.state = 'MOVE';
          if (u.attackCd < 0) u.attackCd = 0;
          if (moveToward(this, u, esc.x, esc.y, dt, esc)) {
            u.moving = true;
            u.facing = directionRow(u.vx, u.vy);
          }
        } else {
          u.state = 'IDLE';
          u.vx = u.vy = 0;
        }
        return;
      }
    }
    if (!t) {
      u.state = 'IDLE';
      u.vx = u.vy = 0;
      return;
    }

    // --- attack or move
    // Ranged units on the bridge deck keep crossing while they shoot at the far bank, so a swarm does not
    // plug the bridge (and everyone behind it) standing still to fire from the middle of the deck.
    const crossFire = u.kind === 'shikigami' && !u.morphed && u.stats.range > 1.5 && !ignoresRiver(u) && onBridge(u.x)
      && u.y > ARENA.riverTop - 1.2 && u.y < ARENA.riverBottom + 1.2 && hyp(t.x - u.x, t.y - u.y) > u.stats.range * 0.6 && bandOf(t.y) !== 0 && (t.y - u.y) * (u.side === 0 ? -1 : 1) > 0;
    if (crossFire && inRange(u, t, 0)) {
      if (u.attackCd <= 0) { performAttack(this, u, t); u.attackCd += u.stats.hitSpeed; if (u.attackCd < 0) u.attackCd = u.stats.hitSpeed; }
      u.state = 'MOVE';
      if (moveToward(this, u, t.x, t.y, dt, t)) { u.moving = true; u.facing = directionRow(u.vx, u.vy); }
      return;
    }
    if (inRange(u, t, u.state === 'ATTACK' ? 0.35 : 0)) {
      if (u.state !== 'ATTACK') {
        u.state = 'ATTACK';
        if (u.attackCd <= 0) u.attackCd = u.stats.firstHitDelay;
      }
      u.vx = u.vy = 0;
      u.facing = directionRow(t.x - u.x, t.y - u.y);
      if (u.morphed) {
        if (u.attackCd < 0) u.attackCd = 0;
        return;
      }
      if (u.attackCd <= 0) {
        performAttack(this, u, t);
        u.attackCd += u.stats.hitSpeed;
        if (u.attackCd < 0) u.attackCd = u.stats.hitSpeed;
      }
      return;
    }
    if (u.kind !== 'shikigami') {
      u.state = 'IDLE';
      u.target = null;
      return;
    }
    u.state = 'MOVE';
    if (u.attackCd < 0) u.attackCd = 0;
    if (moveToward(this, u, t.x, t.y, dt, t)) {
      u.moving = true;
      u.facing = directionRow(u.vx, u.vy);
    }
  }

  private updateProjectiles(dt: number) {
    for (const p of this.projectiles) {
      if (p.done) continue;
      if (p.target && p.target.alive) {
        p.tx = p.target.x;
        p.ty = p.target.y;
      }
      const dx = p.tx - p.x, dy = p.ty - p.y;
      const d = hyp(dx, dy);
      const step = p.speed * dt;
      if (!Number.isFinite(d) || !Number.isFinite(step)) { p.done = true; continue; }
      if (d <= step + 0.05) {
        p.x = p.tx;
        p.y = p.ty;
        p.done = true;
        try { p.onArrive(p); } catch (err) { this.reportFault(err, 'projectile'); }
        continue;
      }
      p.x += (dx / d) * step;
      p.y += (dy / d) * step;
      try { if (p.onStep && p.onStep(p)) p.done = true; } catch (err) { p.done = true; this.reportFault(err, 'projectile step'); }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private updateZones(dt: number) {
    for (const z of this.zones) {
      z.remaining -= dt;
      try {
        z.onUpdate?.(z, dt);
        if (z.onTick && z.tickEvery > 0 && Number.isFinite(z.tickEvery)) {
          z.tickTimer -= dt;
          let guard = 0;
          while (z.tickTimer <= 0 && guard++ < 20) {
            z.tickTimer += z.tickEvery;
            z.onTick(z, dt);
          }
          if (z.tickTimer <= 0) z.tickTimer = z.tickEvery;
        }
      } catch (err) { z.remaining = 0; this.reportFault(err, 'zone ' + z.kind); }
    }
    this.zones = this.zones.filter((z) => z.remaining > 0);
  }
}
