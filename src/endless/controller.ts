// Vô Tận Dạ Hành: the run controller. It owns one World (the normal battle engine) and plugs into it through
// world.ext: waves, Cổng Quỷ Môn, elites, bosses, blessings, deck adjustment, events, stats and checkpoints.
// No Phaser and no DOM in here, so tests can run whole runs headlessly.
import { World } from '../combat/World';
import type { WorldExt } from '../combat/ext';
import { setExtraTarget } from '../combat/Targeting';
import { Unit } from '../entities/Unit';
import { AIController } from '../ai/AIController';
import { DeckCycle } from '../cards/Deck';
import { ARENA, MATCH, TOWERS, TOWER_LAYOUT } from '../data/config';
import { CARDS, CARD_MAP, getCard } from '../data/cards';
import type { CardDef } from '../data/types';
import { levelMul, spawnList } from '../cards/CardStats';
import { cardRoles } from '../cards/Roles';
import { Rng } from '../core/rng';
import { dist } from '../core/math';
import { BossSystem, type Host } from './bosses';
import { BLESSING_MAP, rollBlessings, rollLegend, type BlessCtx, type BlessingDef } from './blessings';
import { ENDLESS, atkMul, hpMul, isBossWave, portalHpMul } from './config';
import { EVENTS, EVENT_MAP } from './events';
import { generateWave, poolFor, themeNames, bossFor, type SpawnEntry, type WaveConfig } from './waves';

export type PhaseName =
  | 'INITIALIZING' | 'PREPARATION' | 'WAVE_ACTIVE' | 'WAVE_CLEARED' | 'BLESSING_SELECTION' | 'BOSS_REWARD_SELECTION'
  | 'DECK_ADJUSTMENT' | 'INTERMISSION' | 'PAUSED' | 'GAME_OVER';

export interface CardStat { dmg: number; bld: number; kills: number; plays: number }
export interface RunStats {
  waves: number; kills: number; elites: number; bosses: number; portalsDown: number; portalDownSecs: number; structKills: number; totemKills: number;
  elixirSpent: number; damage: number; bldDamage: number; healed: number; shieldAbsorbed: number; ccSecs: number; lost: number;
  byCard: Record<string, CardStat>;
}
export interface DeckHistoryEntry { wave: number; before: string[]; after: string[]; replaced: number }
export type Pending =
  | { kind: 'blessing'; options: string[] }
  | { kind: 'boss'; legend: string | null }
  | { kind: 'deck' };
type Step = 'blessing' | 'boss' | 'deck';

interface TowerSnap { x: number; y: number; king: boolean; hp: number; max: number; shield: number }
interface UnitSnap { id: string; src: string; x: number; y: number; hp: number; max: number; lv: number; life: number; shield: number }

/** Everything needed to carry on a run (taken at a checkpoint: wave cleared / after a choice). */
export interface RunState {
  v: 1;
  id: string;
  ver: string;
  seed: number;
  rng: number;
  /** wave about to be played (or being chosen for) */
  wave: number;
  phase: 'PREPARATION' | 'INTERMISSION' | 'BLESSING_SELECTION' | 'BOSS_REWARD_SELECTION' | 'DECK_ADJUSTMENT';
  timer: number;
  deckStart: string[];
  deck: string[];
  levels: Record<string, number>;
  hand: string[];
  queue: string[];
  elixir: number;
  towerLv: number;
  towers: TowerSnap[];
  units: UnitSnap[];
  stacks: Record<string, number>;
  counters: Record<string, number>;
  awake: Record<string, number>;
  changesLeft: number;
  history: DeckHistoryEntry[];
  event: { cur: string | null; next: string | null };
  pending: Pending | null;
  steps: Step[];
  stats: RunStats;
  battleTime: number;
  /** battle seconds at the end of the last cleared wave (what the ranking uses) */
  clearTime: number;
  clearKingHp: number;
  ranked: boolean;
  /** the next wave had been opened when this checkpoint was written (leaving mid-wave = unranked on resume) */
  waveOpened: boolean;
  startedAt: number;
  bossKills: number;
  eliteKills: number;
  blessingLog: string[];
}

export type EndlessEventName =
  | 'onEndlessRunStarted' | 'onWaveStarted' | 'onEnemySpawned' | 'onEnemyDefeated' | 'onPortalDestroyed' | 'onPortalReactivated'
  | 'onEnemyBuildingDestroyed' | 'onEliteDefeated' | 'onBossSpawned' | 'onBossDefeated' | 'onBossStructureDestroyed' | 'onCardPlayed'
  | 'onUnitSummoned' | 'onUnitDeath' | 'onStructureDestroyed' | 'onWaveCompleted' | 'onBlessingSelected' | 'onBossRewardSelected'
  | 'onDeckAdjustmentStarted' | 'onDeckAdjustmentConfirmed' | 'onEndlessRunEnded' | 'onModal' | 'onNote';
type Handler = (data?: any) => void;

interface PortalRt {
  lane: 0 | 1;
  unit: Unit | null;
  queue: SpawnEntry[];
  respawnAt: number;
  protectUntil: number;
  nextSpawnAt: number;
  downSince: number;
  chan: number;
}

const emptyStats = (): RunStats => ({ waves: 0, kills: 0, elites: 0, bosses: 0, portalsDown: 0, portalDownSecs: 0, structKills: 0, totemKills: 0, elixirSpent: 0, damage: 0, bldDamage: 0, healed: 0, shieldAbsorbed: 0, ccSecs: 0, lost: 0, byCard: {} });
const BLOCKING: PhaseName[] = ['INITIALIZING', 'BLESSING_SELECTION', 'BOSS_REWARD_SELECTION', 'DECK_ADJUSTMENT', 'PAUSED', 'GAME_OVER'];

export interface StartOpts {
  deck: string[];
  levels: Record<string, number>;
  towerLv: number;
  seed?: number;
  ranked?: boolean;
}

export class EndlessController {
  run!: RunState;
  world!: World;
  phase: PhaseName = 'INITIALIZING';
  /** version counter of the pending choice: the UI opens a modal when it changes */
  modal: Pending | null = null;
  best = 0;
  waveCfg: WaveConfig | null = null;
  waveTime = 0;
  private timer = 0;
  private prevPhase: PhaseName = 'PREPARATION';
  private rng!: Rng;
  private portals: PortalRt[] = [];
  private enemyAi: AIController | null = null;
  private kingDown = false;
  private inSummon = false;
  private planIdx = 0;
  private aiSpawned = 0;
  private flags = { firstDeath: false, linhquan: false, linhthanh: false, phagioi: false, chanOther: 0 };
  private bosses!: BossSystem;
  private freeNow = false;
  private spellCard = '';
  private handlers = new Map<EndlessEventName, Set<Handler>>();
  private sightOrig = new WeakMap<Unit, number>();
  private fireAt = 0;
  private lastPortalCount = 0;
  /** called whenever a checkpoint is written */
  onCheckpoint: ((s: RunState) => void) | null = null;
  ext: WorldExt;

  constructor() {
    this.ext = this.makeExt();
  }

  // ------------------------------------------------------------------ creation
  static create(o: StartOpts): EndlessController {
    const c = new EndlessController();
    const seed = (o.seed ?? (Date.now() & 0x7fffffff)) >>> 0;
    c.run = {
      v: 1, id: `${Date.now().toString(36)}-${seed.toString(36)}`, ver: ENDLESS.version, seed, rng: seed ^ 0x5bd1e995, wave: 1, phase: 'PREPARATION', timer: ENDLESS.prepSecs,
      deckStart: o.deck.slice(), deck: o.deck.slice(), levels: { ...o.levels }, hand: [], queue: [], elixir: MATCH.startElixir, towerLv: o.towerLv, towers: [], units: [],
      stacks: {}, counters: {}, awake: {}, changesLeft: ENDLESS.maxCardReplacements, history: [], event: { cur: null, next: null }, pending: null, steps: [],
      stats: emptyStats(), battleTime: 0, clearTime: 0, clearKingHp: 1, ranked: o.ranked !== false, waveOpened: false, startedAt: Date.now(), bossKills: 0, eliteKills: 0, blessingLog: [],
    };
    c.build(false);
    c.run.hand = c.world.sides[0].deck.hand.slice();
    c.run.queue = c.world.sides[0].deck.queue.slice();
    c.setPhase('PREPARATION');
    c.timer = ENDLESS.prepSecs;
    c.fire('onEndlessRunStarted', c.run);
    c.checkpoint();
    return c;
  }

  static restore(s: RunState): EndlessController {
    const c = new EndlessController();
    c.run = JSON.parse(JSON.stringify(s)) as RunState;
    if (c.run.waveOpened) c.run.ranked = false; // the wave had started before: replaying it is not a fair ranked attempt
    c.run.waveOpened = false;
    c.build(true);
    c.phase = 'INITIALIZING';
    if (c.run.pending) { c.setPhase(c.run.phase as PhaseName); c.modal = c.run.pending; }
    else { c.setPhase(c.run.phase === 'PREPARATION' ? 'PREPARATION' : 'INTERMISSION'); c.timer = c.run.timer; }
    return c;
  }

  get level(): number { return this.run.deck.length ? Math.max(1, Math.min(12, Math.round(this.run.deck.reduce((s, id) => s + (this.run.levels[id] ?? 1), 0) / this.run.deck.length))) : 1; }

  private build(restore: boolean) {
    const r = this.run;
    this.rng = new Rng(0);
    this.rng.state = r.rng;
    const enemyLv: Record<string, number> = {};
    for (const c of CARDS) enemyLv[c.id] = this.level;
    const w = new World({
      decks: [r.deck, r.deck], levels: [r.levels, enemyLv], seed: (r.seed + r.wave * 101) >>> 0,
      rules: { noAiTowers: true, duration: 1e9, doubleElixirAt: 0, startElixir: r.elixir }, towerLevels: [r.towerLv, r.towerLv],
    });
    w.ext = this.ext;
    this.world = w;
    this.bosses = new BossSystem(this.host());
    this.portals = [0, 1].map((lane) => ({ lane: lane as 0 | 1, unit: null, queue: [], respawnAt: 0, protectUntil: 0, nextSpawnAt: 0, downSince: 0, chan: 0 }));
    setExtraTarget((u, t) => this.extraTarget(u, t));
    if (restore) {
      w.sides[0].deck.hand = r.hand.slice();
      w.sides[0].deck.queue = r.queue.slice();
      w.sides[0].elixir = r.elixir;
      for (const t of w.towers(0)) {
        const s = r.towers.find((x) => Math.abs(x.x - t.x) < 0.01 && Math.abs(x.y - t.y) < 0.01);
        if (!s) { t.alive = false; w.units = w.units.filter((u) => u !== t); continue; }
        t.stats = { ...t.stats, hp: s.max }; t.maxHp = s.max; t.hp = s.hp; t.shield = s.shield; t.shieldTime = s.shield > 0 ? 30 : 0; if (t.isKing) t.activated = true;
      }
      for (const u of r.units) {
        const def = CARD_MAP[u.id]; if (!def) continue;
        this.freeNow = true; w.cardSpawn = true;
        const nu = w.spawnUnit(def, 0, u.x, u.y, u.lv);
        w.cardSpawn = false; this.freeNow = false;
        nu.stats = { ...nu.stats, hp: u.max }; nu.maxHp = u.max; nu.hp = u.hp; nu.shield = u.shield; nu.shieldTime = u.shield > 0 ? 30 : 0;
        nu.deployTimer = 0; nu.srcCard = u.src;
        if (nu.kind === 'totem' && Number.isFinite(u.life)) nu.lifetime = u.life;
      }
    }
    this.ensurePortals(true);
  }

  dispose() {
    setExtraTarget(null);
    this.handlers.clear();
    this.onCheckpoint = null;
  }

  // ------------------------------------------------------------------ events (observer)
  on(name: EndlessEventName, fn: Handler) {
    let set = this.handlers.get(name);
    if (!set) { set = new Set(); this.handlers.set(name, set); }
    set.add(fn);
    return () => { set!.delete(fn); };
  }
  private fire(name: EndlessEventName, data?: unknown) {
    const set = this.handlers.get(name);
    if (set) for (const f of [...set]) { try { f(data); } catch (e) { console.error('[endless] handler failed', name, e); } }
  }

  // ------------------------------------------------------------------ small helpers
  get blocking() { return BLOCKING.includes(this.phase); }
  private stk = (id: string) => this.run.stacks[id] ?? 0;
  private val = (id: string) => (BLESSING_MAP[id]?.val ?? 0) * this.stk(id);
  private get ev() { return this.run.event.cur; }
  private setPhase(p: PhaseName) { this.phase = p; }
  note(text: string, big = false) { this.world.emit({ type: 'note', text, big }); this.fire('onNote', text); }
  private stat<K extends keyof RunStats>(k: K, n = 1) { (this.run.stats[k] as number) += n; }
  private cstat(id: string): CardStat { return (this.run.stats.byCard[id] ??= { dmg: 0, bld: 0, kills: 0, plays: 0 }); }
  private host(): Host {
    return {
      w: this.world,
      note: (t, big) => this.note(t, big),
      conjure: (id, x, y, o) => this.conjure(id, x, y, o),
      stat: (k) => this.stat(k),
    };
  }
  /** ctx for blessing eligibility */
  private blessCtx(): BlessCtx {
    const guards = this.world.towers(0).filter((t) => !t.isKing).length;
    return { deck: this.run.deck.map((id) => getCard(id)), stacks: this.run.stacks, guardDown: guards < 2 };
  }
  /** the enemy's three shrines for the HUD: left guard, right guard, main shrine */
  get portalState() {
    const ts = this.enemyTowers;
    const g = ts.filter((t) => !t.isKing).sort((a, b) => a.x - b.x);
    const k = ts.find((t) => t.isKing);
    return [g[0], g[1], k].map((t, i) => ({ lane: i, hp: t && t.alive ? t.hp / t.maxHp : 0, down: !t || !t.alive, respawnIn: 0, protectIn: 0, queued: 0, locked: false }));
  }
  private get enemyTowers() { return this.world.units.filter((u) => u.side === 1 && u.kind === 'tower'); }
  get bossUnit() { return this.bosses.boss?.unit.alive ? this.bosses.boss.unit : null; }
  get bossName() { return this.bosses.boss?.def.name ?? ''; }
  get eventNow() { return this.run.event.cur ? EVENT_MAP[this.run.event.cur] : null; }
  get eventNext() { return this.run.event.next ? EVENT_MAP[this.run.event.next] : null; }
  get enemiesLeft() {
    return this.liveAi().length;
  }
  get planProgress() { return { done: this.aiSpawned, total: this.waveCfg?.entries.length ?? 0 }; }
  get countdown() { return this.phase === 'PREPARATION' || this.phase === 'INTERMISSION' ? Math.max(0, this.timer) : 0; }
  get rageLevel() { return this.rageMul() - 1; }
  private liveAi() { return this.world.units.filter((u) => u.alive && u.side === 1 && u.kind !== 'tower'); }
  private rageMul() {
    const R = ENDLESS.rage;
    if (this.phase !== 'WAVE_ACTIVE' || this.waveTime < R.after) return 1;
    return 1 + Math.min(R.max, R.step * (Math.floor((this.waveTime - R.after) / R.every) + 1));
  }
  private respawnSecs() { return Math.min(14, ENDLESS.portal.respawnSecs + this.val('doanmach')); }

  // ------------------------------------------------------------------ the World hooks
  private makeExt(): WorldExt {
    return {
      update: (w, dt) => this.tick(w, dt),
      canPlay: (w, side) => side === 1 || this.phase === 'WAVE_ACTIVE',
      towerDown: (w, t) => { if (t.side === 1 && t.isKing && this.phase === 'WAVE_ACTIVE') { this.kingDown = true; return true; } return false; },
      unitMul: (w, u) => this.unitMul(u),
      damageIn: (w, src, tgt, amount) => this.damageIn(src, tgt, amount),
      damageFinal: (w, src, tgt, dmg) => this.damageFinal(src, tgt, dmg),
      onSpawn: (w, u) => this.onSpawn(u),
      onKill: (w, t) => this.onKill(t),
      onDeath: (w, t) => this.onDeath(t),
      onCard: (w, side, def, x, y, spawned) => this.onCard(side, def, x, y, spawned),
      costAdjust: (w, side, cardId, cost) => this.costAdjust(side, cardId, cost),
      elixirMul: (w, side) => (side === 0 ? this.elixirMul() : Math.min(ENDLESS.enemyElixirCap, ENDLESS.enemyElixirBase + ENDLESS.enemyElixirPerWave * (this.run.wave - 1))),
      maxElixir: (side) => (side === 0 ? Math.min(ENDLESS.maxElixirCap, MATCH.maxElixir + this.val('hoalinhan')) : MATCH.maxElixir),
      healMul: (w, t) => (t.side === 0 ? 1 + this.val('linhmoc') : 1),
      spellLevel: (w, side, def, level) => { if (side === 0) { this.spellCard = def.id; return level + this.spellBoost(def.id); } return level; },
      onHeal: (w, t, a) => { if (t.side === 0) this.stat('healed', a); },
      onShield: (w, t, a) => { if (t.side === 0) this.stat('shieldAbsorbed', a); },
    };
  }

  /** Pháp Ấn (+10% per stack) and Thức Tỉnh (+20%) on spells, as a shift in card level (each level is worth about 8%). */
  private spellBoost(cardId: string) {
    return (this.val('phapan') + 0.2 * (this.run.awake[cardId] ?? 0)) / 0.08;
  }

  private elixirMul() {
    let m = 1 + this.val('linhkhi');
    if (this.ev === 'linhkhidd') m += 0.5;
    if (this.ev === 'suykiet') m -= 0.2;
    return Math.min(ENDLESS.elixirRegenCap, Math.max(0.3, m));
  }

  private costAdjust(side: 0 | 1, cardId: string, cost: number) {
    if (side !== 0) return cost;
    const d = getCard(cardId);
    if (d.type === 'spell') {
      let c = cost;
      if (this.ev === 'camthuat') c += 1;
      if (this.run.counters.spellDisc) c -= this.run.counters.spellDisc;
      return Math.max(1, c);
    }
    if (d.type === 'shikigami' && this.run.counters.nextDisc) return Math.max(1, cost - this.run.counters.nextDisc);
    return cost;
  }

  private costOfCard(u: Unit) { return getCard(u.srcCard || u.cardId).cost; }

  private unitMul(u: Unit) {
    if (u.kind === 'tower') return null;
    let dmg = 1, atkSpd = 1, taken = 1;
    if (this.ev === 'huyetnguyet') dmg *= 1.25;
    if (u.side === 0) {
      if (u.kind === 'shikigami') {
        dmg *= 1 + this.val('cuongcong');
        if (u.stats.range >= 3) dmg *= 1 + this.val('linhtien');
        if (u.hp < u.maxHp * 0.3) dmg *= 1 + this.val('batkhuat');
        if (this.stk('tronglinh') && this.costOfCard(u) >= 6) dmg *= 1 + this.val('tronglinh');
        atkSpd *= 1 + this.val('tocchien');
      }
    } else {
      dmg *= this.rageMul();
      const b = this.bosses.mul(u);
      if (b) { dmg *= b.dmg; atkSpd *= b.atkSpd; taken *= b.taken; if (b.move !== 1) return { move: b.move, atkSpd, dmg, taken }; }
    }
    return dmg === 1 && atkSpd === 1 && taken === 1 ? null : { move: 1, atkSpd, dmg, taken };
  }

  private damageIn(src: Unit | null, tgt: Unit, amount: number) {
    if (tgt.side === 1 && tgt.kind === 'tower') {
      if (this.phase !== 'WAVE_ACTIVE') return 0;
      if (!src || src.side === 0) amount *= 1 + this.val('phamon');
    } else if (tgt.side === 1 && (tgt.tier === 'struct' || tgt.kind === 'totem')) {
      if (!src || src.side === 0) amount *= 1 + this.val('phalinh');
    }
    if (tgt.side === 0 && tgt.kind === 'tower') amount *= 1 - Math.min(ENDLESS.damageReductionCap, this.val('hoden'));
    if (src && src.side === 1 && src.tag === 'phathanh' && tgt.isBuilding) amount *= 1.3;
    return amount;
  }

  private damageFinal(src: Unit | null, tgt: Unit, dmg: number) {
    if (tgt.side === 0 && tgt.isKing && this.stk('thienan') && !this.run.counters.thienan && dmg > 0 && tgt.hp - dmg <= 0) {
      this.run.counters.thienan = 1;
      tgt.hp = tgt.maxHp * BLESSING_MAP.thienan.val;
      this.note('Thiên Ân cứu Đền Chính khỏi đòn chí tử!', true);
      this.world.emit({ type: 'fx', fx: 'revive', x: tgt.x, y: tgt.y, side: 0, color: 0xffe08a });
      return 0;
    }
    if (tgt.side === 1 && dmg > 0 && (!src || src.side === 0)) {
      const real = Math.min(dmg, Math.max(0, tgt.hp));
      this.stat('damage', real);
      const bld = tgt.isBuilding;
      if (bld) this.stat('bldDamage', real);
      const id = src ? src.srcCard || src.cardId : this.spellCard;
      if (id) { const c = this.cstat(id); c.dmg += real; if (bld) c.bld += real; }
    }
    return dmg;
  }

  private onSpawn(u: Unit) {
    if (u.kind === 'tower') return;
    if (this.ev === 'suongmu' && this.phase === 'WAVE_ACTIVE') { this.sightOrig.set(u, u.stats.sight); u.stats = { ...u.stats, sight: u.stats.sight * 0.8 }; }
    if (u.side === 1) {
      if (!this.inSummon && this.waveCfg && this.phase === 'WAVE_ACTIVE') this.scaleEnemy(u, this.waveCfg.hpMul, this.waveCfg.atkMul);
      if (u.kind === 'totem' && this.ev === 'thanhtrihd') this.scaleHp(u, 1.15);
      return;
    }
    u.free = this.freeNow;
    const card = getCard(u.srcCard || u.cardId);
    const aw = this.run.awake[u.srcCard || u.cardId] ?? 0;
    if (u.kind === 'shikigami') {
      let m = 1 + this.val('kiencot');
      if (cardRoles(card).includes('siege')) m *= 1 + this.val('congthanh');
      if (card.cost <= 2) m *= 1 + this.val('baclinh');
      if (aw) { m *= Math.pow(1.2, aw); u.stats = { ...u.stats, damage: Math.round(u.stats.damage * Math.pow(1.15, aw)) }; }
      this.scaleHp(u, m);
      const sh = this.val('linhho');
      if (sh > 0) { u.shield = u.maxHp * sh; u.shieldTime = 20; }
    } else if (u.kind === 'totem') {
      let life = (1 + this.val('dailinhtt')) * Math.pow(1.2, aw);
      if (this.ev === 'diachan') life *= 0.7;
      u.lifetime *= life;
      if (aw) this.scaleHp(u, Math.pow(1.2, aw));
    }
  }

  private scaleHp(u: Unit, m: number) {
    if (m === 1) return;
    u.stats = { ...u.stats, hp: Math.max(1, Math.round(u.stats.hp * m)) };
    const ratio = u.maxHp > 0 ? u.hp / u.maxHp : 1;
    u.maxHp = u.stats.hp;
    u.hp = u.maxHp * Math.min(1, ratio);
  }

  private onKill(t: Unit): boolean {
    if (t.side === 0 && t.kind === 'shikigami' && !t.free && !t.clone && this.stk('linhhonbk') && !this.flags.firstDeath) {
      this.flags.firstDeath = true;
      t.hp = t.maxHp * BLESSING_MAP.linhhonbk.val;
      t.statuses = [];
      t.target = null;
      this.world.emit({ type: 'fx', fx: 'revive', x: t.x, y: t.y, side: 0, color: 0xb9a3ff });
      this.note('Linh Hồn Bất Diệt: Thức Thần hồi sinh!');
      return true;
    }
    return false;
  }

  private onDeath(t: Unit) {
    const w = this.world;
    this.fire('onUnitDeath', t);
    if (t.side === 0) {
      if (t.kind === 'tower' && !t.isKing && this.stk('tranthu')) {
        const k = `tt${t.x < ARENA.width / 2 ? 0 : 1}`;
        if (!this.run.counters[k]) {
          this.run.counters[k] = 1;
          const king = w.towers(0).find((x) => x.isKing);
          if (king) { king.shield = Math.max(king.shield, king.maxHp * BLESSING_MAP.tranthu.val); king.shieldTime = 40; this.note('Trấn Thủ: Đền Chính nhận khiên!'); }
        }
      }
      if (t.kind === 'shikigami' && !t.clone) this.stat('lost');
      return;
    }
    if (t.kind === 'tower') { if (!t.isKing) this.portalDown(t); return; }
    const killer = t.lastDamagedBy && t.lastDamagedBy.side === 0 ? t.lastDamagedBy : null;
    if (t.tier === 'struct') {
      const destroyed = t.lifetime > 0.05;
      this.bosses.structDown(t, destroyed);
      this.fire(destroyed ? 'onBossStructureDestroyed' : 'onStructureDestroyed', t);
      if (destroyed && killer) this.chanDong(killer, t);
      return;
    }
    if (t.clone) return;
    this.stat('kills');
    if (killer) this.cstat(killer.srcCard || killer.cardId).kills++;
    if (t.kind === 'totem') { this.stat('totemKills'); this.fire('onEnemyBuildingDestroyed', t); if (killer) this.chanDong(killer, t); }
    if (t.tier === 'elite') {
      this.stat('elites'); this.run.eliteKills++;
      this.note(`Tinh Anh ${t.name.replace('Tinh Anh ', '')} bị tiêu diệt!`);
      this.fire('onEliteDefeated', t);
      if (t.tag === 'baolet') this.explode(t, t.stats.damage * 1.5, 2.6);
    } else if (t.tier === 'boss') {
      this.stat('bosses'); this.run.bossKills++;
      this.note(`${t.name} đã bị hạ!`, true);
      this.fire('onBossDefeated', t);
    } else this.fire('onEnemyDefeated', t);
  }

  private explode(src: Unit, dmg: number, r: number) {
    const w = this.world;
    w.emit({ type: 'fx', fx: 'explode', x: src.x, y: src.y, r, side: 1, color: 0xffb02e });
    for (const e of w.units) {
      if (!e.alive || e.side !== 0 || dist(e.x, e.y, src.x, src.y) - e.radius > r) continue;
      w.damage(null, e, dmg * (e.isBuilding ? 0.5 : 1), { spell: true });
    }
  }

  /** Chấn Động: a building falls to a shikigami and bursts around itself (limited so a regenerating portal is no tap) */
  private chanDong(killer: Unit, t: Unit) {
    const s = this.stk('chandong');
    if (!s || killer.kind !== 'shikigami') return;
    if (this.flags.chanOther >= 6) return;
    this.flags.chanOther++;
    this.chanBurst(killer, t, s);
  }
  private chanBurst(killer: Unit, t: Unit, s: number) {
    const base = getCard(killer.srcCard || killer.cardId).unit?.damage ?? killer.stats.damage;
    const dmg = base * BLESSING_MAP.chandong.val * (1 + 0.5 * (s - 1));
    const w = this.world;
    w.emit({ type: 'fx', fx: 'explode', x: t.x, y: t.y, r: 2.4, side: 0, color: 0x9fd0ff });
    for (const e of w.units) {
      if (!e.alive || e.side !== 1 || e.tier === 'struct' || dist(e.x, e.y, t.x, t.y) - e.radius > 2.4) continue;
      w.damage(null, e, dmg, { spell: true });
    }
  }

  private onCard(side: 0 | 1, def: CardDef, x: number, y: number, spawned: Unit[]) {
    if (side !== 0) return;
    const r = this.run, w = this.world;
    this.cstat(def.id).plays++;
    this.fire('onCardPlayed', def);
    if (def.type === 'spell') {
      this.spellCard = '';
      r.counters.spellDisc = 0;
      if (this.stk('dueam')) r.counters.nextDisc = this.stk('dueam');
      r.counters.spells = (r.counters.spells ?? 0) + 1;
      if (this.stk('daiphap') && r.counters.spells % 3 === 0) r.counters.spellDisc = 2;
      return;
    }
    if (def.type === 'shikigami') {
      r.counters.nextDisc = 0;
      const n = this.stk('trieulinh');
      if (n) {
        r.counters.deploys = (r.counters.deploys ?? 0) + 1;
        if (r.counters.deploys >= 6 - n) { r.counters.deploys = 0; w.addElixir(0, 1); this.note('Triệu Linh: +1 Quỷ Hỏa'); }
      }
      if (this.stk('linhquan') && !this.flags.linhquan && def.cost <= 4) {
        this.flags.linhquan = true;
        this.freeNow = true;
        for (const u of spawned) {
          if (!u.alive || !u.def) continue;
          w.cardSpawn = true;
          const c = w.spawnUnit(u.def, 0, Math.min(ARENA.width - 0.5, u.x + 0.7), u.y + 0.2, u.level);
          w.cardSpawn = false;
          c.stats = { ...c.stats, damage: Math.round(u.stats.damage * 0.5) };
          this.scaleHp(c, (u.stats.hp * 0.5) / c.stats.hp);
          c.srcCard = u.srcCard; c.deployTimer = Math.min(c.deployTimer, 0.6);
        }
        this.freeNow = false;
        this.note('Linh Quân: có thêm một bản sao!');
      }
    } else if (def.type === 'totem' && this.stk('linhthanh') && !this.flags.linhthanh) {
      this.flags.linhthanh = true;
      for (const u of spawned) { this.scaleHp(u, 1.5); u.lifetime *= 1.3; }
    }
  }

  private extraTarget(u: Unit, t: Unit): boolean {
    if (u.side !== 0 || (t.tier !== 'elite' && t.tier !== 'boss') || !this.stk('tramvuong')) return false;
    if (u.stats.targets.includes('shikigami') || !u.stats.targetLayers.includes(t.layer)) return false;
    // only when no building is close by
    const near = u.stats.sight + 3;
    return !this.world.units.some((b) => b.alive && b.side === 1 && b.isBuilding && dist(b.x, b.y, u.x, u.y) <= near && u.stats.targets.includes(b.kind));
  }

  // ------------------------------------------------------------------ portals
  private portalPos(lane: number) {
    const g = TOWER_LAYOUT.guards[lane];
    return { x: g.x, y: ARENA.height - g.y };
  }
  /** the enemy's three shrines for stage n: scaled HP, a little stronger every 5 stages */
  private ensurePortals(_initial = false) {
    const w = this.world, n = this.run.wave;
    for (const u of w.units) if (u.side === 1 && u.kind === 'tower' && u.alive) this.leave(u);
    w.units = w.units.filter((u) => u.alive);
    const lv = this.run.towerLv + Math.floor((n - 1) / 5);
    const m = ENDLESS.towerHpBase + ENDLESS.towerHpPerWave * (n - 1);
    for (const g of TOWER_LAYOUT.guards) w.addTower(1, g.x, ARENA.height - g.y, false, lv, { hpMul: m });
    const k = TOWER_LAYOUT.king;
    w.addTower(1, k.x, ARENA.height - k.y, true, lv, { hpMul: m });
    this.kingDown = false;
  }
  private portalDown(u: Unit) {
    this.stat('portalsDown');
    this.note(`Đền phụ địch bị phá hủy!`);
    this.fire('onPortalDestroyed', u.x < ARENA.width / 2 ? 0 : 1);
    const killer = u.lastDamagedBy && u.lastDamagedBy.side === 0 ? u.lastDamagedBy : null;
    if (killer && killer.kind === 'shikigami' && this.stk('chandong') && this.flags.chanOther < 1) { this.flags.chanOther++; this.chanBurst(killer, u, this.stk('chandong')); }
    if (this.stk('phagioi') && !this.flags.phagioi) {
      this.flags.phagioi = true;
      this.world.addElixir(0, 2);
      const king = this.world.towers(0).find((t) => t.isKing);
      if (king) king.hp = Math.min(king.maxHp, king.hp + king.maxHp * 0.03);
      this.note('Phá Giới: +2 Quỷ Hỏa, hồi Đền Chính');
    }
  }

  // ------------------------------------------------------------------ summoning
  /** put a card's units on the field for a side, without quỷ hỏa or hand */
  private summon(side: 0 | 1, def: CardDef, x: number, y: number): Unit[] {
    const w = this.world;
    const list = spawnList(def);
    const n = list.length;
    const out: Unit[] = [];
    w.cardSpawn = true; this.inSummon = true;
    list.forEach((e, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = n > 1 ? 0.55 + n * 0.08 : 0;
      const u = w.spawnUnit(e.def, side, Math.max(0.6, Math.min(ARENA.width - 0.6, x + Math.cos(a) * r)), y + Math.sin(a) * r, w.levelOf(side, def.id), e.scale);
      u.srcCard = def.id;
      out.push(u);
    });
    w.cardSpawn = false; this.inSummon = false;
    return out.filter((u) => u.alive);
  }
  private scaleEnemy(u: Unit, hp: number, atk: number, size = 1) {
    u.stats = { ...u.stats, hp: Math.max(1, Math.round(u.stats.hp * hp)), damage: Math.round(u.stats.damage * atk), radius: u.stats.radius * size, mass: u.stats.mass * (size > 1 ? size * size : 1) };
    u.maxHp = u.stats.hp; u.hp = u.maxHp;
    u.deployTimer = Math.max(u.deployTimer, ENDLESS.portal.spawnProtect);
  }
  private conjure(id: string, x: number, y: number, o: { life?: number; name?: string } = {}): Unit | null {
    const def = CARD_MAP[id] ? getCard(id) : getCard('xich');
    const cfg = this.waveCfg;
    const us = this.summon(1, def, x, y);
    for (const u of us) {
      this.scaleEnemy(u, (cfg?.hpMul ?? 1) * 0.6, (cfg?.atkMul ?? 1) * 0.8);
      if (o.name) u.name = o.name;
      if (o.life) { u.clone = true; u.noRevive = true; u.spiritUsed = true; u.lifetime = o.life; }
    }
    return us[0] ?? null;
  }

  private dispatch(e: SpawnEntry) {
    const w = this.world, cfg = this.waveCfg!;
    const def = CARD_MAP[e.id] ? getCard(e.id) : getCard('xich');
    const pos = e.kind === 'boss' ? { x: TOWER_LAYOUT.king.x, y: ARENA.height - TOWER_LAYOUT.king.y } : this.portalPos(e.lane);
    const jx = (w.rng.next() - 0.5) * 2.4;
    const us = this.summon(1, def, pos.x + jx, pos.y + 3.2);
    for (const u of us) {
      if (e.kind === 'elite') {
        this.scaleEnemy(u, cfg.hpMul * ENDLESS.elite.hp, cfg.atkMul * ENDLESS.elite.atk, ENDLESS.elite.size);
        u.name = `Tinh Anh ${u.name}`;
        this.bosses.addElite(u, e.trait!);
      } else if (e.kind === 'boss') {
        const bd = bossFor(this.run.wave);
        this.scaleEnemy(u, cfg.hpMul * ENDLESS.boss.hp, cfg.atkMul * ENDLESS.boss.atk, ENDLESS.boss.size);
        u.name = bd.name;
        u.deployTimer = Math.max(u.deployTimer, 1.6);
        this.bosses.addBoss(bd, u);
        this.fire('onBossSpawned', u);
      } else this.scaleEnemy(u, cfg.hpMul, cfg.atkMul);
      this.fire('onEnemySpawned', u);
    }
    this.aiSpawned++;
    this.world.emit({ type: 'fx', fx: 'reveal', x: pos.x, y: pos.y + 1.4, side: 1, color: 0x9b6bff });
  }

  // ------------------------------------------------------------------ the frame
  private tick(w: World, dt: number) {
    if (this.phase === 'WAVE_ACTIVE') this.run.battleTime += dt;
    if (this.phase === 'WAVE_ACTIVE' || this.phase === 'INTERMISSION') this.vanFire(dt);
    if (this.retreatT > 0 && this.phase !== 'WAVE_ACTIVE') { this.retreatT -= dt; if (this.retreatT <= 0) this.retreat(); }
    switch (this.phase) {
      case 'PREPARATION':
      case 'INTERMISSION':
        this.timer -= dt;
        if (this.timer <= 0) this.startWave();
        break;
      case 'WAVE_ACTIVE':
        this.tickWave(dt);
        break;
    }
  }

  private vanFire(dt: number) {
    const n = this.stk('votanhoa');
    if (!n) return;
    this.fireAt += dt;
    if (this.fireAt >= 30) { this.fireAt -= 30; this.world.addElixir(0, 2); this.note('Vô Tận Hỏa: +2 Quỷ Hỏa'); }
  }

  private startWave() {
    const r = this.run, w = this.world;
    const n = r.wave;
    r.event.cur = r.event.next; r.event.next = null;
    this.flags = { firstDeath: false, linhquan: false, linhthanh: false, phagioi: false, chanOther: 0 };
    this.bosses.reset();
    for (const p of this.portals) p.chan = 0;
    const enemyLv = this.level;
    for (const c of CARDS) w.sides[1].levels[c.id] = enemyLv;
    const ev = this.ev;
    this.waveCfg = generateWave({ seed: r.seed, n, budgetMul: ev === 'bachquyxt' ? 1.2 : 1, lowCost: ev === 'bachquyxt', totemBias: ev === 'thanhtrihd' ? 0.12 : 0 });
    this.waveTime = 0; this.planIdx = 0; this.aiSpawned = 0;
    // the enemy plays its own deck for this stage
    const s1 = w.sides[1];
    s1.deck = new DeckCycle(this.enemyDeck(this.waveCfg), w.rng);
    s1.elixir = MATCH.startElixir;
    this.enemyAi = new AIController(1, n >= 30 ? 'hard' : n >= 10 ? 'normal' : 'easy', () => w.rng.next());
    this.kingDown = false;
    this.setPhase('WAVE_ACTIVE');
    r.waveOpened = true;
    this.persist();
    const cfg = this.waveCfg;
    this.note(`Màn ${n}: ${themeNames(cfg.themes)}`, true);
    for (const e of cfg.entries) if (e.kind === 'boss' || e.kind === 'elite') this.dispatch(e);
    if (ev) { const e = EVENT_MAP[ev]; this.note(`Biến cố – ${e.name}: ${e.desc}`); }
    if (ev === 'thienho' || this.stk('amduong')) {
      const f = (ev === 'thienho' ? 0.1 : 0) + (this.stk('amduong') ? BLESSING_MAP.amduong.val : 0);
      for (const t of w.towers(0)) { t.shield = Math.max(t.shield, t.maxHp * f); t.shieldTime = 120; }
    }
    if (ev === 'suongmu') for (const u of w.units) if (u.kind !== 'tower' && !this.sightOrig.has(u)) { this.sightOrig.set(u, u.stats.sight); u.stats = { ...u.stats, sight: u.stats.sight * 0.8 }; }
    if (this.stk('bachquy')) this.freeBachQuy();
    this.fire('onWaveStarted', { n, cfg });
  }

  /** the enemy's deck for a stage: the cards its theme(s) would summon, topped up from the pool */
  private enemyDeck(cfg: WaveConfig): string[] {
    const ids: string[] = [];
    for (const e of cfg.entries) if ((e.kind === 'unit' || e.kind === 'totem') && !ids.includes(e.id)) ids.push(e.id);
    const out = ids.slice(0, MATCH.deckSize);
    const pool = poolFor(this.run.wave);
    const more = [...pool.shiki, ...pool.totem.slice(0, 3)];
    let guard = 0;
    while (out.length < MATCH.deckSize && guard++ < 500) {
      const c = more[Math.floor(this.world.rng.next() * more.length)];
      if (c && !out.includes(c.id)) out.push(c.id);
    }
    return out;
  }

  /** legendary Bách Quỷ: a free shikigami (cost <= 3) from the deck at the start of every wave */
  private freeBachQuy() {
    const pool = this.run.deck.map((id) => getCard(id)).filter((d) => d.type === 'shikigami' && d.cost <= 3 && (d.unit || d.spawn));
    if (!pool.length) return;
    const def = pool[Math.floor(this.world.rng.next() * pool.length)];
    const x = ARENA.width / 2 + (this.world.rng.next() - 0.5) * 6;
    this.freeNow = true;
    const us = this.summon(0, def, x, ARENA.height - 9);
    this.freeNow = false;
    for (const u of us) { u.free = true; u.deployTimer = Math.min(u.deployTimer, 0.6); }
    this.note(`Bách Quỷ: ${def.name} xuất hiện miễn phí`);
  }

  private tickWave(dt: number) {
    const w = this.world, cfg = this.waveCfg!;
    this.waveTime += dt;
    if (this.enemyAi) this.enemyAi.update(w, dt);
    this.bosses.update(dt);
    this.capPlayer();
    // crowd-control time on enemies (stat)
    let cc = 0;
    for (const u of w.units) if (u.alive && u.side === 1 && u.kind === 'shikigami' && (u.stunned || u.rooted || u.asleep)) cc += dt;
    if (cc) this.stat('ccSecs', cc);
    // anti stalemate
    if (this.waveTime > ENDLESS.hardTimeout) {
      for (const u of w.units) if (u.alive && u.side === 1 && u.kind !== 'tower') {
        if (this.waveTime > ENDLESS.hardTimeout + 40) { u.hp = 0; w.kill(u); } else w.damage(null, u, u.maxHp * ENDLESS.hardTimeoutDps * dt, { trueDmg: true, dot: true });
      }
    }
    this.checkClear();
  }

  private rushBlocked(e: SpawnEntry) {
    const live = this.liveAi();
    if (e.kind === 'boss') return false;
    if (live.length >= ENDLESS.maxEntities) return true;
    if (e.kind === 'totem' && live.filter((u) => u.kind === 'totem' && u.tier !== 'struct').length >= ENDLESS.maxTotems) return true;
    return false;
  }

  private checkClear() {
    if (this.kingDown) this.waveCleared();
  }

  // ------------------------------------------------------------------ wave end and choices
  private waveCleared() {
    const r = this.run, w = this.world;
    const n = r.wave;
    this.setPhase('WAVE_CLEARED');
    this.stat('waves');
    r.clearTime = r.battleTime;
    const king = w.towers(0).find((t) => t.isKing);
    r.clearKingHp = king ? king.hp / king.maxHp : 0;
    this.cleanEnemy();
    this.retreatT = ENDLESS.retreatSecs;
    this.retreatIds = new Set(w.units.filter((u) => u.alive && u.side === 0).map((u) => u.id));
    this.note(`Hoàn thành màn ${n}!`, true);
    this.fire('onWaveCompleted', { n, time: r.clearTime });
    r.steps = [];
    if (n % ENDLESS.blessingEvery === 0) r.steps.push('blessing');
    if (isBossWave(n)) r.steps.push('boss');
    if (n % ENDLESS.deckChangeInterval === 0) { r.steps.push('deck'); r.changesLeft = ENDLESS.maxCardReplacements; }
    // event for the next wave
    r.event.cur = null;
    if (n % ENDLESS.eventEvery === 0 && this.rng.chance(ENDLESS.eventChance)) {
      r.event.next = this.rng.pick(EVENTS).id;
      this.note(`Biến cố màn sau: ${EVENT_MAP[r.event.next].name}`);
    }
    // undo sight changes (Sương Mù)
    for (const u of w.units) { const s = this.sightOrig.get(u); if (s !== undefined) { u.stats = { ...u.stats, sight: s }; this.sightOrig.delete(u); } }
    r.wave = n + 1;
    this.snapshotInto(r);
    r.waveOpened = false;
    this.nextStep();
  }

  private retreatT = 0;
  private retreatIds = new Set<number>();
  /** silent removal: no death effects, no kill credit */
  private leave(u: Unit) { u.hp = 0; u.alive = false; this.world.emit({ type: 'death', id: u.id, x: u.x, y: u.y, kind: u.kind, side: u.side, color: u.color, flying: u.flying, gone: true }); }
  /** the oldest Shikigami / Đại Linh leave when over the cap */
  private capPlayer() {
    const mine = this.world.units.filter((u) => u.alive && u.side === 0 && (u.kind === 'shikigami' || u.kind === 'totem') && !u.free);
    for (const [kind, cap] of [['shikigami', ENDLESS.playerCap], ['totem', ENDLESS.playerTotemCap]] as const) {
      const l = mine.filter((u) => u.kind === kind);
      for (let i = 0; i < l.length - cap; i++) this.leave(l[i]);
    }
  }
  /** after a cleared wave: the field is cleaned (awakened cards may stay) */
  private retreat() {
    let keep = ENDLESS.keepAwakened;
    for (const u of this.world.units) {
      if (!u.alive || u.side !== 0 || !this.retreatIds.has(u.id) || (u.kind !== 'shikigami' && u.kind !== 'totem')) continue;
      if (keep > 0 && (this.run.awake[u.srcCard || u.cardId] ?? 0) > 0) { keep--; continue; }
      this.leave(u);
    }
  }

  /** the enemy's king fell: its army and shrines vanish (no death effects, no credit) */
  private cleanEnemy() {
    this.enemyAi = null;
    for (const u of this.world.units) if (u.alive && u.side === 1 && u.tier !== 'boss') { /* boss may still be alive: it leaves too */ }
    for (const u of this.world.units.slice()) if (u.alive && u.side === 1) this.leave(u);
    this.world.units = this.world.units.filter((u) => u.alive);
  }

  private nextStep() {
    const r = this.run;
    const step = r.steps[0];
    if (!step) { this.beginIntermission(); return; }
    const ctx = this.blessCtx();
    if (step === 'blessing') {
      const opts = rollBlessings(this.rng, ctx).map((b) => b.id);
      r.pending = { kind: 'blessing', options: opts };
      r.phase = 'BLESSING_SELECTION';
      this.setPhase('BLESSING_SELECTION');
    } else if (step === 'boss') {
      r.pending = { kind: 'boss', legend: rollLegend(this.rng, ctx)?.id ?? null };
      r.phase = 'BOSS_REWARD_SELECTION';
      this.setPhase('BOSS_REWARD_SELECTION');
    } else {
      r.pending = { kind: 'deck' };
      r.phase = 'DECK_ADJUSTMENT';
      this.setPhase('DECK_ADJUSTMENT');
      this.fire('onDeckAdjustmentStarted', r.changesLeft);
    }
    r.rng = this.rng.state;
    this.modal = r.pending;
    this.persist();
    this.fire('onModal', r.pending);
  }

  private afterStep() {
    const r = this.run;
    r.steps.shift();
    r.pending = null;
    this.modal = null;
    r.rng = this.rng.state;
    this.nextStep();
  }

  private beginIntermission() {
    const r = this.run;
    r.pending = null; this.modal = null;
    r.phase = 'INTERMISSION';
    r.timer = ENDLESS.intermissionSecs;
    this.timer = ENDLESS.intermissionSecs;
    this.setPhase('INTERMISSION');
    this.snapshotInto(r);
    r.rng = this.rng.state;
    this.persist();
    this.ensurePortals();
    const nx = this.run.wave;
    const cfg = generateWave({ seed: r.seed, n: nx });
    this.note(`Màn ${nx} sắp tới: ${themeNames(cfg.themes)}`);
  }

  /** the player taps "Màn tiếp theo" */
  skipIntermission() {
    if (this.phase === 'INTERMISSION' || this.phase === 'PREPARATION') this.timer = 0;
  }

  // ------------------------------------------------------------------ choices
  pickBlessing(id: string): boolean {
    const r = this.run;
    if (r.pending?.kind !== 'blessing' || !r.pending.options.includes(id)) return false;
    this.applyBlessing(BLESSING_MAP[id]);
    this.fire('onBlessingSelected', id);
    this.afterStep();
    return true;
  }

  private applyBlessing(b: BlessingDef) {
    const r = this.run, w = this.world;
    const first = !(r.stacks[b.id] > 0);
    if (!b.instant) r.stacks[b.id] = (r.stacks[b.id] ?? 0) + 1;
    r.blessingLog.push(b.id);
    const scaleAlive = (pred: (u: Unit) => boolean, m: number) => { for (const u of w.units) if (u.alive && u.side === 0 && u.kind === 'shikigami' && pred(u)) this.scaleHp(u, m); };
    switch (b.id) {
      case 'kiencot': scaleAlive(() => true, 1 + b.val); break;
      case 'congthanh': scaleAlive((u) => cardRoles(getCard(u.srcCard || u.cardId)).includes('siege'), 1 + b.val); break;
      case 'baclinh': scaleAlive((u) => getCard(u.srcCard || u.cardId).cost <= 2, 1 + b.val); break;
      case 'chucphuc': { const k = w.towers(0).find((t) => t.isKing); if (k) k.hp = Math.min(k.maxHp, k.hp + k.maxHp * b.val); break; }
      case 'taithiet': this.rebuildGuard(); break;
      case 'dailinhtt': for (const u of w.units) if (u.alive && u.side === 0 && u.kind === 'totem') u.lifetime *= 1 + b.val; break;
      default: break;
    }
    void first;
  }

  private rebuildGuard() {
    const w = this.world;
    for (const g of TOWER_LAYOUT.guards) {
      if (w.towers(0).some((t) => !t.isKing && Math.abs(t.x - g.x) < 0.01)) continue;
      const t = w.addTower(0, g.x, g.y, false, this.run.towerLv);
      t.hp = t.maxHp * 0.3;
      this.note('Tái Thiết: Đền Phòng Thủ được dựng lại!');
      return;
    }
  }

  /** boss reward: 'heal' | 'legend' | 'awake' (+ the card to awaken) */
  pickBossReward(kind: 'heal' | 'legend' | 'awake', cardId?: string): boolean {
    const r = this.run, w = this.world;
    if (r.pending?.kind !== 'boss') return false;
    if (kind === 'heal') {
      for (const t of w.towers(0)) t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.2);
    } else if (kind === 'legend') {
      const id = r.pending.legend;
      if (!id) return false;
      this.applyBlessing(BLESSING_MAP[id]);
    } else {
      if (!cardId || !r.deck.includes(cardId) || (r.awake[cardId] ?? 0) >= 2) return false;
      r.awake[cardId] = (r.awake[cardId] ?? 0) + 1;
      const def = getCard(cardId);
      for (const u of w.units) {
        if (!u.alive || u.side !== 0 || (u.srcCard || u.cardId) !== cardId) continue;
        if (u.kind === 'shikigami') { this.scaleHp(u, 1.2); u.stats = { ...u.stats, damage: Math.round(u.stats.damage * 1.15) }; }
        else if (u.kind === 'totem') { this.scaleHp(u, 1.2); u.lifetime *= 1.2; }
      }
      void def;
    }
    this.fire('onBossRewardSelected', { kind, cardId });
    this.afterStep();
    return true;
  }

  /** no blessing could be offered: carry on */
  skipEmpty() { if (this.run.pending?.kind === 'blessing' && !this.run.pending.options.length) this.afterStep(); }

  /** the cards that may still be awakened (twice at most per card) */
  awakeable() { return this.run.deck.filter((id) => (this.run.awake[id] ?? 0) < 2); }

  /** Chỉnh Đốn Đội Hình: `after` is the whole new deck (same size). Returns an error text, or '' when applied. */
  confirmDeck(after: string[], levels: Record<string, number>, owns: (id: string) => boolean): string {
    const r = this.run;
    if (r.pending?.kind !== 'deck') return 'Không phải lúc chỉnh đốn.';
    const err = this.checkDeck(after, owns);
    if (err) return err;
    const before = r.deck.slice();
    const out = before.filter((id) => !after.includes(id));
    const inn = after.filter((id) => !before.includes(id));
    const n = out.length;
    // the new card takes exactly the place of the old one in the hand / cycle
    const d = this.world.sides[0].deck;
    out.forEach((oldId, i) => {
      const newId = inn[i];
      const hi = d.hand.indexOf(oldId);
      if (hi >= 0) d.hand[hi] = newId; else { const qi = d.queue.indexOf(oldId); if (qi >= 0) d.queue[qi] = newId; }
    });
    r.deck = after.slice();
    for (const id of after) r.levels[id] = levels[id] ?? r.levels[id] ?? 1;
    Object.assign(this.world.sides[0].levels, r.levels);
    r.changesLeft = Math.max(0, r.changesLeft - n);
    r.history.push({ wave: r.wave - 1, before, after: after.slice(), replaced: n });
    this.fire('onDeckAdjustmentConfirmed', { before, after, n });
    this.afterStep();
    return '';
  }
  skipDeck() {
    if (this.run.pending?.kind !== 'deck') return;
    this.run.history.push({ wave: this.run.wave - 1, before: this.run.deck.slice(), after: this.run.deck.slice(), replaced: 0 });
    this.fire('onDeckAdjustmentConfirmed', { n: 0 });
    this.afterStep();
  }
  /** validation shared by the UI preview and the confirm button */
  checkDeck(after: string[], owns: (id: string) => boolean): string {
    const r = this.run;
    if (after.length !== r.deck.length) return `Bộ bài phải đủ ${r.deck.length} thẻ.`;
    if (new Set(after).size !== after.length) return 'Không được dùng một thẻ hai lần.';
    for (const id of after) { if (!CARD_MAP[id] || !owns(id)) return 'Chỉ dùng thẻ bạn đang sở hữu.'; }
    const n = r.deck.filter((id) => !after.includes(id)).length;
    if (n > r.changesLeft) return `Chỉ được thay tối đa ${r.changesLeft} thẻ.`;
    return '';
  }

  // ------------------------------------------------------------------ pause / end
  setPaused(on: boolean) {
    if (on && this.phase !== 'GAME_OVER' && this.phase !== 'PAUSED' && !this.blocking) { this.prevPhase = this.phase; this.setPhase('PAUSED'); }
    else if (!on && this.phase === 'PAUSED') this.setPhase(this.prevPhase);
  }
  abandon() { this.world.surrender(0); }
  get over() { return this.world.phase === 'ended'; }
  /** the wave the player was in when the run ended (if it ended mid-wave) */
  get failedWave() { return this.run.wave; }

  /** called by the app when the world ended */
  finishRun() {
    this.setPhase('GAME_OVER');
    this.run.stats.elixirSpent = this.world.sides[0].elixirSpent;
    this.fire('onEndlessRunEnded', this.summary());
    setExtraTarget(null);
  }

  summary() {
    const r = this.run;
    return {
      id: r.id, ver: r.ver, seed: r.seed, waves: r.stats.waves, failedWave: r.wave, time: Math.round(r.clearTime), totalTime: Math.round(r.battleTime),
      kingHp: r.clearKingHp, bosses: r.stats.bosses, elites: r.stats.elites, portals: r.stats.portalsDown, stats: r.stats, blessings: { ...r.stacks }, awake: { ...r.awake },
      deckStart: r.deckStart, deckEnd: r.deck, history: r.history, ranked: r.ranked, startedAt: r.startedAt,
    };
  }

  // ------------------------------------------------------------------ save
  private snapshotInto(r: RunState) {
    const w = this.world;
    r.hand = w.sides[0].deck.hand.slice();
    r.queue = w.sides[0].deck.queue.slice();
    r.elixir = w.sides[0].elixir;
    r.towers = w.towers(0).map((t) => ({ x: t.x, y: t.y, king: t.isKing, hp: t.hp, max: t.maxHp, shield: t.shield }));
    r.units = w.units.filter((u) => u.alive && u.side === 0 && u.kind !== 'tower' && !u.clone && u.def && u.spirit <= 0 && u.dormant <= 0)
      .map((u) => ({ id: u.cardId, src: u.srcCard, x: u.x, y: u.y, hp: u.hp, max: u.maxHp, lv: u.level, life: u.kind === 'totem' ? u.lifetime : -1, shield: u.shield }));
    r.rng = this.rng.state;
  }
  private persist() {
    this.run.rng = this.rng.state;
    this.onCheckpoint?.(JSON.parse(JSON.stringify(this.run)) as RunState);
  }
  /** write a checkpoint (state as of now; only call at calm moments) */
  checkpoint() { this.snapshotInto(this.run); this.persist(); }

  get stage() { return { wave: this.run.wave, cleared: this.run.stats.waves }; }
  get towerCount() { return this.world.towers(0).length; }
  /** the HUD wants this every frame */
  get hudCard() { return { enemies: this.enemiesLeft, plan: this.planProgress, wave: this.run.wave, time: this.run.battleTime }; }
  get lastPortalCount_() { return this.lastPortalCount; }
  get hpOfKing() { const k = this.world.towers(0).find((t) => t.isKing); return k ? k.hp / k.maxHp : 0; }
  themeText() {
    const n = this.run.wave;
    return themeNames(this.waveCfg && this.phase === 'WAVE_ACTIVE' ? this.waveCfg.themes : generateWave({ seed: this.run.seed, n }).themes);
  }
  get hpMulNow() { return hpMul(this.run.wave); }
  get atkMulNow() { return atkMul(this.run.wave); }
}
