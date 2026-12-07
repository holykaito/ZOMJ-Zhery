// Battle Arena scene: runs the World simulation on a fixed timestep and renders it.
import { badgesFor, drawBadges, eyeMarks } from './statusBadges';
import { drawDie, drawOniZone, drawHeadIcons, drawHoangStars, drawButterflyBarrier, drawMoth } from './oniVisuals';
import Phaser from 'phaser';
import { World, type MatchResult, type MatchRules } from '../combat/World';
import { AIController } from '../ai/AIController';
import type { Unit } from '../entities/Unit';
import { getCard } from '../data/cards';
import { canDeploy } from '../cards/Deploy';
import { PvpSync, Pvp2Sync, matchLevels, matchLevels2, botStyleOf, type PvpMatch, type Pvp2Match } from '../core/pvp';
import { ARENA, type Difficulty } from '../data/config';
import { SpriteAnimator } from '../animation/SpriteAnimation';
import { animatorConfig } from '../animation/SpriteLibrary';
import { drawArenaFallback, drawArenaLayers } from './ArenaArt';
import { FxLayer } from './FxLayer';
import { BattleHUD } from '../ui/BattleHUD';
import { sx, sy, TILE, ARENA_X, ARENA_Y, SIDE_COLORS, GAME_W, GAME_H, FONT, HUD_Y, ARENA_PX_W, ARENA_BOTTOM, FRAME_X, FRAME_Y, wx, wy, FONT_TITLE, ME, rel, angRel, faceRel, vyRel } from './layout';
import { PAL, rarityTag, infoBox, capsule } from '../ui/hudArt';
import { onBridge } from '../movement/Pathing';
import type { PvpBotStyle } from '../ai/PvpBot';
import type { EndlessController } from '../endless/controller';

export interface BattleConfig {
  playerDeck: string[];
  aiDeck: string[];
  playerLevels: Record<string, number>;
  aiLevels: Record<string, number>;
  /** player's shrine level (player level); omitted = average deck level */
  playerTowerLevel?: number;
  aiTowerLevel?: number;
  seed?: number;
  aiStyle?: PvpBotStyle;
  /** 0..1 PvP bot strength (scales reaction time, gaps and cleverness) */
  aiSkill?: number;
  difficulty: Difficulty;
  /** Thám hiểm region rules */
  rules?: MatchRules;
  /** chapter map theme (1-4); undefined = standard map */
  mapTheme?: number;
  showDamageNumbers: boolean;
  reducedEffects: boolean;
  onEnd: (result: MatchResult, world: World) => void;
  /** Online PvP: both devices run this match in lockstep; side/perspective come from the match */
  pvp?: { match: PvpMatch };
  /** Online 2v2: four players, two per team, shared shrines */
  pvp2?: { match: Pvp2Match };
  /** PvP could not finish (devices out of sync) */
  onAbort?: (reason: string) => void;
  /** Vô Tận Dạ Hành: the run controller owns the world; the AI side is driven by its portals */
  endless?: EndlessController;
  /** Vô Tận: leave the battle and keep the last checkpoint */
  onLeave?: () => void;
}

interface View {
  unit: Unit;
  anim?: SpriteAnimator;
  img?: Phaser.GameObjects.Image;
  flash: number;
  healGlow: number;
  pulse: number;
  dmgAcc: number;
  dmgT: number;
  lastShield?: number;
}

const STEP = 1 / 60;

export class BattleScene extends Phaser.Scene {
  private world!: World;
  private ai!: { update(w: World, dt: number): void };
  private sync?: PvpSync | Pvp2Sync;
  private cfg!: BattleConfig;
  private views = new Map<number, View>();
  private ground!: Phaser.GameObjects.Graphics;
  private overlay!: Phaser.GameObjects.Graphics;
  private zonesG!: Phaser.GameObjects.Graphics;
  private projG!: Phaser.GameObjects.Graphics;
  private fx!: FxLayer;
  private hud!: BattleHUD;
  private acc = 0;
  private paused = false;
  private ended = false;
  private pauseUi?: Phaser.GameObjects.Container;
  private water: Phaser.GameObjects.TileSprite[] = [];
  private motes: { img: Phaser.GameObjects.Image; x: number; y: number; s: number; ph: number }[] = [];
  private petals: { img: Phaser.GameObjects.Image; vx: number; vy: number; rot: number }[] = [];

  constructor() {
    super('Battle');
  }

  init(cfg: BattleConfig) {
    this.cfg = cfg;
    this.views.clear();
    this.acc = 0;
    this.paused = false;
    this.ended = false;
    this.motes = [];
    this.water = [];
    this.petals = [];
    this.pauseUi = undefined;
    this.hpLabels = new Map();
    this.stackLabels = new Map();
    this.lastNow = 0;
  }

  create() {
    this.cameras.main.setBackgroundColor('#140f1c');
    const pv = this.cfg.pvp;
    this.sync = undefined;
    this.events.once('shutdown', () => this.sync?.close(0));
    if (this.cfg.endless) {
      this.world = this.cfg.endless.world;
      this.ai = { update() { /* the portals summon the enemy */ } };
    } else if (this.cfg.pvp2) {
      const m = this.cfg.pvp2.match, lv = matchLevels2(m);
      this.world = new World({
        decks: [m.decks[0], m.decks[2]], levels: [lv[0], lv[2]], seed: m.seed, towerLevels: [m.plv[0], m.plv[2]],
        partner: { decks: [m.decks[1], m.decks[3]], levels: [lv[1], lv[3]], towerLevels: [m.plv[1], m.plv[3]] },
      });
      this.sync = new Pvp2Sync(this.world, m.slot, m.id, m.human, m.human.map((h, i) => (h ? '' : botStyleOf(m, i))));
    } else if (pv) {
      this.world = new World({ decks: pv.match.decks, levels: matchLevels(pv.match), seed: pv.match.seed, towerLevels: pv.match.plv });
      this.sync = new PvpSync(this.world, pv.match.side, pv.match.id);
    } else {
      this.world = new World({ decks: [this.cfg.playerDeck, this.cfg.aiDeck], levels: [this.cfg.playerLevels, this.cfg.aiLevels], seed: this.cfg.seed, rules: this.cfg.rules, towerLevels: [this.cfg.playerTowerLevel, this.cfg.aiTowerLevel] });
      this.ai = new AIController(1, this.cfg.difficulty, () => this.world.rng.next(), this.cfg.aiStyle, this.cfg.aiSkill);
    }

    const th = this.cfg.mapTheme ?? 0;
    const aKey = th ? `arena_t${th}` : 'arena', aTop = th ? `arena_top_t${th}` : 'arena_top';
    if (!this.textures.exists(aKey)) {
      const layers = drawArenaLayers(this, th);
      this.textures.addCanvas(aKey, layers?.base ?? drawArenaFallback());
      if (layers) this.textures.addCanvas(aTop, layers.top);
    }
    this.add.image(ARENA_X - FRAME_X * TILE, ARENA_Y - FRAME_Y * TILE, aKey).setOrigin(0, 0).setDepth(0);
    const wKey = th && this.textures.exists(`map_water_t${th}`) ? `map_water_t${th}` : 'map_water';
    if (this.textures.exists(wKey)) {
      // flowing water: two copies of the river texture drifting at different speeds
      const ry = sy(ARENA.riverTop), rh = (ARENA.riverBottom - ARENA.riverTop) * TILE;
      this.water = [
        this.add.tileSprite(ARENA_X - FRAME_X * TILE, ry, ARENA_PX_W + FRAME_X * 2 * TILE, rh, wKey).setOrigin(0, 0).setDepth(0.2),
        this.add.tileSprite(ARENA_X - FRAME_X * TILE, ry, ARENA_PX_W + FRAME_X * 2 * TILE, rh, wKey).setOrigin(0, 0).setDepth(0.3).setAlpha(0.35).setBlendMode(Phaser.BlendModes.SCREEN).setFlipY(true),
      ];
    }
    if (this.textures.exists(aTop)) this.add.image(ARENA_X - FRAME_X * TILE, ARENA_Y - FRAME_Y * TILE, aTop).setOrigin(0, 0).setDepth(0.5);
    this.ground = this.add.graphics().setDepth(2);
    this.zonesG = this.add.graphics().setDepth(4);
    this.overlay = this.add.graphics().setDepth(7000);
    this.projG = this.add.graphics().setDepth(4500);
    this.fx = new FxLayer(this);
    this.fx.reduced = this.cfg.reducedEffects;
    this.makeAmbient();

    this.hud = new BattleHUD(this, this.world, (slot, x, y) => this.playMine(slot, x, y), () => this.togglePause());
    for (const u of this.world.units) this.addView(u);
    this.drainEvents();

  }

  // ------------------------------------------------------------------ ambient
  private makeAmbient() {
    const n = this.cfg.reducedEffects ? 6 : 16;
    for (let i = 0; i < n; i++) {
      const img = this.add.image(0, 0, 'glow').setDepth(1).setBlendMode(Phaser.BlendModes.ADD).setScale(0.35 + Math.random() * 0.3).setAlpha(0.7);
      this.motes.push({ img, x: Math.random() * ARENA.width, y: ARENA.riverTop + 0.3 + Math.random() * (ARENA.riverBottom - ARENA.riverTop - 0.6), s: 0.3 + Math.random() * 0.5, ph: Math.random() * 6 });
    }
    const pn = this.cfg.reducedEffects ? 3 : 8;
    for (let i = 0; i < pn; i++) {
      const img = this.add.image(ARENA_X + Math.random() * ARENA_PX_W, ARENA_Y + Math.random() * (ARENA_BOTTOM - ARENA_Y), 'petal').setDepth(6500).setAlpha(0.8);
      this.petals.push({ img, vx: 10 + Math.random() * 14, vy: 14 + Math.random() * 12, rot: Math.random() * 2 });
    }
  }

  private updateAmbient(dt: number) {
    const t = this.time.now / 1000;
    if (this.water.length) {
      this.water[0].tilePositionX += 9 * dt;
      this.water[0].tilePositionY = Math.sin(t * 0.8) * 2;
      this.water[1].tilePositionX -= 15 * dt;
      this.water[1].setAlpha(0.28 + Math.sin(t * 1.7) * 0.1);
    }
    for (const m of this.motes) {
      m.x += m.s * dt;
      if (m.x > ARENA.width) m.x = 0;
      m.img.setPosition(sx(m.x), sy(m.y + Math.sin(t * 2 + m.ph) * 0.2));
      m.img.setAlpha(0.45 + Math.sin(t * 3 + m.ph) * 0.25);
    }
    for (const p of this.petals) {
      p.img.x += p.vx * dt;
      p.img.y += p.vy * dt;
      p.img.rotation += p.rot * dt;
      if (p.img.y > ARENA_BOTTOM || p.img.x > ARENA_X + ARENA_PX_W) {
        p.img.x = ARENA_X + Math.random() * ARENA_PX_W * 0.6;
        p.img.y = ARENA_Y;
      }
    }
  }

  // ------------------------------------------------------------------ views
  /** Ground auras and markers drawn per unit (all code-drawn). */
  /** Ngủ: drifting 'z z z' over a sleeping unit or shrine. */
  private zzz(o: Phaser.GameObjects.Graphics, x: number, y: number, t: number, seed: number) {
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.6 + i / 3 + seed * 0.13) % 1;
      const s = 3 + i * 1.2 + k * 2;
      const zx = x + 6 + k * 10 + i * 3, zy = y - 6 - k * 18 - i * 4;
      o.lineStyle(1.8, 0xe8e0ff, 1 - k);
      o.beginPath();
      o.moveTo(zx - s, zy - s);
      o.lineTo(zx + s, zy - s);
      o.lineTo(zx - s, zy + s);
      o.lineTo(zx + s, zy + s);
      o.strokePath();
    }
  }

  /** A small red oni (hannya) mask: horns, white fangs, angry gold eyes. s = scale (1 = ~16px wide). */
  private oniMask(gr: Phaser.GameObjects.Graphics, x: number, y: number, s: number, alpha = 1, rot = 0) {
    const c = Math.cos(rot), sn = Math.sin(rot);
    const P = (fx: number, fy: number) => new Phaser.Math.Vector2(x + (fx * c - fy * sn) * s, y + (fx * sn + fy * c) * s);
    // horns
    gr.fillStyle(0xf4ecd8, alpha).fillPoints([P(-5, -5), P(-9, -13), P(-3, -7)], true).fillPoints([P(5, -5), P(9, -13), P(3, -7)], true);
    // face
    gr.fillStyle(0xc8202a, alpha).fillPoints([P(-7, -6), P(7, -6), P(8, 1), P(5, 8), P(0, 10), P(-5, 8), P(-8, 1)], true);
    gr.lineStyle(1.2 * s, 0x3a0a10, alpha).strokePoints([P(-7, -6), P(7, -6), P(8, 1), P(5, 8), P(0, 10), P(-5, 8), P(-8, 1)], true);
    // angry brows + gold eyes
    gr.lineStyle(1.6 * s, 0x1a0508, alpha).lineBetween(P(-6, -4).x, P(-6, -4).y, P(-1.5, -1.5).x, P(-1.5, -1.5).y).lineBetween(P(6, -4).x, P(6, -4).y, P(1.5, -1.5).x, P(1.5, -1.5).y);
    gr.fillStyle(0xffd34d, alpha).fillPoints([P(-5.5, -1.5), P(-1.5, -0.5), P(-4, 1)], true).fillPoints([P(5.5, -1.5), P(1.5, -0.5), P(4, 1)], true);
    // mouth with fangs
    gr.fillStyle(0x1a0508, alpha).fillPoints([P(-4.5, 4), P(4.5, 4), P(3, 7), P(-3, 7)], true);
    gr.fillStyle(0xffffff, alpha).fillPoints([P(-3.5, 4), P(-2.2, 4), P(-2.9, 6.5)], true).fillPoints([P(3.5, 4), P(2.2, 4), P(2.9, 6.5)], true);
  }

  /** A cherry petal: a small teardrop with a notch, pointing along `rot`. */
  private drawPetal(gr: Phaser.GameObjects.Graphics, x: number, y: number, len: number, rot: number, color: number, alpha = 0.95) {
    const c = Math.cos(rot), s2 = Math.sin(rot);
    const P = (a: number, b: number) => ({ x: x + a * c - b * s2, y: y + a * s2 + b * c });
    const L = len, W = len * 0.42;
    gr.fillStyle(color, alpha).fillPoints([P(-L * 0.5, 0), P(-L * 0.15, -W), P(L * 0.3, -W * 0.8), P(L * 0.5, -W * 0.25), P(L * 0.36, 0), P(L * 0.5, W * 0.25), P(L * 0.3, W * 0.8), P(-L * 0.15, W)], true);
    gr.fillStyle(0xff7aa8, alpha * 0.55).fillPoints([P(-L * 0.5, 0), P(-L * 0.1, -W * 0.35), P(L * 0.12, 0), P(-L * 0.1, W * 0.35)], true);
  }

  /** Overlays for the batch-3 cards: shields, poison feathers, Huân's bond, Anh Hoa's heal stream, dash trail. */
  private drawNewCardFx(g: Phaser.GameObjects.Graphics, o: Phaser.GameObjects.Graphics, u: Unit, px: number, py: number, lift: number, bodyH: number, t: number) {
    const cy = py - lift - bodyH * 0.45;
    if (u.asleep) this.zzz(o, px, cy - bodyH * 0.6, t, u.id);
    const pb = u.skill('petal_bloom');
    if (pb?.mem.petals) {
      // Anh Hoa Yêu: petals drift lazily anywhere inside her attack range (no fixed orbit)
      const R = u.stats.range * TILE * 0.95;
      for (let i = 0; i < pb.mem.petals; i++) {
        const an = i * 2.4 + t * 1.9 + Math.sin(t * 1.3 + i * 1.7) * 1.2;
        const rr = R * (0.35 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.1 + i * 2.3)));
        const qx = px + Math.cos(an) * rr, qy = cy + Math.sin(an) * rr + Math.sin(t * 4 + i) * 4;
        const rot = t * 4.5 + i;
        const layer = qy > py - 10 ? o : g;
        this.drawPetal(layer, qx, qy, 6.5, rot, i % 3 ? 0xffb7d5 : 0xfff0f6);
      }
    }
    const rs = u.skill('ram_state');
    if (rs?.mem.on) {
      // Tiểu Lộc Nam ramming: bright warm glow around the body and speed streaks behind
      const pulse = 0.5 + 0.5 * Math.sin(t * 14);
      g.fillStyle(0xffd070, 0.3 + pulse * 0.15).fillEllipse(px, py - 2, u.radius * TILE * 3.4, u.radius * TILE * 1.4);
      o.fillStyle(0xfff2c8, 0.22 + pulse * 0.12).fillEllipse(px, cy, u.radius * TILE * 2.6, bodyH * 1.0);
      o.lineStyle(2, 0xffe9a0, 0.7);
      const bx = -Math.cos(((90 - faceRel(u.facing) * 45) * Math.PI) / 180), by = -Math.sin(((90 - faceRel(u.facing) * 45) * Math.PI) / 180) * 0.6;
      for (let i = -1; i <= 1; i++) o.lineBetween(px + bx * 10 + i * 5, cy + by * 10 + i * 6, px + bx * 26 + i * 5, cy + by * 26 + i * 6);
    }
    const sl = u.skill('serpent_lord');
    const empNow = !!sl && sl.mem.emp > this.world.time;
    if (sl && (sl.mem.snakes || empNow)) {
      const n = (sl.mem.snakes as number) || 0;
      if (empNow) {
        // empowered: a slowly turning purple magic circle on the ground
        const rx = u.radius * TILE * 3.2, ry = rx * 0.42, rot = t * 0.8;
        g.fillStyle(0x6a1aa8, 0.28).fillEllipse(px, py, rx * 2, ry * 2);
        g.lineStyle(2.5, 0xb04aff, 0.85).strokeEllipse(px, py, rx * 2, ry * 2);
        g.lineStyle(1.5, 0xe0a0ff, 0.7).strokeEllipse(px, py, rx * 1.35, ry * 1.35);
        for (let i = 0; i < 6; i++) {
          const an = rot + (i / 6) * Math.PI * 2, rr = rx * 0.68;
          g.fillStyle(0xe0a0ff, 0.85).fillCircle(px + Math.cos(an) * rr, py + Math.sin(an) * rr * 0.42 * 2 * 0.5 * 1.0, 2.2);
        }
        const tri3 = (r: number, off: number) => { for (let i = 0; i < 3; i++) { const a1 = rot * 1.5 + off + (i / 3) * Math.PI * 2, a2 = rot * 1.5 + off + ((i + 1) / 3) * Math.PI * 2; g.lineStyle(1.5, 0xc070ff, 0.7).lineBetween(px + Math.cos(a1) * r, py + Math.sin(a1) * r * 0.42, px + Math.cos(a2) * r, py + Math.sin(a2) * r * 0.42); } };
        tri3(rx * 0.95, 0); tri3(rx * 0.95, Math.PI);
      }
      // ATK buff: one snake head circling per Xà Ma
      for (let i = 0; i < Math.min(8, n); i++) {
        const an = t * 2.2 + (i / Math.max(1, n)) * Math.PI * 2, rr = u.radius * TILE * 2.2;
        const qx = px + Math.cos(an) * rr, qy = cy + Math.sin(an) * rr * 0.45 - 4;
        const layer = Math.sin(an) > 0 ? o : g;
        const dir = an + Math.PI / 2, cdx = Math.cos(dir), cdy = Math.sin(dir) * 0.5;
        layer.lineStyle(4, 0x7a3aa8, 0.8).lineBetween(qx - cdx * 9, qy - cdy * 9, qx, qy); // neck trail
        layer.fillStyle(0x8a3ac8, 1).fillEllipse(qx, qy, 11, 8);
        layer.fillTriangle(qx - cdy * 6, qy + cdx * 3, qx + cdx * 8, qy + cdy * 8, qx + cdy * 6, qy - cdx * 3);
        layer.fillStyle(0xffe35a, 1).fillCircle(qx + cdx * 2 - cdy * 2, qy - 2, 1.5).fillCircle(qx + cdx * 2 + cdy * 2, qy - 2, 1.5);
        layer.lineStyle(1.2, 0xff4a6a, 1).lineBetween(qx + cdx * 5, qy + cdy * 5, qx + cdx * 10, qy + cdy * 10);
      }
    }
    const ls = u.skill('last_stand');
    if (ls?.mem.until !== undefined && this.world.time < ls.mem.until) {
      // Hắc Đồng Tử hanging on at 1 HP: dark red flare
      o.lineStyle(2.5, 0xff2a4a, 0.6 + Math.sin(t * 14) * 0.3).strokeEllipse(px, cy, u.radius * TILE * 2.6, u.radius * TILE * 3.2);
      g.fillStyle(0x6a0a1a, 0.35).fillEllipse(px, py, u.radius * TILE * 3, u.radius * TILE * 1.2);
    }
    if (u.mapleUntil > this.world.time) {
      // red maple leaf pinned on the unit
      const lx = px + u.radius * TILE * 0.7, ly = cy - 4;
      o.fillStyle(0xe0402a, 1).fillTriangle(lx, ly - 6, lx - 5, ly + 3, lx + 5, ly + 3);
      o.fillStyle(0xe0402a, 1).fillTriangle(lx - 6, ly - 2, lx, ly + 4, lx - 2, ly - 5).fillTriangle(lx + 6, ly - 2, lx, ly + 4, lx + 2, ly - 5);
      o.lineStyle(1, 0x7a1a0a, 1).lineBetween(lx, ly + 3, lx, ly + 7);
    }
    const moons = u.skill('moon_orbs');
    if (moons?.mem.orbs) {
      for (let i = 0; i < moons.mem.orbs; i++) {
        const an = t * 2.5 + (i / moons.mem.orbs) * Math.PI * 2;
        const qx = px + Math.cos(an) * u.radius * TILE * 1.6, qy = cy + Math.sin(an) * u.radius * TILE * 0.6;
        const layer = Math.sin(an) > 0 ? o : g;
        layer.fillStyle(0xc8d8ff, 0.4).fillCircle(qx, qy, 7);
        layer.fillStyle(0xf4f8ff, 1).fillCircle(qx, qy, 3.5);
      }
    }
    const tails = u.skill('peacock_tails');
    if (tails?.mem.tails) {
      // tail feathers fanning out behind the peacock king, one per stack
      const n = tails.mem.tails, max = tails.params.stacks;
      for (let i = 0; i < n; i++) {
        const an = -Math.PI / 2 + ((i - (max - 1) / 2) / max) * 2.2;
        const L = 20 + (n >= max - 1 ? 4 : 0);
        const ex = px + Math.cos(an) * L, ey = cy - 4 + Math.sin(an) * L;
        g.lineStyle(1.5, 0x1a5a4a, 1).lineBetween(px, cy - 4, ex, ey);
        g.fillStyle(0x2aa88a, 1).fillEllipse(ex, ey, 9, 11);
        g.fillStyle(0x1a3aa8, 1).fillCircle(ex, ey, 3);
        g.fillStyle(0xffd34d, 1).fillCircle(ex, ey, 1.2);
      }
    }
    if (u.poisonStacks > 0 && this.world.time - u.poisonAt < 6) {
      for (let i = 0; i < u.poisonStacks; i++) {
        const an = t * 3 + (i / u.poisonStacks) * Math.PI * 2;
        const qx = px + Math.cos(an) * u.radius * TILE * 1.4, qy = cy + Math.sin(an) * u.radius * TILE * 0.5;
        const layer = Math.sin(an) > 0 ? o : g;
        layer.lineStyle(1.2, 0x2a3a1a, 1).lineBetween(qx - Math.sin(an) * 5, qy - 3, qx + Math.sin(an) * 5, qy + 3);
        layer.fillStyle(0x8ad13a, 1).fillEllipse(qx, qy, 6, 3);
      }
    }
    const bond = u.skill('deathless');
    if (bond?.mem.ward) {
      const w = this.world.getUnit(bond.mem.ward);
      if (w && w.alive) {
        {
          // small laurel wreath around the protected unit
          const wx2 = sx(w.x), wy2 = sy(w.y), near2 = Math.hypot(w.x - u.x, w.y - u.y) <= bond.params.radius + u.radius;
          const lr = w.radius * TILE * 1.05, ly0 = wy2 - 3, al = near2 ? 0.95 : 0.4;
          for (let i = 0; i < 12; i++) {
            const an = (i / 12) * Math.PI * 2;
            const lx = wx2 + Math.cos(an) * lr, ly = ly0 + Math.sin(an) * lr * 0.45;
            const layer = Math.sin(an) > 0 ? o : g;
            const rot = an + Math.PI / 2 + (i % 2 ? 0.5 : -0.5);
            layer.fillStyle(i % 2 ? 0x7fbf4a : 0x9fd35e, al).fillPoints(rectPts(lx, ly, 3.4, 1.5, rot), true);
          }
          for (let i = 0; i < 4; i++) {
            const an = (i / 4) * Math.PI * 2 + 0.4;
            (Math.sin(an) > 0 ? o : g).fillStyle(0xf2c14e, al).fillCircle(wx2 + Math.cos(an) * lr, ly0 + Math.sin(an) * lr * 0.45, 1.5);
          }
        }
        g.lineStyle(1, 0xc08aff, 0.25).strokeEllipse(px, py, (bond.params.radius + u.radius) * TILE * 2, (bond.params.radius + u.radius) * TILE * 1.2);
      }
    }
    const hs = u.skill('heal_stream');
    if (hs?.mem.ally) {
      const a = this.world.getUnit(hs.mem.ally);
      if (a && a.alive && a.hp < a.maxHp) {
        const ax = sx(a.x), ay = sy(a.y) - 16;
        o.lineStyle(3, 0xffb7d5, 0.35).lineBetween(px, py - 18, ax, ay);
        for (let i = 0; i < 4; i++) {
          const k = (t * 1.2 + i / 4) % 1;
          o.fillStyle(0xffd6ea, 0.95).fillEllipse(px + (ax - px) * k, py - 18 + (ay - py + 18) * k + Math.sin(k * 9 + t * 4) * 3, 5, 3);
        }
      }
    }
    if (u.silenced > 0) {
      // Bát Nhã: an oni mask floats over the head while passives are locked
      const ly = cy - bodyH * 0.4 - 24 + Math.sin(t * 3 + u.id) * 1.5;
      o.fillStyle(0x6a0a1a, 0.3).fillCircle(px, ly, 12);
      this.oniMask(o, px, ly, 1.05, 0.95);
    }
    const grove = u.skill('bamboo_grove');
    if (grove && u.silenced <= 0) {
      // Huy Dạ Cơ: soft moonlit glade on the ground, ringed by drifting bamboo leaves
      const R = grove.params.radius * TILE;
      const breathe = 0.5 + 0.5 * Math.sin(t * 1.6 + u.id);
      g.fillStyle(0x7fe0c0, 0.07 + 0.03 * breathe).fillCircle(px, py, R);
      g.fillStyle(0xc8ffe8, 0.05).fillCircle(px, py, R * 0.6);
      g.lineStyle(2, 0xa8ffd8, 0.35 + 0.15 * breathe).strokeCircle(px, py, R);
      g.lineStyle(1, 0xe0fff0, 0.25).strokeCircle(px, py, R - 5);
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * Math.PI * 2 + t * 0.25;
        const lx = px + Math.cos(an) * (R - 2), ly = py + Math.sin(an) * (R - 2) - 2 + Math.sin(t * 2 + i) * 1.5;
        this.bambooLeaf(i % 2 ? o : g, lx, ly, an + Math.PI / 2 + Math.sin(t * 1.5 + i) * 0.3, 12, i % 3 === 0 ? 0x9ee8b8 : 0x6fcf98);
      }
      for (let i = 0; i < 5; i++) {
        const k = (t * 0.35 + i / 5) % 1;
        const an = i * 2.4 + u.id;
        o.fillStyle(0xe0fff0, 0.5 * (1 - k)).fillCircle(px + Math.cos(an) * R * 0.55, py + Math.sin(an) * R * 0.55 - k * 26, 1.8);
      }
    }
    const dash = u.skill('dash');
    if (dash?.mem.dashing) {
      for (let i = 1; i <= 3; i++) o.fillStyle(0x9be07a, 0.3 / i).fillEllipse(px - u.vx * 0 - (sx(u.x) - sx(dash.mem.sx)) * i * 0.12, py - 14 - (sy(u.y) - sy(dash.mem.sy)) * i * 0.12, 18, 24);
    }
  }

  /** A single bamboo leaf (long pointed blade with a light midrib). */
  private bambooLeaf(g: Phaser.GameObjects.Graphics, x: number, y: number, rot: number, len: number, col: number) {
    const c = Math.cos(rot), s2 = Math.sin(rot);
    const P = (a: number, b: number) => new Phaser.Math.Vector2(x + a * c - b * s2, y + a * s2 + b * c);
    const pts = [P(-len, 0), P(-len * 0.3, -len * 0.28), P(len * 0.45, -len * 0.2), P(len, 0), P(len * 0.45, len * 0.2), P(-len * 0.3, len * 0.28)];
    g.fillStyle(0x22120f, 0.5).fillPoints(pts.map((p) => new Phaser.Math.Vector2(p.x, p.y + 1)), true);
    g.fillStyle(col, 0.9).fillPoints(pts, true);
    const a = P(-len * 0.8, 0), b = P(len * 0.8, 0);
    g.lineStyle(1, 0xeafff2, 0.7).lineBetween(a.x, a.y, b.x, b.y);
  }

  /** Light ripples around a unit wading or swimming in the river (not on a bridge). */
  private waterRipple(g: Phaser.GameObjects.Graphics, u: Unit, px: number, py: number, t: number) {
    const base = u.radius * TILE;
    for (let i = 0; i < 2; i++) {
      const k = (t * (u.moving ? 1.3 : 0.7) + i * 0.5 + u.id * 0.37) % 1;
      const rw = base * (1.2 + k * 1.4), rh = rw * 0.38;
      g.lineStyle(2, 0xf2fdff, 0.85 * (1 - k)).strokeEllipse(px, py, rw * 2, rh * 2);
    }
    g.fillStyle(0xdff8ff, 0.3).fillEllipse(px, py, base * 2.4, base * 0.8);
    if (u.moving) {
      const sp = Math.hypot(u.vx, u.vy) || 1;
      const dx = -u.vx / sp, dy = -u.vy / sp;
      for (let i = 1; i <= 3; i++) g.fillStyle(0xffffff, 0.22 / i).fillEllipse(px + dx * base * i * 0.9, py + dy * base * i * 0.5, base * (1.1 - i * 0.2), base * 0.35);
    }
  }

  /** Biến hình: a small white rabbit hopping in place of the unit. */
  private drawRabbit(o: Phaser.GameObjects.Graphics, px: number, py: number, t: number, u: Unit) {
    const hop = Math.abs(Math.sin(t * 9 + u.id)) * (u.moving ? 6 : 2);
    const y = py - 8 - hop;
    o.fillStyle(0x000000, 0.2).fillEllipse(px, py, 18, 6);
    o.fillStyle(0xf8f6ff, 1).fillEllipse(px, y, 18, 14);
    o.fillStyle(0xf8f6ff, 1).fillCircle(px + 6, y - 7, 6);
    o.fillStyle(0xf8f6ff, 1).fillEllipse(px + 4, y - 17, 4, 11).fillEllipse(px + 9, y - 16, 4, 11);
    o.fillStyle(0xffb8d8, 1).fillEllipse(px + 4, y - 17, 1.8, 7).fillEllipse(px + 9, y - 16, 1.8, 7);
    o.fillStyle(0x2a1a33, 1).fillCircle(px + 8, y - 8, 1.3);
    o.fillStyle(0xffffff, 1).fillCircle(px - 9, y + 1, 3.5);
    o.lineStyle(1.5, SIDE_COLORS[rel(u.side)], 0.9).strokeEllipse(px, py, 22, 8);
  }

  /** Tiểu Tùng Hoàn's morph: a wobbling pine cone. */
  private drawPineCone(o: Phaser.GameObjects.Graphics, px: number, py: number, t: number, u: Unit) {
    const wob = Math.sin(t * 8 + u.id) * 1.5, y = py - 10;
    o.fillStyle(0x000000, 0.2).fillEllipse(px, py, 18, 6);
    o.fillStyle(0x6a4424, 1).fillEllipse(px + wob, y, 16, 22);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
      const sx0 = px + wob + (c - 1) * 5 + (r % 2 ? 2.5 : 0), sy0 = y - 8 + r * 5;
      o.fillStyle(r % 2 ? 0xa8743a : 0x8a5a2a, 1).fillEllipse(sx0, sy0, 7, 5);
      o.lineStyle(1, 0x3a2410, 0.8).strokeEllipse(sx0, sy0, 7, 5);
    }
    o.fillStyle(0x4a8a3a, 1).fillTriangle(px + wob - 2, y - 11, px + wob + 5, y - 17, px + wob + 1, y - 9);
    o.lineStyle(1.5, SIDE_COLORS[rel(u.side)], 0.9).strokeEllipse(px, py, 22, 8);
  }

  /** Diêm Ma's curse: the victim becomes a little steamed bun imp. */
  private drawBun(o: Phaser.GameObjects.Graphics, px: number, py: number, t: number, u: Unit) {
    const wob = Math.sin(t * 9 + u.id) * 1.5, y = py - 9;
    o.fillStyle(0x000000, 0.2).fillEllipse(px, py, 20, 6);
    o.fillStyle(0xfff3dc, 1).fillEllipse(px + wob, y, 20, 16);
    o.lineStyle(1, 0xd8b88a, 0.9).strokeEllipse(px + wob, y, 20, 16);
    o.fillStyle(0xe8c8a0, 1).fillCircle(px + wob, y - 8, 2);
    o.fillStyle(0x6a1a6a, 1).fillTriangle(px + wob - 6, y - 7, px + wob - 3, y - 14, px + wob - 1, y - 7).fillTriangle(px + wob + 1, y - 7, px + wob + 3, y - 14, px + wob + 6, y - 7);
    o.fillStyle(0x201020, 1).fillCircle(px + wob - 3, y - 1, 1.4).fillCircle(px + wob + 3, y - 1, 1.4);
    o.lineStyle(1.5, SIDE_COLORS[rel(u.side)], 0.9).strokeEllipse(px, py, 24, 8);
  }

  /** Marks left by the batch-5 spells: blessing feathers, red curse rune, weaken ray glow. */
  private drawSpellMarks(g: Phaser.GameObjects.Graphics, o: Phaser.GameObjects.Graphics, u: Unit, px: number, py: number, t: number) {
    let mend = 0, vuln = false, weak = false;
    for (const s of u.statuses) {
      if (s.type === 'mend') mend = s.value;
      else if (s.type === 'vuln') vuln = true;
      else if (s.type === 'weaken') weak = true;
    }
    if (u.chaos) {
      // Hỗn loạn: purple swirl above the head
      for (let i = 0; i < 3; i++) {
        const an = t * 5 + (i * Math.PI * 2) / 3, hy = py - u.radius * TILE * 3.2;
        o.fillStyle(0xd04aff, 0.95).fillCircle(px + Math.cos(an) * 8, hy + Math.sin(an) * 3, 2.4);
      }
      o.lineStyle(1.5, 0xf0a8ff, 0.8).strokeEllipse(px, py - u.radius * TILE * 3.2, 20, 7);
    }
    if (u.statuses.some((s) => s.key === 'troi')) {
      // Trói: blue chain links wrapped around the body
      const rx = Math.max(10, u.radius * TILE * 1.5);
      for (let i = 0; i < 10; i++) {
        const an = (i / 10) * Math.PI * 2 + t * 0.6, cx = px + Math.cos(an) * rx, cy = py - 8 + Math.sin(an) * rx * 0.45 - (i % 3) * 3;
        (Math.sin(an) > 0 ? o : g).lineStyle(2, i % 2 ? 0x9fd8ff : 0x3a78d8, 0.95).strokeEllipse(cx, cy, 7, 4);
      }
    }
    if (u.statuses.some((s) => s.type === 'poison')) {
      // Độc: rising green bubbles
      for (let i = 0; i < 3; i++) {
        const k = (t * 0.9 + i / 3) % 1;
        o.fillStyle(0x7ad43a, 0.85 * (1 - k)).fillCircle(px + Math.sin(i * 2.1 + t) * 7, py - 6 - k * u.radius * TILE * 3, 2.2);
      }
    }
    if (mend > 0) {
      // golden phoenix feathers circling the feet, one per charge
      for (let i = 0; i < mend; i++) {
        const an = t * 2 + (i * Math.PI * 2) / Math.max(1, mend);
        const fx = px + Math.cos(an) * u.radius * TILE * 1.6, fy = py - 4 + Math.sin(an) * u.radius * TILE * 0.7;
        (Math.sin(an) > 0 ? o : g).fillStyle(0x9fdcff, 0.95).fillEllipse(fx, fy, 3.5, 8);
      }
    }
    if (vuln) {
      // red curse mark over the head (no ring under the feet)
      const hy = py - (u.kind === 'tower' ? (u.isKing ? 110 : 92) : u.flying ? 76 : 58);
      o.fillStyle(0xe0202a, 0.9).fillTriangle(px - 4, hy, px + 4, hy, px, hy + 7).fillTriangle(px - 4, hy - 1, px + 4, hy - 1, px, hy - 8);
    }
    if (weak) {
      // pale-gold drooping glow and a down arrow over the head
      const hy = py - (u.flying ? 70 : 52);
      o.fillStyle(0xfff2b0, 0.85).fillTriangle(px - 5, hy - 4, px + 5, hy - 4, px, hy + 3);
      o.fillStyle(0x3a6ad8, 0.85).fillRect(px - 1.5, hy - 11, 3, 7);
    }
  }

  private drawUnitAuras(g: Phaser.GameObjects.Graphics, o: Phaser.GameObjects.Graphics, u: Unit, px: number, py: number, t: number) {
    const now = this.world.time;
    this.drawSpellMarks(g, o, u, px, py, t);
    // Hồ Hỏa: ring of violet-pink fox fire burning around it
    const fa = u.skill('fire_aura');
    if (fa) {
      const R = fa.params.radius * TILE;
      g.fillStyle(0xc040a0, 0.16).fillEllipse(px, py, R * 2, R * 2);
      g.lineStyle(1.5, 0xff8ad8, 0.5).strokeEllipse(px, py, R * 2, R * 2);
      for (let i = 0; i < 14; i++) {
        const an = (i / 14) * Math.PI * 2 + t * 0.8;
        const fx = px + Math.cos(an) * R * (0.85 + 0.1 * Math.sin(t * 3 + i)), fy = py + Math.sin(an) * R;
        const hh = 18 + Math.sin(t * 9 + i * 1.7) * 6;
        const layer = Math.sin(an) > 0 ? o : g;
        layer.fillStyle(0xb02aa0, 0.35).fillEllipse(fx, fy - hh * 0.45, 14, hh * 1.1);
        layer.fillStyle(0xff6ad0, 0.8).fillEllipse(fx, fy - hh * 0.5, 9, hh);
        layer.fillStyle(0xffe0f4, 0.9).fillEllipse(fx, fy - hh * 0.35, 4, hh * 0.5);
      }
    }
    // Đại Thiên Cẩu: wind swirling around it while the guard is up
    const wg = u.skill('wind_guard');
    if (wg && !wg.mem.broke && !u.deploying) {
      const cy = py - (u.flying ? 34 : 16), R = Math.max(15, u.radius * TILE * 1.0);
      for (let i = 0; i < 2; i++) {
        const a0 = t * 3 + i * Math.PI, lift = Math.sin(t * 1.7 + i * 2) * 4;
        // a thin curl with a fading tail
        for (let j = 0; j < 5; j++) {
          const layer = Math.sin(a0 + j * 0.2) > 0 ? o : g;
          layer.lineStyle(1.3, 0xf2fbff, 0.7 * ((j + 1) / 5)).beginPath();
          layer.arc(px, cy + lift, R, a0 + j * 0.2, a0 + (j + 1) * 0.2 + 0.02);
          layer.strokePath();
        }
      }
    }
    // Thế Hồn: pale soul circle over the protected area
    const ss = u.skill('soul_share');
    if (ss) {
      const R = (ss.params.radius) * TILE;
      g.fillStyle(0x9fd0ff, 0.06).fillEllipse(px, py, R * 2, R * 2);
      g.lineStyle(1.5, 0xbfe0ff, 0.45).strokeEllipse(px, py, R * 2 * (1 + Math.sin(t * 2) * 0.01), R * 2);
      for (let i = 0; i < 6; i++) {
        const an = t * 0.6 + i * 1.047;
        g.fillStyle(0xd8ecff, 0.6).fillCircle(px + Math.cos(an) * R * 0.95, py + Math.sin(an) * R, 2.2);
      }
    }
    // Sơn Thố: soft buff circle
    const aura = u.skill('aura_buff');
    if (aura) {
      const rr = aura.params.radius * TILE * (1 + Math.sin(t * 2) * 0.03);
      g.fillStyle(0xffd0e0, 0.08).fillEllipse(px, py, rr * 2, rr * 2);
      g.lineStyle(1.5, 0xffe0ec, 0.3).strokeEllipse(px, py, rr * 2, rr * 2);
    }
    // Thanh Hằng Đăng: pale-blue lantern light over its attack range
    const lan = u.skill('lantern');
    if (lan) {
      const rr = (lan.params.radius + u.radius) * TILE;
      for (let i = 3; i >= 1; i--) g.fillStyle(0xbfe8ff, 0.09).fillCircle(px, py, rr * (i / 3) * (1 + Math.sin(t * 3 + i) * 0.02));
      g.lineStyle(1.5, 0xd8f2ff, 0.35).strokeCircle(px, py, rr);
    }
    // Bỉ Ngạn Hoa: field of spider lilies that keep sprouting and withering
    if (u.skill('flower_field')) {
      const R = u.stats.aoeRadius * TILE;
      g.fillStyle(0x7a0a1a, 0.1).fillCircle(px, py, R);
      for (let i = 0; i < 30; i++) {
        const h1 = Math.sin(u.id * 31 + i * 12.9898) * 43758.5453, h2 = Math.sin(u.id * 17 + i * 78.233) * 12543.21;
        const fr = h1 - Math.floor(h1), fa = h2 - Math.floor(h2);
        const rr = Math.sqrt(fr) * R * 0.92, an = fa * Math.PI * 2;
        const fx = px + Math.cos(an) * rr, fy = py + Math.sin(an) * rr * 0.9;
        const grow = Math.sin(t * 1.3 + i * 2.1);
        if (grow <= 0) continue;
        const sz = 10 * grow, stem = 10 * grow;
        g.lineStyle(1.2, 0x2f6a2a, 0.9).lineBetween(fx, fy, fx, fy - stem);
        const cx = fx, cy = fy - stem;
        for (let p = 0; p < 6; p++) {
          const pa = -Math.PI / 2 + (p - 2.5) * 0.5;
          g.lineStyle(2.2, 0xe0182f, 0.95).lineBetween(cx, cy, cx + Math.cos(pa) * sz, cy + Math.sin(pa) * sz * 0.8);
          g.lineStyle(0.8, 0xff7a8a, 0.9).lineBetween(cx, cy, cx + Math.cos(pa) * sz * 1.25, cy + Math.sin(pa) * sz - 2);
        }
        g.fillStyle(0xff3a4a, 1).fillCircle(cx, cy, 1.8 * grow);
      }
    }
    // Độc Nhãn Tiểu Tăng: golden aura while reflecting damage
    const th = u.skill('thorns');
    if (th?.mem.auraAt !== undefined && now - th.mem.auraAt < 0.6) {
      const k = 1 - (now - th.mem.auraAt) / 0.6;
      o.fillStyle(0xffe680, 0.42 * k).fillEllipse(px, py - 14, u.radius * TILE * 2.2, u.radius * TILE * 2.9);
      o.lineStyle(2.5, 0xfff0a0, 0.9 * k).strokeEllipse(px, py - 14, u.radius * TILE * 2.2, u.radius * TILE * 2.9);
    }
    // Khuyển Thần: paw prints circling the ward
    const bond = u.skill('guardian_bond');
    if (bond?.mem.ward) {
      const ward = this.world.getUnit(bond.mem.ward);
      if (ward && ward.alive) {
        const wx = sx(ward.x), wy = sy(ward.y), rr = ward.radius * TILE * 1.7;
        for (let i = 0; i < 4; i++) {
          const an = t * 0.8 + (i / 4) * Math.PI * 2;
          const qx = wx + Math.cos(an) * rr, qy = wy + Math.sin(an) * rr * 0.45;
          g.fillStyle(0xf4e9ff, 0.85).fillEllipse(qx, qy + 1.5, 5, 3.5);
          for (let toe = -1; toe <= 1; toe++) g.fillStyle(0xf4e9ff, 0.85).fillCircle(qx + toe * 2.6, qy - 2.2 - (toe === 0 ? 0.8 : 0), 1.3);
        }
      }
    }
    // Tiêu Đồ: water ropes to every linked ally
    const link = u.skill('damage_link');
    if (link?.mem.links?.length) {
      for (const id of link.mem.links as number[]) {
        const a = this.world.getUnit(id);
        if (!a || !a.alive || a.linkOwner !== u.id) continue;
        const ax = sx(a.x), ay = sy(a.y) - 12, bx = px, by = py - 12;
        const len = Math.hypot(ax - bx, ay - by) || 1, nx = -(ay - by) / len, ny = (ax - bx) / len;
        for (const [w2, col, al] of [[4, 0x2f8fd0, 0.45], [1.6, 0xbff4ff, 0.9]] as const) {
          o.lineStyle(w2, col, al);
          o.beginPath();
          for (let i = 0; i <= 12; i++) {
            const k = i / 12, wv = Math.sin(k * Math.PI * 3 - t * 6) * 3 * Math.sin(k * Math.PI);
            const qx = bx + (ax - bx) * k + nx * wv, qy = by + (ay - by) * k + ny * wv;
            if (i === 0) o.moveTo(qx, qy);
            else o.lineTo(qx, qy);
          }
          o.strokePath();
        }
      }
    }
  }

  private eyeMap = new Map<number, { n: number; fuse: boolean }>();
  private stackLabels = new Map<number, Phaser.GameObjects.Text>();
  /** Glowing purple-silver number over a unit (empty text hides it). */
  private stackLabel(id: number, text: string, x: number, y: number) {
    let l = this.stackLabels.get(id);
    if (!text) {
      if (l) l.setVisible(false);
      return;
    }
    if (!l) {
      l = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '15px', color: '#efe6ff', fontStyle: 'bold', stroke: '#7b3fd0', strokeThickness: 4 })
        .setOrigin(0.5).setDepth(7002).setShadow(0, 0, '#c9a8ff', 8, true, true);
      this.stackLabels.set(id, l);
    }
    l.setText(text).setPosition(x, y).setVisible(true);
  }

  private addView(u: Unit) {
    const v: View = { unit: u, flash: 0, healGlow: 0, pulse: 0, dmgAcc: 0, dmgT: 0 };
    if (u.kind === 'tower') {
      // the shrine's stone base covers the hit circle: bottom edge sits at the circle's front, roof rises behind
      v.img = this.add.image(sx(u.x), sy(u.y) + u.radius * TILE * 0.8, `tower_${rel(u.side)}_${u.isKing ? 'king' : 'guard'}`).setOrigin(0.5, 0.97);
      v.img.setScale((u.isKing ? 132 : 90) / v.img.width);
      const sw = u.isKing ? 140 : 96;
      this.add.ellipse(sx(u.x) + 5, v.img.y - 4, sw, sw * 0.3, 0x0a190a, 0.35).setDepth(1);
    } else if (u.def) {
      v.anim = new SpriteAnimator(this, animatorConfig(this, u.boss === 'daxa' ? getCard('batky') : u.def));
      v.anim.faceRow(faceRel(u.facing));
    }
    this.views.set(u.id, v);
  }

  private drainEvents() {
    const w = this.world;
    for (const e of w.events) {
      switch (e.type) {
        case 'spawn': {
          const u = w.getUnit(e.id);
          if (u && !this.views.has(u.id)) this.addView(u);
          break;
        }
        case 'damage': {
          const v = this.views.get(e.id);
          if (v) {
            v.flash = 0.08;
            v.dmgAcc += e.amount;
          }
          break;
        }
        case 'heal': {
          const v = this.views.get(e.id);
          if (v) {
            if (v.healGlow <= 0.05 && e.amount > 0) this.fx.healPlus(e.x, e.y);
            v.healGlow = 0.25;
          }
          break;
        }
        case 'attack': {
          const v = this.views.get(e.id);
          if (v) {
            v.pulse = 0.14;
            v.anim?.play('attack');
          }
          break;
        }
        case 'death': {
          const v = this.views.get(e.id);
          if (v) {
            if (e.gone) {
              v.anim?.destroy();
              v.img?.destroy();
            } else if (v.unit.kind === 'tower' && v.img) {
              // the hit flash is a white tint-fill; the view is dropped now so nothing would clear it (white ruin)
              v.img.clearTint().setAlpha(1);
              v.img.setTexture(`tower_${rel(v.unit.side)}_${v.unit.isKing ? 'king' : 'guard'}_broken`);
              for (const l of this.hpLabels.values()) l.destroy();
              this.hpLabels.clear();
              this.cameras.main.shake(250, 0.006);
              // Vô Tận: the enemy's ruins clear away before the next stage's shrines appear
              if (this.cfg.endless && v.unit.side === 1) { const im = v.img; this.time.delayedCall(1500, () => im.destroy()); }
            } else {
              v.anim?.destroy();
              v.img?.destroy();
            }
            this.views.delete(e.id);
            this.stackLabels.get(e.id)?.destroy();
            this.stackLabels.delete(e.id);
          }
          if (!e.gone) this.fx.handle(e);
          break;
        }
        case 'card': {
          if (e.side !== ME) {
            // show what the AI played so the player can react
            const def = getCard(e.cardId);
            this.fx.floatText(e.x, e.y - 0.5, def.name, '#ffb3ad', 13);
            this.hud.enemyPlayed(e.cardId);
          }
          break;
        }
        case 'note':
          this.hud.toast(e.text);
          break;
        case 'tower':
          this.fx.floatText(ARENA.width / 2, ARENA.height / 2 - 1, e.side !== ME ? 'Phá được 1 đền!' : 'Mất 1 đền!', e.side !== ME ? '#b3d1ff' : '#ffb3ad', 26);
          break;
        case 'fx':
          this.fx.handle(e);
          break;
      }
    }
    w.events.length = 0;
  }

  // ------------------------------------------------------------------ loop
  private lastNow = 0;
  update(_time: number, _deltaMs: number) {
    // Use wall-clock time so the match runs in real time even when the frame rate drops.
    const now = performance.now();
    const dt = this.lastNow ? Math.min(0.25, (now - this.lastNow) / 1000) : 1 / 60;
    this.lastNow = now;
    if (this.sync && !this.ended) this.pvpFrame(dt);
    else if (!this.paused && !this.ended && !this.cfg.endless?.blocking) {
      this.acc += dt;
      let steps = 0;
      try {
        while (this.acc >= STEP) {
          this.acc -= STEP;
          this.ai.update(this.world, STEP);
          this.world.update(STEP);
          if (this.world.phase === 'ended') break;
          if (++steps >= 6) { this.acc = 0; break; } // never try to catch up a long stall in one frame
        }
      } catch (err) {
        this.acc = 0;
        console.error('[zomj] simulation step failed', err);
      }
      this.drainEvents();
      if (this.world.phase === 'ended') this.finish();
    }
    const vdt = this.paused ? 0 : dt;
    // A drawing bug must not stop the others (or the match): each part is isolated.
    for (const part of [() => this.renderWorld(vdt), () => this.fx.update(vdt), () => this.updateAmbient(vdt), () => this.hud.update(), () => this.updateInspect(dt)]) {
      try { part(); } catch (err) { if (this.drawFaults++ < 5) console.error('[zomj] draw error', err); }
    }
  }
  private drawFaults = 0;

  // ---------------------------------------------------------------- unit inspect (tap a unit)
  private inspectId = 0;
  private inspectT = 0;
  private inspectBox?: Phaser.GameObjects.Container;
  private inspectText?: Phaser.GameObjects.Text;
  private inspectEff?: Phaser.GameObjects.Text;
  private inspectBg?: Phaser.GameObjects.Graphics;

  /** Tap on the battlefield with no card selected: show the nearest unit's name and basic stats. */
  inspectAt(px: number, py: number): boolean {
    const x = wx(px), y = wy(py);
    let best: (typeof this.world.units)[number] | null = null, bd = 1.0;
    for (const u of this.world.units) {
      if (!u.alive || u.dormant > 0 || u.ghost) continue;
      if (u.side !== ME && (u.invisible || u.burrowed) && !u.exposed) continue;
      // sprites are tall: aim at the middle of the body, and give small / fast units a generous touch area
      const lift = u.kind === 'tower' ? 0.2 : u.flying ? 1.0 : 0.6;
      const reach = u.kind === 'tower' ? (u.isKing ? 1.9 : 1.5) : 1.35 + u.radius * 0.5;
      const d = Math.hypot(u.x - x, u.y - lift - y) / reach;
      if (d < bd) { bd = d; best = u; }
    }
    if (!best) { this.hideInspect(); return false; }
    this.inspectId = best.id;
    this.inspectT = 3.5;
    this.fillInspect();
    return true;
  }

  private hideInspect() {
    this.inspectId = 0;
    this.inspectBox?.setVisible(false);
  }

  private inspectTitle?: Phaser.GameObjects.Text;
  private inspectRar?: Phaser.GameObjects.Text;

  /** Tapping a unit on the field: just its name, rarity and card type (details live in the card info). */
  private fillInspect() {
    const u = this.world.getUnit(this.inspectId);
    if (!u || !u.alive) { this.hideInspect(); return; }
    if (!this.inspectBox) {
      this.inspectBg = this.add.graphics();
      this.inspectTitle = this.add.text(0, 0, '', { fontFamily: FONT_TITLE, fontSize: '17px', color: '#fff1dc' });
      this.inspectRar = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '11px', color: PAL.cream, fontStyle: 'bold', padding: { x: 4, y: 1 } });
      this.inspectText = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '13px', color: PAL.cream });
      this.inspectEff = this.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#ffd9a0', wordWrap: { width: 170 } });
      this.inspectBox = this.add.container(0, 0, [this.inspectBg, this.inspectTitle, this.inspectRar, this.inspectText, this.inspectEff]).setDepth(8800);
    }
    const def = u.def;
    const enemy = u.side !== ME;
    let title: string, rar = '', type: string;
    if (u.kind === 'tower') {
      title = u.cardId === 'portal' ? 'Cổng Quỷ Môn' : u.isKing ? 'Đền chính' : 'Đền phụ';
      type = enemy ? 'Phe địch' : 'Phe ta';
    } else {
      title = u.name;
      rar = def?.rarity ?? '';
      type = (u.kind === 'totem' ? 'Đại linh' : 'Thức thần') + (enemy ? ' · Phe địch' : '');
    }
    // active effects on the unit (statuses, shield, flags)
    const NAMES: Record<string, string> = { slow: 'Chậm', stun: 'Choáng', root: 'Trói', healCut: 'Giảm hồi máu', burn: 'Bỏng', atkSlow: 'Chậm đánh', sleep: 'Ngủ', vuln: 'Chịu thêm sát thương', weaken: 'Yếu đi', morph: 'Biến hình', poison: 'Độc', chaos: 'Rối loạn', atkUp: 'Tăng công', hasteAtk: 'Tăng tốc đánh', hasteMove: 'Tăng tốc chạy', defUp: 'Tăng thủ', rangeUp: 'Tăng tầm', mend: 'Hồi phục', mute: 'Câm lặng', taunt: 'Khiêu khích', slowMove: 'Chậm chạy', rangedDef: 'Giảm sát thương tầm xa' };
    const eff: string[] = [];
    for (const st of u.statuses) { const n = st.key === 'erode' ? `Ăn mòn x${Math.round(st.value / (this.world.getUnit(st.sourceId)?.skill('toxic_flame')?.params.erode ?? 0.05))}` : st.key === 'soulfire' ? 'Ấn linh hồn lửa' : NAMES[st.type]; if (n && !eff.includes(n)) eff.push(`${n} ${st.remaining.toFixed(1)}s`); }
    if (u.shield > 0) eff.push(`Khiên ${Math.round(u.shield)}`);
    const eyeN = this.eyeMap.get(u.id); if (eyeN) eff.push(`Tà Nhãn x${eyeN.n}`);
    if (u.poisonStacks > 0) eff.push(`Lông độc x${u.poisonStacks}`);
    if (u.silenced > 0 && !eff.some((e) => e.startsWith('Câm'))) eff.push('Câm lặng');
    if (u.asleep && !eff.some((e) => e.startsWith('Ngủ'))) eff.push('Ngủ');
    if (u.rooted && !eff.some((e) => e.startsWith('Trói'))) eff.push('Trói');
    if (u.stunned && !eff.some((e) => e.startsWith('Choáng'))) eff.push('Choáng');
    const tt = this.inspectTitle!, tr = this.inspectRar!, tx = this.inspectText!;
    this.inspectEff!.setText(eff.length ? 'Hiệu ứng: ' + eff.join(', ') : '').setVisible(eff.length > 0);
    tt.setText(title).setPosition(12, 7);
    tr.setText(rar).setVisible(!!rar).setBackgroundColor(rarityTag(rar)).setPosition(12, 7 + tt.height + 3);
    tx.setText(type).setPosition(rar ? 12 + tr.width + 6 : 12, 7 + tt.height + 3 + (rar ? (tr.height - tx.height) / 2 : 0));
    const w0 = Math.max(tt.width, (rar ? tr.width + 6 : 0) + tx.width) + 24;
    const w = Math.max(w0, eff.length ? 190 : 0);
    const ef = this.inspectEff!;
    ef.setWordWrapWidth(w - 24);
    ef.setPosition(12, 7 + tt.height + 3 + Math.max(tr.height, tx.height) + 4);
    const h = 7 + tt.height + 3 + Math.max(tr.height, tx.height) + 8 + (eff.length ? ef.height + 4 : 0);
    const g = this.inspectBg!;
    g.clear();
    g.fillStyle(0x331d1d, 0.94).fillRoundedRect(0, 0, w, h, 7);
    g.lineStyle(1.25, 0xe1b486, 1).strokeRoundedRect(0, 0, w, h, 7);
    g.fillStyle(SIDE_COLORS[rel(u.side)], 1).fillRect(4, 7, 2.5, h - 14);
    // above the unit, kept inside the arena
    const ux = sx(u.x), uy = sy(u.y);
    let bx = ux - w / 2, by = uy - h - (u.kind === 'tower' ? 70 : u.flying ? 96 : 58);
    if (by < ARENA_Y + 4) by = uy + 30;
    bx = Math.max(ARENA_X + 4, Math.min(ARENA_X + ARENA_PX_W - w - 4, bx));
    by = Math.min(ARENA_BOTTOM - h - 4, by);
    this.inspectBox!.setPosition(bx, by).setVisible(true);
  }

  /** Effect radius of a unit's skill (auras, groves, pulses), if it has one. */
  private effectRadius(u: Unit) {
    for (const sk of u.skills) {
      const r = sk.params.radius ?? sk.params.r;
      if (typeof r === 'number' && r > 0) return r;
    }
    return 0;
  }

  private updateInspect(dt: number) {
    if (!this.inspectId) return;
    this.inspectT -= dt;
    if (this.inspectT <= 0) { this.hideInspect(); return; }
    this.fillInspect();
    const u = this.world.getUnit(this.inspectId);
    if (u && u.alive) {
      const r = (u.kind === 'tower' ? 1.3 : 0.6) * TILE;
      const ux = sx(u.x), uy = sy(u.y);
      this.overlay.lineStyle(2, 0xffffff, 0.75).strokeEllipse(ux, uy, r * 2, r * 1.1);
      // attack range (side colour) and skill effect area (teal), on the ground
      const col = SIDE_COLORS[rel(u.side)];
      if (u.stats.damage > 0 && u.stats.range > 0) {
        const R = (u.stats.range + u.radius) * TILE;
        this.ground.fillStyle(col, 0.1).fillCircle(ux, uy, R);
        this.ground.lineStyle(2, col, 0.7).strokeCircle(ux, uy, R);
      }
      const er = this.effectRadius(u) * TILE;
      if (er > 0) {
        this.ground.fillStyle(0x7fe0c0, 0.1).fillCircle(ux, uy, er);
        for (let i = 0; i < 24; i += 2) {
          const a0 = (i / 24) * Math.PI * 2, a1 = ((i + 1) / 24) * Math.PI * 2;
          this.ground.lineStyle(2, 0xa8ffd8, 0.8).beginPath().arc(ux, uy, er, a0, a1).strokePath();
        }
      }
    }
  }

  private renderWorld(dt: number) {
    const g = this.ground, o = this.overlay, zg = this.zonesG, pg = this.projG;
    g.clear();
    o.clear();
    zg.clear();
    pg.clear();
    const t = this.time.now / 1000;

    // bamboo left behind by fallen Vạn Niên Trúc (own side bright, enemy side slightly dim)
    for (const b of this.world.bamboo) {
      const bx = sx(b.x), by = sy(b.y), al = b.side === ME ? 1 : 0.85;
      g.fillStyle(0x000000, 0.22 * al).fillEllipse(bx, by + 2, 20, 7);
      for (let i = -1; i <= 1; i++) {
        const h = 22 + (i === 0 ? 8 : 0), sw = Math.sin(t * 1.5 + i) * 1.2;
        const x0 = bx + i * 5;
        g.lineStyle(3.5, 0x2f6a2a, al).lineBetween(x0, by, x0 + sw, by - h);
        g.lineStyle(2, 0x7fc454, al).lineBetween(x0, by, x0 + sw, by - h);
        for (const k of [0.4, 0.75]) g.lineStyle(1, 0x2f6a2a, al).lineBetween(x0 - 2, by - h * k, x0 + 2 + sw * k, by - h * k);
        g.fillStyle(0x9ed86a, al).fillPoints([{ x: x0 + sw, y: by - h }, { x: x0 + sw + 7, y: by - h - 3 }, { x: x0 + sw + 3, y: by - h + 2 }] as any, true);
      }
    }

    // zones
    for (const z of this.world.zones) {
      const x = sx(z.x), y = sy(z.y), r = z.r * TILE;
      const fade = Math.min(1, z.remaining / 0.4, (z.duration - z.remaining) / 0.15 + 0.2);
      if (drawOniZone(zg, pg, z, t, x, y, r, fade)) continue;
      switch (z.kind) {
        case 'purgatory': {
          // deep-pink hellfire pool with black hands clawing up out of it
          zg.fillStyle(0xe0287a, 0.42 * fade).fillCircle(x, y, r);
          zg.fillStyle(0xad1457, 0.35 * fade).fillCircle(x, y, r * 0.72);
          for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + t;
            zg.fillStyle(0xff4f9a, 0.45 * fade).fillCircle(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.5, 4 + Math.sin(t * 8 + i) * 2);
          }
          for (let i = 0; i < 6; i++) {
            const an = (i / 6) * Math.PI * 2 + z.id * 0.7;
            const hx = x + Math.cos(an) * r * 0.5, hy = y + Math.sin(an) * r * 0.32 + 6;
            const claw = Math.abs(Math.sin(t * 6 + i * 1.9));
            const reach = (0.45 + 0.55 * claw) * 24;
            const lean = Math.cos(an) * 6 + Math.sin(t * 7 + i) * 3;
            const wx2 = hx + lean, wy2 = hy - reach;
            zg.lineStyle(5, 0x0a0406, 0.95 * fade).lineBetween(hx, hy, wx2, wy2);
            zg.fillStyle(0x0a0406, 0.95 * fade).fillCircle(wx2, wy2, 4.2);
            const curl = 1 - claw; // fingers curl in as the hand rakes down
            for (let fi = -2; fi <= 2; fi++) {
              const fx = wx2 + fi * 2.8, fy = wy2 - 2;
              const tx = fx + fi * 1.6 + lean * 0.3, ty = fy - 9 + curl * 5;
              zg.lineStyle(2, 0x0a0406, 0.95 * fade).lineBetween(fx, fy, tx, ty);
              zg.lineStyle(1.6, 0x0a0406, 0.95 * fade).lineBetween(tx, ty, tx + fi * 0.6 + (lean > 0 ? 1.5 : -1.5), ty + curl * 3 + 1);
            }
          }
          zg.lineStyle(2.5, 0xe91e63, 0.8 * fade).strokeCircle(x, y, r);
          zg.lineStyle(1, 0xff8fbf, 0.45 * fade).strokeCircle(x, y, r * (0.9 + Math.sin(t * 4) * 0.03));
          break;
        }
        case 'tide': case 'wave': {
          const wv = z.kind === 'wave';
          zg.fillStyle(0x2a7fbf, (wv ? 0.34 : 0.26) * fade).fillEllipse(x, y, r * 2, r * 2 * 0.7);
          zg.lineStyle(2, 0xbfe6ff, 0.55 * fade).strokeEllipse(x, y, r * 2, r * 2 * 0.7);
          for (let i = 0; i < 3; i++) {
            const k = (t * 0.6 + i / 3) % 1;
            zg.lineStyle(1.5, 0xe6f6ff, (1 - k) * 0.6 * fade).strokeEllipse(x, y, r * 2 * k, r * 2 * 0.7 * k);
          }
          break;
        }
        case 'holy': {
          zg.fillStyle(0x7fe0b0, 0.2 * fade).fillEllipse(x, y, r * 2, r * 2 * 0.7);
          zg.lineStyle(2, 0xd9ffe9, 0.6 * fade).strokeEllipse(x, y, r * 2, r * 2 * 0.7);
          for (let i = 0; i < 6; i++) {
            const k = (t * 0.5 + i / 6) % 1, a = i * 1.7;
            zg.fillStyle(0xf2fff7, (1 - k) * 0.8 * fade).fillCircle(x + Math.cos(a) * r * 0.7 * (1 - k * 0.3), y + Math.sin(a) * r * 0.45 - k * 18, 2.2);
          }
          break;
        }
        case 'power': {
          zg.fillStyle(0xffc24a, 0.16 * fade).fillEllipse(x, y, r * 2, r * 2 * 0.7);
          zg.lineStyle(2.5, 0xffe08a, 0.75 * fade).strokeEllipse(x, y, r * 2, r * 2 * 0.7);
          zg.lineStyle(1.5, 0xffe08a, 0.5 * fade).strokeEllipse(x, y, r * 1.3, r * 1.3 * 0.7);
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2 + t * 0.8;
            zg.fillStyle(0xfff0b8, 0.8 * fade).fillCircle(x + Math.cos(a) * r * 0.65, y + Math.sin(a) * r * 0.65 * 0.7, 2.6);
          }
          break;
        }
        case 'flag':
          zg.fillStyle(0xffffff, 0.12 * fade).fillCircle(x, y, r);
          zg.lineStyle(2, 0xffffff, 0.5 * fade).strokeCircle(x, y, r);
          zg.fillStyle(0x2a2a2a, fade).fillRect(x - 1.5, y - 34, 3, 34);
          zg.fillStyle(0xf4f4f4, fade).fillTriangle(x + 1.5, y - 34, x + 1.5, y - 20, x + 18, y - 27 + Math.sin(t * 6) * 2);
          break;
        case 'tornado': {
          // Đại Thiên Cẩu: a flat whirlwind spinning over the whole area (seen from above)
          const grow = Math.min(1, (z.duration - z.remaining) / 0.3);
          const R = r * grow, sq = 0.62;
          zg.fillStyle(0xcfe0ea, 0.16 * fade).fillEllipse(x, y, R * 2, R * 2 * sq);
          zg.fillStyle(0xe8f2f8, 0.12 * fade).fillEllipse(x, y, R * 1.1, R * 1.1 * sq);
          zg.lineStyle(1.5, 0xe8f6ff, 0.45 * fade).strokeEllipse(x, y, R * 2, R * 2 * sq);
          // spiral arms sweeping inward
          const arms = 5, segs = 18;
          for (let a = 0; a < arms; a++) {
            const ph = (a / arms) * Math.PI * 2 - t * 6;
            let px = 0, py = 0;
            for (let j = 0; j <= segs; j++) {
              const k = j / segs;
              const rr = R * (1 - k * 0.92);
              const an = ph + k * 4.2;
              const nx = x + Math.cos(an) * rr, ny = y + Math.sin(an) * rr * sq;
              if (j > 0) {
                const al = Math.sin(k * Math.PI) * 0.75 * fade;
                pg.lineStyle(1.2 + 2.2 * Math.sin(k * Math.PI), j % 2 ? 0xffffff : 0xdcecf6, al);
                pg.lineBetween(px, py, nx, ny);
              }
              px = nx; py = ny;
            }
          }
          // dust and leaves caught in the swirl, drifting toward the eye
          for (let i = 0; i < 14; i++) {
            const k = ((t * 0.45 + i * 0.071 + z.id * 0.13) % 1);
            const rr = R * (0.95 - k * 0.8);
            const an = i * 2.4 - t * 6 + k * 4.2;
            const dx = x + Math.cos(an) * rr, dy = y + Math.sin(an) * rr * sq - 4;
            pg.fillStyle(i % 3 ? 0x8a7a5a : 0x6f9a42, 0.85 * fade * (1 - k * 0.5)).fillRect(dx - 1.5, dy - 1, 3, 2);
          }
          // calm eye
          zg.fillStyle(0xffffff, 0.18 * fade).fillEllipse(x, y, R * 0.3, R * 0.3 * sq);
          break;
        }
        case 'hellring': {
          // ward circle with hellish hands clawing up from inside
          const pulse = Math.max(0, 1 - (this.world.time - (z.params.pulse ?? -9)) / 0.35);
          zg.fillStyle(0x1a0612, 0.45 * fade).fillEllipse(x, y, r * 2, r * 2);
          zg.lineStyle(2, 0x9b3a6b, 0.85 * fade).strokeEllipse(x, y, r * 2 * (1 + pulse * 0.1), r * 2 * (1 + pulse * 0.1));
          zg.lineStyle(1, 0xd87ab0, 0.5 * fade).strokeEllipse(x, y, r * 1.6, r * 0.95);
          for (let i = 0; i < 5; i++) {
            const an = (i / 5) * Math.PI * 2 + z.id;
            const hx = x + Math.cos(an) * r * 0.55, hy = y + Math.sin(an) * r * 0.33;
            const reach = (0.5 + 0.5 * Math.abs(Math.sin(t * 5 + i * 1.7))) * (10 + pulse * 8);
            const lean = Math.cos(an) * 4;
            zg.lineStyle(3, 0x2a0a1e, 0.9 * fade).lineBetween(hx, hy, hx + lean, hy - reach);
            for (let f = -1; f <= 1; f++) {
              zg.lineStyle(1.5, 0x5a1a3e, 0.9 * fade).lineBetween(hx + lean, hy - reach, hx + lean + f * 3 + lean * 0.4, hy - reach - 4);
            }
          }
          break;
        }
        case 'eye': {
          // Mắt Báo: light-red ring with a leopard eye opening in the middle
          const open = Math.min(1, (z.duration - z.remaining) / 0.3) * fade;
          zg.fillStyle(0xff6b6b, 0.08 * fade).fillCircle(x, y, r);
          zg.lineStyle(2, 0xff6b6b, 0.7 * fade).strokeCircle(x, y, r);
          zg.lineStyle(1, 0xffc0c0, 0.4 * fade).strokeCircle(x, y, r * (0.92 + Math.sin(t * 3) * 0.02));
          const ew = 34, eh = 14 * open;
          const pts: Phaser.Math.Vector2[] = [];
          for (let i = 0; i <= 16; i++) { const k = i / 16; pts.push(new Phaser.Math.Vector2(x - ew + 2 * ew * k, y - Math.sin(k * Math.PI) * eh)); }
          for (let i = 15; i >= 1; i--) { const k = i / 16; pts.push(new Phaser.Math.Vector2(x - ew + 2 * ew * k, y + Math.sin(k * Math.PI) * eh)); }
          zg.fillStyle(0xff9a9a, 0.75 * fade).fillPoints(pts, true);
          zg.lineStyle(2, 0x5a0a0a, 0.9 * fade).strokePoints(pts, true);
          zg.fillStyle(0x4a0808, 0.95 * fade).fillEllipse(x + Math.sin(t * 1.5) * 4, y, 6, eh * 1.7);
          break;
        }
        case 'rebirth': {
          // pink-purple ground with black hands reaching up
          zg.fillStyle(0xd65cc8, 0.28 * fade).fillCircle(x, y, r);
          zg.fillStyle(0x8a3fd0, 0.18 * fade).fillCircle(x, y, r * 0.7);
          zg.lineStyle(2, 0xf0b8ff, 0.8 * fade).strokeCircle(x, y, r * (0.95 + Math.sin(t * 5) * 0.05));
          for (let i = 0; i < 9; i++) {
            const an = (i / 9) * Math.PI * 2 + 0.4;
            const rr = r * (i % 2 ? 0.35 : 0.68);
            const hx = x + Math.cos(an) * rr, hy = y + Math.sin(an) * rr * 0.8;
            const reach = (0.55 + 0.45 * Math.abs(Math.sin(t * 3 + i * 1.3))) * 16;
            const lean = Math.cos(an) * 3;
            zg.lineStyle(4, 0x120812, 0.92 * fade).lineBetween(hx, hy, hx + lean, hy - reach);
            zg.fillStyle(0x120812, 0.92 * fade).fillCircle(hx + lean, hy - reach, 3.2);
            for (let fi = -2; fi <= 2; fi++) {
              zg.lineStyle(1.6, 0x120812, 0.92 * fade).lineBetween(hx + lean, hy - reach, hx + lean + fi * 2.4, hy - reach - 5 + Math.abs(fi));
            }
          }
          break;
        }
        case 'root':
          zg.lineStyle(4, 0x5aa8ff, 0.85 * fade).strokeCircle(x, y, r);
          zg.fillStyle(0x9fd8ff, 0.12 * fade).fillCircle(x, y, r);
          break;
        case 'timer':
          break;
        case 'butterfly': {
          // Minh Điệp: pink dream mist with fluttering butterflies
          zg.fillStyle(0xff9ad8, 0.14 * fade).fillEllipse(x, y, r * 2, r * 2);
          zg.fillStyle(0xffd0f0, 0.1 * fade).fillEllipse(x, y, r * 1.3, r * 0.85);
          zg.lineStyle(1.5, 0xffb8e8, 0.55 * fade).strokeEllipse(x, y, r * 2, r * 2);
          for (let i = 0; i < 12; i++) {
            const an = i * 0.524 + t * (0.4 + (i % 3) * 0.15) * (i % 2 ? 1 : -1) + z.id;
            const rr = r * (0.25 + 0.65 * ((i * 0.618) % 1));
            const bx = x + Math.cos(an) * rr, by = y + Math.sin(an) * rr - 14 - Math.sin(t * 2 + i) * 6;
            const flap = Math.abs(Math.sin(t * 10 + i * 1.3));
            const ww = 5 + 6 * flap;
            pg.fillStyle(i % 3 ? 0xff8ad0 : 0xffc0f0, 0.9 * fade);
            pg.fillEllipse(bx - ww * 0.6, by - 3, ww, 10);
            pg.fillEllipse(bx + ww * 0.6, by - 3, ww, 10);
            pg.fillEllipse(bx - ww * 0.45, by + 4, ww * 0.7, 6.5);
            pg.fillEllipse(bx + ww * 0.45, by + 4, ww * 0.7, 6.5);
            pg.fillStyle(0xffffff, 0.6 * fade).fillCircle(bx - ww * 0.6, by - 4, 1.6).fillCircle(bx + ww * 0.6, by - 4, 1.6);
            pg.fillStyle(0x4a1a3a, 0.9 * fade).fillRect(bx - 0.8, by - 6, 1.6, 11);
            pg.fillStyle(0xffffff, 0.5 * fade).fillCircle(bx, by + 8 + (i % 4), 1);
          }
          break;
        }
        case 'peacock': {
          // Khổng Tước Minh Vương: a ring of peacock eye-feathers standing around the barrier
          zg.fillStyle(0x2aa88a, 0.12 * fade).fillEllipse(x, y, r * 2, r * 2);
          zg.lineStyle(2, 0x5fe0c0, 0.6 * fade).strokeEllipse(x, y, r * 2, r * 2);
          for (let i = 0; i < 14; i++) {
            const an = (i / 14) * Math.PI * 2 + t * 0.3;
            const fx0 = x + Math.cos(an) * r, fy0 = y + Math.sin(an) * r * 0.65;
            const sway = Math.sin(t * 2 + i) * 2;
            zg.lineStyle(1.5, 0x1a5a4a, 0.9 * fade).lineBetween(fx0, fy0, fx0 + sway, fy0 - 16);
            zg.fillStyle(0x2aa88a, 0.9 * fade).fillEllipse(fx0 + sway, fy0 - 18, 9, 12);
            zg.fillStyle(0x1a3aa8, fade).fillCircle(fx0 + sway, fy0 - 18, 3);
            zg.fillStyle(0xffd34d, fade).fillCircle(fx0 + sway, fy0 - 18, 1.3);
          }
          break;
        }
        default:
          zg.fillStyle(z.color, 0.15 * fade).fillCircle(x, y, r);
      }
    }

    // units
    eyeMarks(this.world, this.eyeMap);
    for (const v of this.views.values()) {
      const u = v.unit;
      v.flash -= dt;
      v.healGlow -= dt;
      v.pulse -= dt;
      if (u.shield > (v.lastShield ?? 0) + 1 && u.shieldKnock <= 0 && !u.quietShield) this.fx.shieldPop(u.x, u.y, u.kind === 'tower' ? (u.isKing ? 3.4 : 2.6) : Math.max(1.3, u.radius * 3.2));
      v.lastShield = u.shield;
      u.quietShield = false;
      const px = sx(u.x), py = sy(u.y);
      // never hand NaN to the renderer: it breaks the depth sort and every unit vanishes
      if (!Number.isFinite(px) || !Number.isFinite(py)) { v.anim?.sprite.setVisible(false); continue; }
      const sideCol = SIDE_COLORS[rel(u.side)];
      if (u.kind === 'tower') {
        const img = v.img!;
        img.setDepth(10 + py);
        if (v.flash > 0) img.setTintFill(0xffffff).setAlpha(0.9);
        else if (u.cardId === 'portal') {
          img.setTint(0xb48cff).setAlpha(1);
          const ps = this.cfg.endless?.portalState.find((q) => (q.lane === 0) === (u.x < ARENA.width / 2));
          const pulse = 0.5 + 0.3 * Math.sin(t * 3 + u.id);
          o.lineStyle(3, ps && ps.protectIn > 0 ? 0xffffff : ps?.locked ? 0xffd24a : 0xb07bff, pulse).strokeEllipse(px, py + 6, 120, 44);
          o.lineStyle(2, 0x7a4bff, pulse * 0.7).strokeEllipse(px, py - 10, 80, 30);
        } else img.clearTint().setAlpha(1);
        if (u.asleep) this.zzz(o, px + 10, py - (u.isKing ? 110 : 92), t, u.id);
        if (u.statuses.length) this.drawSpellMarks(g, o, u, px, py, t);
        this.hpBar(o, px, py - (u.isKing ? 104 : 86), u.isKing ? 70 : 56, 8, u.hp / u.maxHp, sideCol, true, Math.ceil(u.hp), u.shield / u.maxHp);
        if (u.isKing && !u.activated) {
          o.fillStyle(0x000000, 0.4).fillCircle(px, py - 70, 9);
          o.lineStyle(2, 0xffffff, 0.6).strokeCircle(px, py - 70, 9);
        }
        continue;
      }
      const a = v.anim!;
      const flying = u.flying;
      const lift = (flying ? 12 + Math.sin(t * 4 + u.id) * 2 : 0) + (u.hopLeft > 0 ? Math.sin((1 - u.hopLeft / u.hopDur) * Math.PI) * 22 : 0);
      // shadow (team is shown by the HP bar colour)
      const inWater = !flying && !u.burrowed && u.kind === 'shikigami' && u.y > ARENA.riverTop && u.y < ARENA.riverBottom && !onBridge(u.x);
      if (inWater) this.waterRipple(g, u, px, py, t);
      else g.fillStyle(0x000000, flying ? 0.2 : 0.3).fillEllipse(px, py, u.radius * TILE * (flying ? 1.5 : 1.8), u.radius * TILE * (flying ? 0.5 : 0.6));
      if (u.kind === 'totem') {
        g.lineStyle(1, sideCol, 0.25).strokeCircle(px, py, (u.stats.range + u.radius) * TILE);
      }
      if (!u.deploying) this.drawUnitAuras(g, o, u, px, py, t);

      if (u.dormant > 0) {
        // Khiêu Ca coffin / Hỏa Phụng Hoàng fire egg instead of the unit
        a.sprite.setVisible(false);
        const k = 1 - u.dormant / (u.dormantKind === 'egg' ? 3 : u.dormantKind === 'tube' ? Math.max(0.1, u.dormantIdle) : 3.5);
        if (u.dormantKind === 'tube') {
          // Quản Hồ hiding in a bamboo tube
          const ty = py - 14;
          o.fillStyle(0x6aa84a, 1).fillRect(px - 6, ty - 14, 12, 28);
          o.fillStyle(0x9ad870, 1).fillRect(px - 4, ty - 14, 3, 28);
          o.lineStyle(1.5, 0x3a6a2a, 1).strokeRect(px - 6, ty - 14, 12, 28).lineBetween(px - 6, ty - 2, px + 6, ty - 2);
          o.fillStyle(0x2a3a1a, 1).fillEllipse(px, ty - 14, 12, 4);
          o.fillStyle(0xf4e0a0, 1).fillCircle(px - 2, ty - 15, 1.2).fillCircle(px + 2, ty - 15, 1.2);
        } else if (u.dormantKind === 'coffin') {
          const cw = 15, ch = 30, cy = py - 12;
          const pts = [[-cw * 0.6, -ch / 2], [cw * 0.6, -ch / 2], [cw, -ch * 0.2], [cw * 0.7, ch / 2], [-cw * 0.7, ch / 2], [-cw, -ch * 0.2]].map(([qx, qy]) => new Phaser.Math.Vector2(px + qx, cy + qy));
          o.fillStyle(0x4a2e1a, 1).fillPoints(pts, true);
          o.lineStyle(2, 0x2a180a, 1).strokePoints(pts, true);
          o.fillStyle(0xf4e6c0, 1).fillRect(px - 3, cy - 9, 6, 16);
          o.fillStyle(0xc0302a, 1).fillRect(px - 1.5, cy - 6, 3, 9);
        } else {
          const R = 13 + Math.sin(t * 8) * 1.5;
          o.fillStyle(0xff5a1a, 0.35).fillCircle(px, py - 16, R + 7);
          o.fillStyle(0xffa020, 1).fillEllipse(px, py - 16, R * 1.6, R * 2);
          o.fillStyle(0xfff0a0, 0.9).fillEllipse(px - 3, py - 20, R * 0.6, R * 0.8);
          for (let i = 0; i < 4; i++) {
            const an = t * 4 + i * 1.57;
            o.fillStyle(0xffd34d, 0.9).fillCircle(px + Math.cos(an) * (R + 4), py - 16 + Math.sin(an) * (R + 4) * 0.5, 2.5);
          }
        }
        o.lineStyle(3, 0xffffff, 0.85);
        o.beginPath();
        o.arc(px, py - 44, 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        o.strokePath();
        this.hpBar(o, px, py - 56, 30, 5, u.hp / u.dormantMax, sideCol, false, 0);
        this.stackLabel(u.id, '', px, py);
        continue;
      }
      a.sprite.setVisible(true);
      this.drawNewCardFx(g, o, u, px, py, lift, a.sprite.displayHeight * a.sprite.originY, t);
      a.setMoving(u.moving);
      if (u.moving) a.faceVelocity(u.vx, vyRel(u.vy));
      else a.faceRow(faceRel(u.facing));
      a.update(dt);
      const lunge = v.pulse > 0 && !a.has('attack') ? Math.sin((v.pulse / 0.14) * Math.PI) * 4 : 0;
      const ang = ((90 - faceRel(u.facing) * 45) * Math.PI) / 180;
      a.sprite.setPosition(px + a.offsetX + Math.cos(ang) * lunge, py + a.offsetY - lift + Math.sin(ang) * lunge);
      a.sprite.setDepth(10 + py + (flying ? 2000 : 0));
      const baseScale = (a.sprite as any)._baseScale ?? ((a.sprite as any)._baseScale = a.sprite.scaleX);
      a.sprite.setScale(baseScale * (v.pulse > 0 && !a.has('attack') ? 1.08 : 1));

      // visibility
      let alpha = 1;
      if (u.deploying) alpha = 0.55;
      if (u.invisible) alpha = u.side === ME ? 0.4 : u.exposed > 0 ? 0.6 : 0.1 + Math.sin(t * 6) * 0.05;
      if (u.spirit > 0) alpha = 0.55; // Tục Mệnh spirit: dark, see-through
      if (u.clone) alpha = Math.min(alpha, u.lifetime < 1.5 ? 0.3 + Math.sin(t * 14) * 0.15 : 0.62); // Ảnh Phân Thân
      if (u.inForest && u.exposed <= 0 && alpha > 0.82) alpha = 0.82; // hidden in the forest
      a.sprite.setVisible(!u.burrowed && !u.morphed);
      a.sprite.setAlpha(alpha);
      if (u.morphed) (u.morphPine ? this.drawPineCone(o, px, py - lift, t, u) : u.morphBun ? this.drawBun(o, px, py - lift, t, u) : this.drawRabbit(o, px, py - lift, t, u));
      const lordSk = u.cardId === 'batky' ? u.skill('serpent_lord') : u.cardId === 'xama' ? this.world.getUnit(u.ownerId)?.skill('serpent_lord') : undefined;
      if (lordSk && lordSk.mem.emp > this.world.time && v.flash <= 0) {
        a.sprite.setTint(0xe6b4ff);
        o.fillStyle(0xc070ff, 0.22 + 0.1 * Math.sin(t * 10)).fillEllipse(px, py - lift - a.sprite.displayHeight * 0.4, u.radius * TILE * 2.8, a.sprite.displayHeight * 0.9);
      } else if (v.flash > 0) a.sprite.setTintFill(0xffffff);
      else if (v.healGlow > 0) a.sprite.setTint(0xc4f7d2);
      else if (u.spirit > 0) a.sprite.setTint(0x2a1a33);
      else if (u.clone) a.sprite.setTint(0x9a88d8);
      else if (u.stunned) a.sprite.setTint(0xc8c0a8);
      else if (u.skill('ram_state')?.mem.on) a.sprite.setTint(0xffd75a);
      else if (u.statuses.some((s) => s.type === 'slow')) a.sprite.setTint(0xa8dcff);
      else if (u.statuses.some((s) => s.type === 'burn')) a.sprite.setTint(0xffc080);
      else a.sprite.clearTint();

      if (u.burrowed) {
        g.fillStyle(0x7a5a32, 0.9).fillEllipse(px, py, 26, 10);
        g.fillStyle(0x5a4022, 1).fillCircle(px - 6 + Math.sin(t * 10 + u.id) * 2, py - 3, 4).fillCircle(px + 5, py - 2 + Math.cos(t * 9) * 1.5, 3);
        if (u.side !== ME) continue; // enemy burrowers show only the dirt trail
      }
      if (u.invisible && u.side !== ME && u.exposed <= 0) continue;

      // status markers
      const headY = py - lift - a.sprite.displayHeight * a.sprite.originY * 0.85;
      if (u.stunned) for (let i = 0; i < 3; i++) {
        const an = t * 5 + (i * Math.PI * 2) / 3;
        o.fillStyle(0xffe27a, 1).fillCircle(px + Math.cos(an) * 10, headY - 4 + Math.sin(an) * 3, 2.5);
      }
      if (u.statuses.some((st) => st.key === 'matbao')) {
        // Mắt Báo: small golden eye over the head while the range boost lasts
        const ey = headY - (u.statuses.some((st) => st.key === 'tinh') ? 42 : 24);
        o.fillStyle(0xf5d24a, 0.95).fillEllipse(px, ey, 16, 7);
        o.lineStyle(1.2, 0x2a1a0a, 1).strokeEllipse(px, ey, 16, 7);
        o.fillStyle(0x1a1008, 1).fillEllipse(px, ey, 3, 6);
      }
      if (u.statuses.some((st) => st.key === 'tinh')) {
        // Ngôn Linh - Tinh: golden star sigil above the head
        const sy0 = headY - 26 + Math.sin(t * 3 + u.id) * 2;
        o.fillStyle(0xffe27a, 0.25).fillCircle(px, sy0, 10);
        starPath(o, px, sy0, 8, t * 1.5, 1, 0xffd34d, 1, 1.8);
      };
      if (u.statuses.some((st) => st.key === 'sinh')) {
        // Phù Chú - Sinh: blue talismans circling the unit
        const cy = py - lift - a.sprite.displayHeight * a.sprite.originY * 0.4;
        for (let i = 0; i < 3; i++) {
          const an = t * 2.6 + (i / 3) * Math.PI * 2;
          const qx = px + Math.cos(an) * u.radius * TILE * 1.8, qy = cy + Math.sin(an) * u.radius * TILE * 0.6;
          const layer = Math.sin(an) > 0 ? o : g;
          layer.fillStyle(0x3a7fe0, 0.95).fillRect(qx - 3, qy - 5, 6, 10);
          layer.fillStyle(0xd8ecff, 0.95).fillRect(qx - 1.2, qy - 3.5, 2.4, 7);
        }
      }
      if (u.statuses.some((st) => st.key === 'gale_m')) {
        // Tật Phong: pink wind swirling around the unit
        for (let i = 0; i < 3; i++) {
          const yy = py - lift - 4 - i * 9;
          const st0 = t * 9 + i * 2.1;
          o.lineStyle(2, i % 2 ? 0xffffff : 0xff8cc6, 0.75);
          o.beginPath();
          o.arc(px, yy, u.radius * TILE * (1.25 - i * 0.12), st0, st0 + 2.4);
          o.strokePath();
        }
      }

      // Bách Quỷ visuals: barrier butterflies, Hoang's orbiting stars, head icons (mute / taunt / poison skull / Tà Nhãn eye)
      if (u.dormant <= 0 && !u.deploying) {
        const bb = u.skill('butterfly_barrier');
        if (bb && !bb.mem.rage) drawButterflyBarrier(g, o, px, py, bb.params.radius * TILE, u.id, t);
        const as = u.skill('astral');
        if (as && (as.mem.stk > 0 || as.mem.on)) drawHoangStars(o, px, py - lift - a.sprite.displayHeight * a.sprite.originY * 0.45, u.radius * TILE * 1.5, as.mem.on ? as.params.max : as.mem.stk, !!as.mem.on, t);
      }
      const swap = u.skill('stat_swap');
      if (swap && u.dormant <= 0) {
        // dice stay up for as long as the swap lasts: blue over her, red over each swapped target that is still alive
        let any = false;
        for (const k of Object.keys(swap.mem.done ?? {})) {
          const tt = this.world.getUnit(Number(k));
          if (!tt || !tt.alive || tt.dormant > 0) continue;
          any = true;
          drawDie(o, sx(tt.x), sy(tt.y) - (tt.flying ? 100 : 78), 0xe03a3a, 0xffd0d0, 6, t);
        }
        if (any) drawDie(o, px, headY - 36, 0x3a7fe8, 0xcfe4ff, 5, t);
      }
      drawHeadIcons(o, px, headY - 22 - (u.statuses.some((st) => st.key === 'matbao' || st.key === 'tinh') ? 22 : 0), u, this.eyeMap.get(u.id), t);

      if (u.deploying) {
        const k = 1 - u.deployTimer / u.stats.deployTime;
        o.lineStyle(3, 0xffffff, 0.8);
        o.beginPath();
        o.arc(px, py - 14, 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        o.strokePath();
      }
      const big = !!u.boss || u.tier === 'boss';
      const w = big ? 92 : u.tier === 'elite' ? 62 : u.kind === 'totem' ? 40 : 28 + u.radius * 10;
      this.hpBar(o, px, headY - 6, w, big ? 9 : u.tier === 'elite' ? 7 : 5, u.hp / u.maxHp, big ? 0xe0402a : u.tier === 'elite' ? 0xf0b429 : sideCol, false, 0, u.shield / u.maxHp);
      if (big) o.lineStyle(2, 0xffd27a, 1).strokeRect(px - w / 2 - 2, headY - 8, w + 4, 13);
      if (u.tier) {
        const ac = u.tier === 'elite' ? 0xffd24a : u.tier === 'boss' ? 0xc03cff : 0xb04aff;
        const k = 0.5 + 0.25 * Math.sin(t * 4 + u.id);
        o.lineStyle(u.tier === 'boss' ? 4 : 3, ac, k).strokeEllipse(px, py - 2, u.radius * TILE * 2.7, u.radius * TILE * 1.15);
      }
      drawBadges(o, px, headY + (u.kind === 'totem' && Number.isFinite(u.lifetime) && u.lifetime < 5000 ? 5 : 1), badgesFor(this.world, u, this.eyeMap), t);
      if (u.kind === 'totem' && Number.isFinite(u.lifetime) && u.lifetime < 5000) {
        const k = Math.max(0, Math.min(1, u.lifetime / (u.stats.lifetime ?? 1)));
        o.fillStyle(0xe8d9a8, 0.9).fillRect(px - w / 2, headY + 1, w * k, 2);
      }
      // Tửu Thôn: one golden-brown sake orb per stack, circling the body
      const rage = u.skill('rage_stacks');
      if (rage?.mem.stacks) {
        const n = rage.mem.stacks, full = n >= rage.params.maxStacks;
        const cy = py - lift - a.sprite.displayHeight * a.sprite.originY * 0.45;
        for (let i = 0; i < n; i++) {
          const an = t * 2.4 + (i / n) * Math.PI * 2;
          const ox = Math.cos(an) * u.radius * TILE * 1.6, oy = Math.sin(an) * u.radius * TILE * 0.55;
          const layer = Math.sin(an) > 0 ? o : g; // behind the body on the far side of the orbit
          if (full) layer.fillStyle(0xff5a2a, 0.35).fillCircle(px + ox, cy + oy, 7);
          layer.fillStyle(0xb7791f, 1).fillCircle(px + ox, cy + oy, 4.2);
          layer.fillStyle(0xffd98a, 0.9).fillCircle(px + ox - 1.2, cy + oy - 1.2, 1.6);
        }
      }
      // Khuyển Thần: frenzy stack count above the head
      const fr = u.skill('frenzy');
      this.stackLabel(u.id, fr?.mem.stacks ? String(fr.mem.stacks) : '', px, headY - 18);

      // aggregated damage numbers
      if (this.cfg.showDamageNumbers) {
        v.dmgT -= dt;
        if (v.dmgAcc >= 1 && v.dmgT <= 0) {
          this.fx.floatText(u.x + (Math.random() - 0.5) * 0.6, u.y - 1.4, String(Math.round(v.dmgAcc)), u.side === ME ? '#ffd0d0' : '#ffffff', 13);
          v.dmgAcc = 0;
          v.dmgT = 0.35;
        }
      } else v.dmgAcc = 0;
    }

    // projectiles
    for (const p of this.world.projectiles) {
      const x = sx(p.x), y = sy(p.y) - 14;
      const ang = angRel(Math.atan2(p.ty - p.y, p.tx - p.x));
      switch (p.style) {
        case 'none': break;
        case 'moth': drawMoth(pg, x, y, this.time.now / 45 + p.id); break;
        case 'raindrop': {
          // Vũ Nữ: a small blue raindrop with a short streak
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.lineStyle(2, 0xbfe0ff, 0.55).lineBetween(x - c * 9, y - sn * 9, x, y);
          pg.fillStyle(0x5aa8ff, 0.95).fillCircle(x, y, 3.2);
          pg.fillStyle(0xe8f6ff, 0.9).fillCircle(x - 0.8, y - 0.8, 1.2);
          break;
        }
        case 'ofuda_blue':
          pg.fillStyle(0x6fd3ff, 0.35).fillCircle(x, y, 7);
          pg.fillStyle(0x9fe3ff, 1);
          pg.fillPoints(rectPts(x, y, 7, 4, ang), true);
          pg.fillStyle(0xffffff, 1).fillCircle(x, y, 1.6);
          break;
        case 'ofuda':
          pg.fillStyle(0xfbf3dc, 1);
          pg.fillPoints(rectPts(x, y, 7, 4, ang), true);
          pg.fillStyle(0xd92b2b, 1).fillCircle(x, y, 1.6);
          break;
        case 'arrow':
          pg.lineStyle(2, 0xe8eef5, 1).lineBetween(x - Math.cos(ang) * 10, y - Math.sin(ang) * 10, x, y);
          pg.fillStyle(0x4fa3ff, 1).fillCircle(x, y, 2);
          break;
        case 'coin': {
          // spinning gold coin
          const sq = Math.abs(Math.cos(this.time.now / 70 + p.id));
          pg.fillStyle(0x8a5a10, 1).fillEllipse(x, y + 1, 9 * (0.25 + 0.75 * sq), 9);
          pg.fillStyle(0xffd34d, 1).fillEllipse(x, y, 8 * (0.25 + 0.75 * sq), 8);
          pg.fillStyle(0xfff0a0, 1).fillEllipse(x - 0.5, y - 0.5, 4 * (0.25 + 0.75 * sq), 4);
          break;
        }
        case 'petal': {
          const rot = this.time.now / 45 + p.id;
          this.drawPetal(pg, x, y, 8, rot, 0xffc2dc);
          break;
        }
        case 'snowball': {
          // grows while it rolls toward the end of its throw
          const total = Math.hypot(p.tx - (p.ox ?? p.x), p.ty - (p.oy ?? p.y)) || 1;
          const prog = 1 - Math.min(1, Math.hypot(p.tx - p.x, p.ty - p.y) / total);
          const rad = 5 + prog * 15, sp = this.time.now / 120;
          pg.fillStyle(0x000000, 0.2).fillEllipse(x, y + rad, rad * 2, rad * 0.8);
          pg.fillStyle(0xcfe6f6, 1).fillCircle(x, y, rad);
          pg.fillStyle(0xffffff, 1).fillCircle(x - rad * 0.2, y - rad * 0.25, rad * 0.75);
          pg.fillStyle(0x9ec8e8, 0.8).fillCircle(x + Math.cos(sp) * rad * 0.45, y + Math.sin(sp) * rad * 0.45, rad * 0.2);
          pg.fillStyle(0xffffff, 0.5).fillCircle(x - Math.cos(ang) * rad * 1.4, y - Math.sin(ang) * rad * 1.4 + rad * 0.5, rad * 0.25);
          break;
        }
        case 'ice':
          pg.fillStyle(0xbfe6ff, 1).fillCircle(x, y, 4);
          pg.fillStyle(0xffffff, 0.9).fillCircle(x, y, 2);
          break;
        case 'rock':
          pg.fillStyle(0x3a3036, 1).fillCircle(x, y, 4.5);
          break;
        case 'bomb': {
          // lobbed bomb: arcs up and comes down on the target
          const total = Math.hypot(p.tx - (p.ox ?? p.x), p.ty - (p.oy ?? p.y)) || 1;
          const prog = 1 - Math.min(1, Math.hypot(p.tx - p.x, p.ty - p.y) / total);
          const hy = y - Math.sin(prog * Math.PI) * Math.min(60, 14 + total * 6);
          pg.fillStyle(0x000000, 0.25).fillEllipse(x, y + 12, 10, 4);
          pg.fillStyle(0x1e1a22, 1).fillCircle(x, hy, 6);
          pg.fillStyle(0x6a6070, 1).fillCircle(x - 2, hy - 2, 1.8);
          pg.lineStyle(1.5, 0x8a6a3a, 1).lineBetween(x + 3, hy - 5, x + 6, hy - 9);
          pg.fillStyle(Math.sin(this.time.now / 40) > 0 ? 0xffe14a : 0xff7a1a, 1).fillCircle(x + 6, hy - 9, 2.2);
          break;
        }
        case 'shark': {
          // water shark hurled at the target, nose first
          const c = Math.cos(ang), sn = Math.sin(ang);
          const P = (fx: number, fy: number) => new Phaser.Math.Vector2(x + fx * c - fy * sn, y + fx * sn + fy * c);
          pg.fillStyle(0x7fd8ff, 0.35).fillEllipse(x - c * 8, y - sn * 8, 26, 12);
          pg.fillStyle(0x3d7fa8, 1).fillPoints([P(12, 0), P(4, -5), P(-8, -4), P(-12, -7), P(-11, 0), P(-12, 7), P(-8, 4), P(4, 5)], true);
          pg.fillStyle(0xdff3ff, 1).fillPoints([P(12, 0), P(4, 3.5), P(-6, 3)], true);
          pg.fillStyle(0x2c5f80, 1).fillPoints([P(2, -4), P(-3, -10), P(-5, -4)], true);
          pg.fillStyle(0x0a1420, 1).fillCircle(P(7, -1.5).x, P(7, -1.5).y, 1.1);
          break;
        }
        case 'bubble': {
          const R = 6 + Math.sin(this.time.now / 90 + p.id) * 0.8;
          pg.fillStyle(0x7fd8ff, 0.3).fillCircle(x, y, R + 2);
          pg.fillStyle(0xbfeaff, 0.55).fillCircle(x, y, R);
          pg.lineStyle(1.5, 0xffffff, 0.9).strokeCircle(x, y, R);
          pg.fillStyle(0xffffff, 0.95).fillCircle(x - R * 0.35, y - R * 0.35, R * 0.28);
          break;
        }
        case 'water': {
          const big = p.color !== 0xff8a5a; // Hà Đồng's ball is bigger than Lý Ngư's bubbles
          const R = big ? 9 : 5;
          pg.fillStyle(0x3a9ad8, 0.55).fillCircle(x, y, R + 2);
          pg.fillStyle(0x8fdcff, 0.9).fillCircle(x, y, R);
          pg.fillStyle(0xffffff, 0.8).fillCircle(x - R * 0.35, y - R * 0.35, R * 0.3);
          break;
        }
        case 'feather': {
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.lineStyle(1.5, 0x2a3a1a, 1).lineBetween(x - c * 10, y - sn * 10, x + c * 3, y + sn * 3);
          pg.fillStyle(0x8ad13a, 1).fillEllipse(x - c * 4, y - sn * 4, 8, 4);
          pg.fillStyle(0xb06bff, 1).fillCircle(x + c * 3, y + sn * 3, 1.6);
          break;
        }
        case 'fire':
        case 'fireball': {
          const R = p.style === 'fireball' ? 10 : 5;
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.fillStyle(0xff5a1a, 0.5).fillEllipse(x - c * R, y - sn * R, R * 2.6, R * 1.6);
          pg.fillStyle(0xffa020, 0.9).fillCircle(x, y, R);
          pg.fillStyle(0xfff0a0, 1).fillCircle(x, y, R * 0.5);
          break;
        }
        case 'crescent': {
          // Yêu Hồ: half-moon wind blade, facing its flight
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.lineStyle(5, 0x9fe8ff, 0.45);
          pg.beginPath();
          pg.arc(x - c * 4, y - sn * 4, 13, ang - 1.3, ang + 1.3);
          pg.strokePath();
          pg.lineStyle(2.5, 0xffffff, 0.95);
          pg.beginPath();
          pg.arc(x - c * 4, y - sn * 4, 13, ang - 1.2, ang + 1.2);
          pg.strokePath();
          break;
        }
        case 'peacock': {
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.lineStyle(1.5, 0x1a5a4a, 1).lineBetween(x - c * 12, y - sn * 12, x + c * 4, y + sn * 4);
          pg.fillStyle(0x2aa88a, 1).fillEllipse(x - c * 3, y - sn * 3, 9, 5);
          pg.fillStyle(0x1a3aa8, 1).fillCircle(x - c * 2, y - sn * 2, 2.4);
          pg.fillStyle(0xffd34d, 1).fillCircle(x - c * 2, y - sn * 2, 1);
          break;
        }
        case 'star': {
          // Lưu Tinh: blue-white star bolt with a long glowing tail
          const c = Math.cos(ang), sn = Math.sin(ang);
          for (let i = 6; i >= 1; i--) pg.fillStyle(0x7ad8ff, 0.12 * (7 - i) / 6).fillCircle(x - c * i * 6, y - sn * i * 6, 9 - i);
          pg.fillStyle(0x9fe6ff, 0.45).fillCircle(x, y, 10);
          pg.fillStyle(0xffffff, 1);
          const sp2 = this.time.now / 120;
          const pts: Phaser.Math.Vector2[] = [];
          for (let i = 0; i < 10; i++) { const an = sp2 + (i * Math.PI) / 5, rr = i % 2 ? 2.6 : 6.5; pts.push(new Phaser.Math.Vector2(x + Math.cos(an) * rr, y + Math.sin(an) * rr)); }
          pg.fillPoints(pts, true);
          break;
        }
        case 'soundwave': {
          // Phá Trận: a curved sound front with music-note sparks
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.fillStyle(p.color, 0.18).fillCircle(x, y, 20);
          for (let i = 0; i < 4; i++) {
            pg.lineStyle(6 - i * 1.2, i ? p.color : 0xffffff, 0.95 - i * 0.2);
            pg.beginPath(); pg.arc(x - c * i * 8, y - sn * i * 8, 24 - i * 3, ang - 1.1, ang + 1.1); pg.strokePath();
          }
          pg.fillStyle(0xffffff, 0.9).fillCircle(x - sn * 9 - c * 8, y + c * 9 - sn * 8, 2);
          pg.fillStyle(0xffffff, 0.9).fillCircle(x + sn * 9 - c * 8, y - c * 9 - sn * 8, 2);
          break;
        }
        case 'bird': {
          // glowing pink-violet bird
          const flap = Math.sin(this.time.now / 50) * 5;
          pg.fillStyle(0xe08aff, 0.35).fillCircle(x, y, 9);
          pg.lineStyle(2.5, 0xffb8f0, 1).lineBetween(x - 8, y - flap, x, y).lineBetween(x, y, x + 8, y - flap);
          pg.fillStyle(0xffffff, 1).fillCircle(x, y, 2.2);
          break;
        }
        case 'needle': {
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.lineStyle(1.5, 0xffd0f0, 0.5).lineBetween(x - c * 14, y - sn * 14, x, y);
          pg.lineStyle(2, 0xf0f0ff, 1).lineBetween(x - c * 8, y - sn * 8, x + c * 3, y + sn * 3);
          pg.fillStyle(0xff8ad0, 1).fillCircle(x - c * 8, y - sn * 8, 1.6);
          break;
        }
        case 'moon': {
          pg.fillStyle(0xc8d8ff, 0.4).fillCircle(x, y, 8);
          pg.fillStyle(0xf4f8ff, 1).fillCircle(x, y, 4.5);
          break;
        }
        case 'leaf': {
          const c = Math.cos(ang), sn = Math.sin(ang), sp = this.time.now / 80;
          pg.fillStyle(0xe0402a, 1).fillTriangle(x + Math.cos(sp) * 5, y + Math.sin(sp) * 5, x + Math.cos(sp + 2.1) * 5, y + Math.sin(sp + 2.1) * 5, x + Math.cos(sp + 4.2) * 5, y + Math.sin(sp + 4.2) * 5);
          pg.fillStyle(0xffa040, 0.5).fillCircle(x - c * 6, y - sn * 6, 2.5);
          break;
        }
        case 'tide': {
          // Thiên Cơ: a 3-tile-wide rolling wave: deep body, lighter bands, a curling foamy crest and spray
          const c = Math.cos(ang), sn = Math.sin(ang);
          const half = 1.5 * TILE, tt = this.time.now / 1000;
          const nS = 16;
          const at = (sx0: number, fwd: number) => new Phaser.Math.Vector2(x - sn * sx0 + c * fwd, y + c * sx0 + sn * fwd);
          const crest = (k: number) => Math.sin(k * Math.PI * 3 + tt * 9) * 3 + Math.sin(k * Math.PI * 7 - tt * 5) * 1.5;
          for (const [back, col, al] of [[34, 0x1f6fb8, 0.35], [22, 0x2f8fd8, 0.5], [12, 0x5fb8f0, 0.6]] as const) {
            const pts: Phaser.Math.Vector2[] = [];
            for (let i = 0; i <= nS; i++) { const k = i / nS; pts.push(at(-half + 2 * half * k, crest(k) * 0.6)); }
            for (let i = nS; i >= 0; i--) { const k = i / nS; pts.push(at(-half + 2 * half * k, -back + Math.sin(k * 9 + tt * 4) * 3)); }
            pg.fillStyle(col, al).fillPoints(pts, true);
          }
          // curling lip
          for (let i = 0; i < nS; i++) {
            const k0 = i / nS, k1 = (i + 1) / nS;
            const a0 = at(-half + 2 * half * k0, crest(k0) + 2), a1 = at(-half + 2 * half * k1, crest(k1) + 2);
            pg.lineStyle(4, 0xd8f4ff, 0.95).lineBetween(a0.x, a0.y - 3, a1.x, a1.y - 3);
            pg.lineStyle(1.5, 0x2f8fd8, 0.8).lineBetween(a0.x - c * 3, a0.y - sn * 3 + 1, a1.x - c * 3, a1.y - sn * 3 + 1);
          }
          // foam blobs riding the crest
          for (let i = 0; i < 9; i++) {
            const k = (i + 0.5) / 9;
            const f = at(-half + 2 * half * k, crest(k) + 1);
            pg.fillStyle(0xffffff, 0.9).fillCircle(f.x, f.y - 4 + Math.sin(tt * 12 + i * 1.7) * 1.5, 2 + ((i * 7) % 3) * 0.7);
          }
          // spray thrown ahead
          for (let i = 0; i < 10; i++) {
            const k = ((i * 0.37 + tt * 1.3) % 1);
            const f = at(-half + 2 * half * ((i * 0.53) % 1), 4 + k * 12);
            pg.fillStyle(0xe8f8ff, 0.8 * (1 - k)).fillCircle(f.x, f.y - 6 - k * 8, 1.4);
          }
          break;
        }
        case 'mask': {
          // Bát Nhã: a spinning oni mask hurled at the target, with a dark trail
          const c = Math.cos(ang), sn = Math.sin(ang);
          pg.fillStyle(0x6a0a1a, 0.35).fillEllipse(x - c * 9, y - sn * 9, 18, 10);
          this.oniMask(pg, x, y, 0.9, 1, Math.sin(this.time.now / 90) * 0.5);
          break;
        }
        case 'bluefire': {
          // small blue fireball with a flickering tail
          const fl = 0.8 + 0.2 * Math.sin(this.time.now / 60 + p.id);
          pg.fillStyle(0x1c4f9c, 0.3 * fl).fillCircle(x, y, 7.5);
          pg.fillStyle(0x3f95e6, 0.75).fillCircle(x, y, 4.4);
          pg.fillStyle(0xbfe9ff, 0.95).fillCircle(x, y, 2.2);
          pg.fillStyle(0x3f95e6, 0.4).fillCircle(x - 3.5 * Math.cos(ang), y - 3.5 * Math.sin(ang), 3);
          break;
        }
        case 'carrot': {
          // orange carrot flying point-first, with a green leaf tuft
          const c = Math.cos(ang), sn = Math.sin(ang), px2 = -sn, py2 = c;
          pg.fillStyle(0xf08a24, 1).fillTriangle(x + c * 6, y + sn * 6, x - c * 4 + px2 * 2.6, y - sn * 4 + py2 * 2.6, x - c * 4 - px2 * 2.6, y - sn * 4 - py2 * 2.6);
          pg.lineStyle(1.5, 0x5fb53a, 1).lineBetween(x - c * 4, y - sn * 4, x - c * 8 + px2 * 2, y - sn * 8 + py2 * 2).lineBetween(x - c * 4, y - sn * 4, x - c * 8 - px2 * 2, y - sn * 8 - py2 * 2);
          break;
        }
        case 'butterfly': {
          // Bất Tri Hỏa: a fire butterfly with flapping wings
          const fl = Math.abs(Math.sin(this.time.now / 70 + p.id)), wy = 2 + 4 * fl;
          pg.fillStyle(0xff7a1a, 0.25).fillCircle(x, y, 8);
          pg.fillStyle(0xff9a3a, 0.9).fillEllipse(x - 2, y - wy * 0.6, 7, wy * 1.6).fillEllipse(x - 2, y + wy * 0.6, 7, wy * 1.6);
          pg.fillStyle(0xffe08a, 0.95).fillEllipse(x, y, 7, 2.4);
          break;
        }
        case 'smoke': {
          // Yên Yên La: a little white ghost-smoke puff
          const fl = 0.85 + 0.15 * Math.sin(this.time.now / 80 + p.id);
          pg.fillStyle(0xdddde8, 0.3 * fl).fillCircle(x, y, 8);
          pg.fillStyle(0xffffff, 0.8).fillCircle(x, y, 4.6).fillCircle(x - 3.5 * Math.cos(ang), y - 3.5 * Math.sin(ang), 3.4);
          pg.fillStyle(0x3a3a4a, 0.9).fillCircle(x - 1.4, y - 0.8, 0.9).fillCircle(x + 1.4, y - 0.8, 0.9);
          break;
        }
        case 'wisp': {
          // purple will-o'-the-wisp: soft glow, bright core and a little flickering tail
          const fl = 0.8 + 0.2 * Math.sin(this.time.now / 70 + p.id);
          pg.fillStyle(0x7a3fc8, 0.28 * fl).fillCircle(x, y, 8);
          pg.fillStyle(0xb98cff, 0.55).fillCircle(x, y, 4.6);
          pg.fillStyle(0xf1e4ff, 0.95).fillCircle(x, y, 2.2);
          pg.fillStyle(0x9a63e0, 0.4).fillCircle(x - 3 * Math.cos(ang), y - 3 * Math.sin(ang), 3.2);
          break;
        }
        case 'imp':
          pg.fillStyle(0x5a4a3a, 1).fillCircle(x, y, 2.6);
          break;
        default:
          pg.fillStyle(p.color, 0.5).fillCircle(x, y, 6);
          pg.fillStyle(0xffffff, 0.95).fillCircle(x, y, 2.5);
      }
    }
  }

  private hpBar(g: Phaser.GameObjects.Graphics, cx: number, y: number, w: number, h: number, k: number, col: number, big: boolean, hp: number, shieldK = 0) {
    const x = cx - w / 2;
    g.fillStyle(0x0b0710, 0.85).fillRect(x - 1, y - 1, w + 2, h + 2);
    if (shieldK > 0) {
      // shield: teal segment after the HP; if HP + shield overflow the bar, both are scaled down to fit
      const tot = Math.max(1, k + shieldK);
      const hk = k / tot, sk = shieldK / tot;
      g.fillStyle(col, 1).fillRect(x, y, Math.max(0, w * hk), h);
      g.fillStyle(0x3fd8c4, 1).fillRect(x + w * hk, y, Math.max(1, w * sk), h);
      g.fillStyle(0xd8fff8, 0.45).fillRect(x + w * hk, y, Math.max(1, w * sk), h / 2);
      g.lineStyle(1, 0xb8fff4, 0.9).strokeRect(x - 1, y - 1, w + 2, h + 2);
      k = hk;
    } else g.fillStyle(col, 1).fillRect(x, y, Math.max(0, w * k), h);
    if (big) {
      g.fillStyle(0xffffff, 0.25).fillRect(x, y, Math.max(0, w * k), h / 2);
      const key = `${cx}|${y}`;
      let label = this.hpLabels.get(key);
      if (!label) {
        label = this.add.text(cx, y - 8, '', { fontFamily: FONT, fontSize: '12px', color: '#fff', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5).setDepth(7001);
        this.hpLabels.set(key, label);
      }
      label.setText(hp > 0 ? String(hp) : '');
    }
  }
  private hpLabels = new Map<string, Phaser.GameObjects.Text>();

  // ------------------------------------------------------------------ online PvP
  /** Play a card for me: immediately in solo, queued 0.4 s ahead in PvP (checked here, run on both devices later). */
  private playMine(slot: number, x: number, y: number): { ok: boolean; reason?: string } {
    const sy_ = this.sync;
    if (!sy_) return this.world.playCard(0, slot, x, y);
    const w = this.world, me = sy_.me, st = w.ps(me, sy_.pl);
    const id = st.deck.hand[slot];
    if (!id || w.phase === 'ended') return { ok: false, reason: 'slot' };
    if (st.sealedSlot === slot && st.sealedUntil > w.time) return { ok: false, reason: 'sealed' };
    if (st.elixir < w.asPlayer(me, sy_.pl, () => w.costOf(me, id)) + sy_.pendingCost && !(w.debtUnit(me) && sy_.pendingCost === 0)) return { ok: false, reason: 'elixir' };
    if (!canDeploy(w, me, getCard(id), x, y)) return { ok: false, reason: 'zone' };
    sy_.submit([0, slot, x, y, id]);
    return { ok: true };
  }

  private pvpFrame(dt: number) {
    const sync = this.sync!;
    this.acc = Math.min(this.acc + dt, 0.6);
    let steps = 0;
    try {
      while (this.acc >= STEP && steps < 10) {
        if (!sync.step(STEP)) break;
        this.acc -= STEP; steps++;
        if (this.world.phase === 'ended') break;
      }
    } catch (err) { this.acc = 0; console.error('[zomj] pvp step failed', err); }
    this.drainEvents();
    if (sync.desync && !this.ended) { this.ended = true; sync.close(0); this.cfg.onAbort?.('desync'); return; }
    // opponent gone: toast after 5 s, forfeit after 20 s
    const quiet = sync.waiting() ? sync.silence() : 0;
    if (quiet > 5000 && quiet < 20000 && Math.floor(quiet / 1000) % 5 === 0) this.hud.toast('Đang chờ đối thủ…');
    if (quiet >= 20000 && this.world.phase !== 'ended') { this.timeoutWin = true; this.world.surrender(sync.stalledTeam()); }
    if (this.world.phase === 'ended') this.finish();
  }
  timeoutWin = false;

  // ------------------------------------------------------------------ pause / end
  /** tutorial: freeze / unfreeze the match without the pause menu */
  setHold(on: boolean) { this.paused = on; }
  get currentWorld(): World | null { return this.world ?? null; }
  togglePause() {
    if (this.ended) return;
    if (this.sync) { this.pvpMenu(); return; }
    this.paused = !this.paused;
    if (this.paused) {
      const c = this.add.container(0, 0).setDepth(20000);
      const bg = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x22120f, 0.7).setInteractive();
      const en = !!this.cfg.endless;
      const pw = 380, ph = en ? 420 : 330;
      const box = this.add.image(GAME_W / 2, GAME_H / 2 - 20 + (en ? 40 : 0), infoBox(this, pw, ph)).setDisplaySize(pw, ph);
      const title = this.add.text(GAME_W / 2, GAME_H / 2 - 130, 'Tạm dừng', { fontFamily: FONT_TITLE, fontSize: '42px', color: '#fff1dc', stroke: '#22120f', strokeThickness: 3 }).setOrigin(0.5);
      const mk = (y: number, label: string, cb: () => void, tone: 'red' | 'brown') => {
        const b = this.add.container(GAME_W / 2, y, [
          this.add.image(0, 0, capsule(this, 260, 62, tone)).setDisplaySize(260, 62),
          this.add.text(0, -1, label, { fontFamily: FONT_TITLE, fontSize: '26px', color: '#fff1dc', stroke: '#22120f', strokeThickness: 2 }).setOrigin(0.5),
        ]).setSize(260, 62).setInteractive({ useHandCursor: true });
        b.on('pointerdown', (_p: unknown, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
          ev.stopPropagation();
          cb();
        });
        return b;
      };
      c.add([bg, box, title, mk(GAME_H / 2 - 30, 'Tiếp tục', () => this.togglePause(), 'red')]);
      if (en) c.add(mk(GAME_H / 2 + 60, 'Lưu & thoát', () => { this.togglePause(); this.cfg.onLeave?.(); }, 'brown'));
      c.add(mk(GAME_H / 2 + (en ? 150 : 60), en ? 'Kết thúc lượt' : 'Đầu hàng', () => {
        this.togglePause();
        this.world.surrender(0);
      }, 'brown'));
      this.pauseUi = c;
    } else {
      this.pauseUi?.destroy();
      this.pauseUi = undefined;
    }
  }

  /** PvP has no pause: the match keeps running behind this small menu */
  private pvpMenu() {
    if (this.pauseUi) { this.pauseUi.destroy(); this.pauseUi = undefined; return; }
    const c = this.add.container(0, 0).setDepth(20000);
    const bg = this.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W, GAME_H, 0x22120f, 0.55).setInteractive();
    const pw = 380, ph = 270;
    const box = this.add.image(GAME_W / 2, GAME_H / 2 - 20, infoBox(this, pw, ph)).setDisplaySize(pw, ph);
    const title = this.add.text(GAME_W / 2, GAME_H / 2 - 110, 'Trận PvP', { fontFamily: FONT_TITLE, fontSize: '40px', color: '#fff1dc', stroke: '#22120f', strokeThickness: 3 }).setOrigin(0.5);
    const mk = (y: number, label: string, cb: () => void, tone: 'red' | 'brown') => {
      const b = this.add.container(GAME_W / 2, y, [
        this.add.image(0, 0, capsule(this, 260, 62, tone)).setDisplaySize(260, 62),
        this.add.text(0, -1, label, { fontFamily: FONT_TITLE, fontSize: '26px', color: '#fff1dc', stroke: '#22120f', strokeThickness: 2 }).setOrigin(0.5),
      ]).setSize(260, 62).setInteractive({ useHandCursor: true });
      b.on('pointerdown', (_p: unknown, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => { ev.stopPropagation(); cb(); });
      return b;
    };
    c.add([bg, box, title, mk(GAME_H / 2 - 20, 'Tiếp tục', () => this.pvpMenu(), 'red'), mk(GAME_H / 2 + 70, 'Đầu hàng', () => { this.pvpMenu(); this.sync?.submit([1]); }, 'brown')]);
    this.pauseUi = c;
  }

  private finish() {
    if (this.ended) return;
    this.ended = true;
    this.hud.deselect();
    const r = this.world.result!;
    const won = r.winner === ME, lost = r.winner === 1 - ME;
    const text = won ? 'CHIẾN THẮNG' : lost ? 'THẤT BẠI' : 'HÒA';
    const col = won ? '#e1b486' : lost ? '#e8a19a' : '#f2d1b5';
    this.sync?.close();
    const banner = this.add.text(GAME_W / 2, GAME_H * 0.43, text, { fontFamily: FONT_TITLE, fontSize: '60px', color: col, stroke: '#22120f', strokeThickness: 7 })
      .setOrigin(0.5).setDepth(20000).setScale(0.3);
    this.tweens.add({ targets: banner, scale: 1, duration: 500, ease: 'Back.easeOut' });
    this.time.delayedCall(1900, () => this.cfg.onEnd(r, this.world));
  }
}

/** Five-pointed star (pentagram outline) squashed vertically by `sy` for ground decals. */
function starPath(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, rot: number, sy: number, color: number, alpha: number, width: number) {
  g.lineStyle(width, color, alpha);
  g.beginPath();
  for (let i = 0; i <= 5; i++) {
    const an = rot - Math.PI / 2 + (i * 2 * Math.PI * 2) / 5;
    const qx = x + Math.cos(an) * r, qy = y + Math.sin(an) * r * sy;
    if (i === 0) g.moveTo(qx, qy);
    else g.lineTo(qx, qy);
  }
  g.strokePath();
}

function rectPts(x: number, y: number, hw: number, hh: number, ang: number) {
  const c = Math.cos(ang), s = Math.sin(ang);
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => new Phaser.Math.Vector2(x + a * c - b * s, y + a * s + b * c));
}
