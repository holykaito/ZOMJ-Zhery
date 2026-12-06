// Short-lived combat visuals driven by simulation events. Everything is drawn into one Graphics
// per frame (cheap on phones); deaths use a few pooled images for smoke and paper dolls.
import Phaser from 'phaser';
import type { BattleEvent, FxKind } from '../core/events';
import { sx, sy, TILE, SIDE_COLORS, rel, angRel } from './layout';

interface Fx {
  kind: FxKind;
  t: number;
  dur: number;
  x: number;
  y: number;
  x2: number;
  y2: number;
  r: number;
  angle: number;
  spread: number;
  color: number;
  side: number;
  seed: number;
}

const DUR: Partial<Record<FxKind, number>> = {
  ring: 0.3, cone: 0.28, lightning: 0.22, wave: 0.6, flame: 0.25, petrify: 0.6, explode: 0.4, soulblast: 0.6, orb: 0.55, flag: 0.5, heal: 0.9,
  cleanse: 0.6, steal: 0.7, elixir: 1.1, notes: 1.1, roar: 0.8, spellcast: 0.7, knock: 0.3, swallow: 0.5, link: 0.35, reveal: 0.4, emerge: 0.5, spirit: 0.8,
  skybolt: 0.35, updraft: 0.8, sakura: 1.1, sonic: 0.5, slash: 0.42, gust: 0.6, suck: 0.45,
  petals: 0.6, featherfall: 1.0, shieldpulse: 0.6, swarmheal: 0.9, curse: 0.8, spin: 0.4, shieldpop: 0.55, splash: 0.5, charge: 0.45, revive: 0.8, dash: 0.4, featherburst: 0.75, claws: 0.35, puppet: 0.4, birdbloom: 1.1, sleepwave: 0.7, maplestorm: 0.9, thunderstorm: 1.8, thunderbolt: 1.0,
  shadowclone: 0.8, arrowrain: 0.75, starseal: 1.0, phoenix: 1.3, purify: 0.85, redsigil: 1.1, divinebeam: 0.75, meteorblast: 0.8, sonicpush: 0.6, thunderclaw: 0.55, dice: 1.1, mothswarm: 0.8, purplepour: 1.1, mourningflag: 0.7, meteorfall: 0.5, talismanburst: 0.6, fanspin: 0.5, healwave: 0.9, pierce: 0.4, moonmorph: 0.75, blackclaw: 0.4, breeze: 1.1, snowburst: 0.6, glow: 0.7,
};

export class FxLayer {
  private g: Phaser.GameObjects.Graphics;
  private list: Fx[] = [];
  reduced = false;

  constructor(private scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(4000);
  }

  handle(e: BattleEvent) {
    if (e.type === 'fx') {
      if (this.reduced && (e.fx === 'ring' || e.fx === 'reveal' || e.fx === 'link')) return;
      this.list.push({
        kind: e.fx, t: -(e.delay ?? 0), dur: DUR[e.fx] ?? 0.4, x: e.x, y: e.y, x2: e.x2 ?? e.x, y2: e.y2 ?? e.y, r: e.r ?? 1,
        angle: angRel(e.angle ?? 0), spread: e.spread ?? 0.5, color: e.color ?? SIDE_COLORS[rel(e.side ?? 0)], side: e.side ?? 0, seed: Math.random() * 1000,
      });
      if (e.fx === 'elixir' || e.fx === 'steal') this.floatText(e.x2 ?? e.x, (e.y2 ?? e.y) - 1, '+1 🔥', '#d7b8ff');
      if (e.fx === 'spirit') this.floatText(e.x, e.y - 1.2, 'Linh hồn!', '#cfe6ff');
    } else if (e.type === 'death') {
      this.death(e.x, e.y, e.kind, e.flying);
    }
  }

  /** Bubble flash when a unit gains a shield. */
  shieldPop(x: number, y: number, size: number) {
    this.list.push({ kind: 'shieldpop', t: 0, dur: DUR.shieldpop ?? 0.55, x, y, x2: x, y2: y, r: size, angle: 0, spread: 0, color: 0x5fe0d0, side: 0, seed: 0 });
  }

  /** Pastel "+" signs over a unit that was just healed. */
  healPlus(x: number, y: number) {
    this.list.push({ kind: 'heal', t: 0, dur: DUR.heal ?? 0.8, x, y, x2: x, y2: y, r: 1, angle: 0, spread: 0, color: 0xb5f5c8, side: 0, seed: Math.random() * 1000 });
  }

  floatText(x: number, y: number, text: string, color: string, size = 16) {
    const t = this.scene.add.text(sx(x), sy(y), text, { fontFamily: 'sans-serif', fontSize: `${size}px`, color, stroke: '#1a1020', strokeThickness: 3, fontStyle: 'bold' })
      .setOrigin(0.5).setDepth(6000);
    this.scene.tweens.add({ targets: t, y: t.y - 28, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  /** Magic smoke puff, then a paper doll that floats up and fades away. */
  death(x: number, y: number, kind: string, flying: boolean) {
    const px = sx(x), py = sy(y) - (flying ? 26 : 8);
    const n = kind === 'tower' ? 14 : this.reduced ? 3 : 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = this.scene.add.image(px, py, 'puff').setDepth(5000).setTint(i % 2 ? 0xd9c8ff : 0xffffff).setAlpha(0.9).setScale(kind === 'tower' ? 1.4 : 0.7);
      p.setBlendMode(Phaser.BlendModes.ADD);
      const d = (kind === 'tower' ? 50 : 18) + Math.random() * 10;
      this.scene.tweens.add({ targets: p, x: px + Math.cos(a) * d, y: py + Math.sin(a) * d * 0.7 - 8, scale: p.scale * 1.8, alpha: 0, duration: 520, ease: 'Quad.easeOut', onComplete: () => p.destroy() });
    }
    if (kind === 'tower') return;
    const doll = this.scene.add.image(px, py, 'paperdoll').setDepth(5001).setScale(0.6).setAlpha(0);
    this.scene.tweens.add({ targets: doll, alpha: 1, duration: 150 });
    this.scene.tweens.add({
      targets: doll, y: py - 30, angle: Phaser.Math.Between(-25, 25), alpha: { from: 1, to: 0 }, delay: 250, duration: 1300, ease: 'Sine.easeIn',
      onComplete: () => doll.destroy(),
    });
  }

  update(dt: number) {
    const g = this.g;
    g.clear();
    for (const f of this.list) {
      f.t += dt;
      if (f.t < 0) continue;
      const k = Math.min(1, f.t / f.dur);
      const a = 1 - k;
      const x = sx(f.x), y = sy(f.y), x2 = sx(f.x2), y2 = sy(f.y2), r = f.r * TILE;
      switch (f.kind) {
        case 'ring':
          g.lineStyle(3, f.color, 0.7 * a).strokeCircle(x, y, r * (0.6 + 0.4 * k));
          break;
        case 'cone': {
          g.fillStyle(f.color, 0.35 * a);
          g.slice(x, y, r, f.angle - f.spread, f.angle + f.spread, false).fillPath();
          g.lineStyle(2, 0xffffff, 0.5 * a);
          g.beginPath();
          g.arc(x, y, r * (0.7 + 0.3 * k), f.angle - f.spread, f.angle + f.spread);
          g.strokePath();
          break;
        }
        case 'lightning': {
          g.lineStyle(3, f.color, a);
          g.beginPath();
          g.moveTo(x, y);
          const segs = 6;
          for (let i = 1; i < segs; i++) {
            const t = i / segs;
            const j = Math.sin(f.seed + i * 3.1 + f.t * 40) * 7;
            g.lineTo(x + (x2 - x) * t + j, y + (y2 - y) * t - j * 0.5);
          }
          g.lineTo(x2, y2);
          g.strokePath();
          g.lineStyle(1, 0xffffff, a).strokePath();
          break;
        }
        case 'wave':
          g.lineStyle(5, f.color === SIDE_COLORS[rel(f.side)] ? 0x7fe0ff : f.color, 0.75 * a).strokeCircle(x, y, r * k);
          g.fillStyle(0x7fe0ff, 0.15 * a).fillCircle(x, y, r * k);
          break;
        case 'flame': {
          for (let i = 0; i < 6; i++) {
            const t = (i / 6 + f.t * 3) % 1;
            g.fillStyle(i % 2 ? 0xffb020 : 0xff5a1a, 0.8 * a).fillCircle(x + (x2 - x) * t, y + (y2 - y) * t, 4 + t * 6);
          }
          break;
        }
        case 'petrify':
          g.fillStyle(0xa8a294, 0.35 * a).fillCircle(x, y, r);
          g.lineStyle(3, 0x6d6a66, a).strokeCircle(x, y, r * (0.4 + 0.6 * k));
          break;
        case 'explode':
          g.fillStyle(f.color === SIDE_COLORS[rel(f.side)] ? 0xff9a3c : f.color, 0.6 * a).fillCircle(x, y, r * (0.5 + 0.5 * k));
          break;
        case 'soulblast': {
          // blue soul explosion: expanding ring, glow and rising wisps
          const R = r * (0.4 + 0.6 * Math.min(1, k * 2));
          g.fillStyle(0x2a6ad8, 0.35 * a).fillCircle(x, y, R);
          g.fillStyle(0x7fe8ff, 0.5 * a).fillCircle(x, y, R * 0.6);
          g.lineStyle(3, 0xd8fbff, 0.9 * a).strokeCircle(x, y, R);
          for (let i = 0; i < 6; i++) {
            const an = f.seed + i * 1.047, d = R * (0.3 + 0.6 * k);
            g.fillStyle(0xbff6ff, 0.85 * a).fillEllipse(x + Math.cos(an) * d, y + Math.sin(an) * d - k * 20, 4, 8);
          }
          break;
        }
        case 'orb': {
          // Tỳ Mộc Đồng Tử: pink-purple sphere that swells, holds, then fades; shaded so it reads as a ball
          const rr = r * (0.4 + 0.6 * Math.sqrt(Math.min(1, k * 1.6)));
          const al = k < 0.45 ? 1 : (1 - k) / 0.55;
          g.fillStyle(0x5a0f86, 0.55 * al).fillCircle(x, y + rr * 0.04, rr * 1.06);
          g.fillStyle(0x9b2bd6, 0.85 * al).fillCircle(x, y, rr);
          g.fillStyle(0xd040d8, 0.85 * al).fillCircle(x - rr * 0.1, y - rr * 0.12, rr * 0.78);
          g.fillStyle(0xff7ad8, 0.8 * al).fillCircle(x - rr * 0.22, y - rr * 0.26, rr * 0.5);
          g.fillStyle(0xffd6f4, 0.85 * al).fillCircle(x - rr * 0.33, y - rr * 0.4, rr * 0.2);
          g.lineStyle(3, 0xffb4ee, 0.95 * al).strokeCircle(x, y, rr);
          g.lineStyle(2, 0xe070ff, 0.6 * al).strokeCircle(x, y, rr * (1.1 + 0.25 * k));
          break;
        }
        case 'heal': {
          // pastel-green "+" signs drifting up and fading
          if (x2 !== x || y2 !== y) g.lineStyle(2, 0xa8f0c0, 0.5 * a).lineBetween(x2, y2 - 10, x, y - 10);
          for (let i = 0; i < 4; i++) {
            const ox = Math.sin(f.seed + i * 2.1) * 14, delay = i * 0.1;
            const kk = Math.max(0, Math.min(1, (k - delay) / (1 - delay)));
            if (kk <= 0) continue;
            const al = Math.min(1, kk * 5) * (1 - kk * kk);
            const px = x + ox, py = y - 34 - kk * 26 - i * 4, s = 7 - (i % 2) * 1.5;
            g.fillStyle(0x3d7a52, al * 0.6);
            g.fillRect(px - s * 0.35 - 1, py - s - 1, s * 0.7 + 2, s * 2 + 2);
            g.fillRect(px - s - 1, py - s * 0.35 - 1, s * 2 + 2, s * 0.7 + 2);
            g.fillStyle(0xb5f5c8, al);
            g.fillRect(px - s * 0.35, py - s, s * 0.7, s * 2);
            g.fillRect(px - s, py - s * 0.35, s * 2, s * 0.7);
          }
          break;
        }
        case 'cleanse':
          g.lineStyle(3, 0xfff3a0, 0.7 * a).strokeCircle(x, y, r * k);
          g.lineStyle(2, 0x6be3ff, 0.5 * a).strokeCircle(x, y, r * k * 0.8);
          break;
        case 'steal': {
          const px = x + (x2 - x) * k, py = y + (y2 - y) * k - Math.sin(k * Math.PI) * 30;
          g.fillStyle(0xa05bff, 0.9).fillCircle(px, py, 6);
          g.fillStyle(0xffffff, 0.8).fillCircle(px, py, 2.5);
          break;
        }
        case 'elixir': {
          // Hỏa Linh: the totem flares up and blue-green spirit fires float out of it
          const fl = Math.sin(Math.min(1, k * 1.6) * Math.PI);
          g.fillStyle(0xffe9a0, 0.5 * fl).fillCircle(x, y - 22, 34);
          g.fillStyle(0xffffff, 0.55 * fl).fillCircle(x, y - 22, 18);
          for (let i = 0; i < 5; i++) {
            const an = f.seed + i * 1.26, rr = 10 + k * 30, wx = x + Math.cos(an) * rr, wy = y - 20 - k * 34 + Math.sin(an) * rr * 0.4 - (i % 2) * 8;
            g.fillStyle(0x2affc0, 0.35 * a).fillCircle(wx, wy, 8);
            g.fillStyle(0x4ad8ff, 0.9 * a).fillCircle(wx, wy, 4.5);
            g.fillStyle(0x4ad8ff, 0.9 * a).fillTriangle(wx - 3.5, wy - 2, wx + 3.5, wy - 2, wx, wy - 12);
            g.fillStyle(0xe8ffff, a).fillCircle(wx, wy + 0.5, 2);
          }
          break;
        }
        case 'notes':
          // Hồ Điệp Tinh: pink music notes rising over the healed ally
          for (let i = 0; i < 3; i++) {
            const ph = Math.min(1, k * 1.15 + i * 0.12), nx = x + (i - 1) * 11 + Math.sin(ph * 6 + i) * 4, ny = y - 18 - ph * 34 - i * 3;
            g.fillStyle(f.color || 0xff9ad8, a).fillEllipse(nx, ny, 7, 5);
            g.lineStyle(1.8, f.color || 0xff9ad8, a).lineBetween(nx + 3, ny, nx + 3, ny - 12).lineBetween(nx + 3, ny - 12, nx + 8, ny - 8);
          }
          break;
        case 'roar':
          g.lineStyle(4, f.color, 0.8 * a).strokeEllipse(x, y, r * 2 * Math.min(1, k * 1.5), r * 2 * Math.min(1, k * 1.5));
          g.lineStyle(2, 0xffffff, 0.7 * a).strokeEllipse(x, y, r * 1.4 * Math.min(1, k * 1.5), r * 0.87 * Math.min(1, k * 1.5));
          g.fillStyle(f.color, 0.14 * a).fillEllipse(x, y, r * 2, r * 2);
          break;
        case 'spellcast':
          g.fillStyle(f.color, 0.25 * a).fillCircle(x, y, r);
          g.lineStyle(3, f.color, 0.9 * a).strokeCircle(x, y, r * (0.85 + 0.15 * k));
          break;
        case 'knock':
          g.fillStyle(0xd8cbb0, 0.5 * a).fillCircle(x, y + 6, 10 * (1 + k));
          break;
        case 'swallow':
          for (let i = 0; i < 3; i++) g.lineStyle(2, 0x1f8f8a, a).strokeCircle(x, y - 10, (14 - i * 4) * (1 - k * 0.7));
          break;
        case 'link':
          g.lineStyle(f.color ? 3 : 2, f.color || 0x9ff0ff, 0.8 * a).lineBetween(x, y - 10, x2, y2 - 10);
          break;
        case 'reveal':
          g.lineStyle(2, f.color, 0.8 * a).strokeCircle(x, y - 12, 10 + k * 10);
          break;
        case 'emerge':
          for (let i = 0; i < 6; i++) {
            const an = (i / 6) * Math.PI * 2;
            g.fillStyle(0x7a5a32, a).fillCircle(x + Math.cos(an) * 14 * k, y + Math.sin(an) * 8 * k, 4);
          }
          break;
        case 'spirit':
          g.lineStyle(3, 0x9fd0ff, a).strokeCircle(x, y - 10, 12 + k * 16);
          break;
        case 'flag':
          g.lineStyle(3, 0xffffff, a).strokeCircle(x, y, r * k);
          break;
        case 'skybolt': {
          // lightning from the sky onto the target, then a flash on the ground
          const top = y - 150;
          for (const [w2, col] of [[6, f.color], [2, 0xffffff]] as const) {
            g.lineStyle(w2, col, a);
            g.beginPath();
            g.moveTo(x + Math.sin(f.seed) * 20, top);
            for (let i = 1; i < 7; i++) {
              const t = i / 7;
              g.lineTo(x + Math.sin(f.seed + i * 2.3) * 14 * (1 - t), top + (y - 8 - top) * t);
            }
            g.lineTo(x, y - 8);
            g.strokePath();
          }
          g.fillStyle(0xfff6c0, 0.55 * a).fillEllipse(x, y, 46 * (0.6 + k), 18 * (0.6 + k));
          break;
        }
        case 'updraft': {
          // swirling wind lifting off around the unit
          for (let i = 0; i < 5; i++) {
            const ph = f.seed + i * 1.26;
            const rise = k * 46 + i * 6;
            const rr = r * (0.7 - k * 0.3) * (1 - i * 0.08);
            g.lineStyle(2.5, i % 2 ? 0xd8fff0 : 0x9dffc8, 0.75 * a);
            g.beginPath();
            g.arc(x, y - rise, rr, ph + f.t * 9, ph + f.t * 9 + 2.2);
            g.strokePath();
          }
          g.fillStyle(0x9dffc8, 0.12 * a).fillEllipse(x, y, r * 2, r * 0.8);
          break;
        }
        case 'sakura': {
          // light column with cherry petals drifting down; r = 1 main target, 0.5 shared heal
          const big = f.r >= 1;
          const h = big ? 70 : 34, wdt = big ? 22 : 12;
          const fade = Math.min(1, (1 - k) * 2.2);
          g.fillStyle(0xfff3fa, (big ? 0.35 : 0.22) * fade).fillRect(x - wdt / 2, y - h, wdt, h);
          g.fillStyle(0xffffff, (big ? 0.45 : 0.25) * fade).fillRect(x - wdt / 6, y - h, wdt / 3, h);
          g.fillStyle(0xffd6ea, (big ? 0.4 : 0.25) * fade).fillEllipse(x, y, wdt * 2.2, wdt * 0.8);
          const n = big ? 9 : 4;
          for (let i = 0; i < n; i++) {
            const ph = f.seed + i * 2.17;
            const px = x + Math.sin(ph) * (big ? 22 : 12) + Math.sin(f.t * 4 + ph) * 5;
            const py = y - h * (1 - ((k + (i / n) * 0.6) % 1));
            g.fillStyle(i % 3 ? 0xffb7d5 : 0xffe4f0, fade).fillEllipse(px, py, big ? 6 : 4, big ? 3.5 : 2.5);
          }
          break;
        }
        case 'suck': {
          // soul wisps pulled from the edge of the cone into the lantern
          g.fillStyle(f.color, 0.12 * a);
          g.slice(x, y, r, f.angle - f.spread, f.angle + f.spread, false).fillPath();
          for (let i = 0; i < 10; i++) {
            const ph = f.seed + i * 1.37;
            const an = f.angle + (Math.sin(ph) * 0.95) * f.spread;
            const prog = (k * 1.3 + (i % 5) * 0.17) % 1; // 0 at the rim -> 1 at the lantern
            const rr = r * (1 - prog);
            const qx = x + Math.cos(an) * rr, qy = y - 10 * prog + Math.sin(an) * rr;
            const tail = 9 * (1 - prog * 0.5);
            g.lineStyle(2, 0xd8fbff, 0.8 * a * (0.3 + prog)).lineBetween(qx, qy, qx + Math.cos(an) * tail, qy + Math.sin(an) * tail);
            g.fillStyle(0xbff4ff, 0.9 * a).fillCircle(qx, qy, 2.4);
          }
          break;
        }
        case 'gust': {
          // fast pink wind sweeping through the area
          g.fillStyle(0xffb8dc, 0.16 * a).fillCircle(x, y, r);
          for (let i = 0; i < 9; i++) {
            const ph = f.seed + i * 1.9;
            const yy = y + Math.sin(ph) * r * 0.75;
            const span = Math.sqrt(Math.max(0, r * r - (yy - y) ** 2));
            const head = x - span + (k * 1.6 + (i % 3) * 0.2) * span * 2;
            const len = 18 + (i % 3) * 8;
            g.lineStyle(i % 2 ? 2 : 3, i % 2 ? 0xffffff : 0xff8cc6, 0.85 * a);
            g.beginPath();
            g.arc(Math.min(head, x + span) - len / 2, yy, len / 2, Math.PI * 1.1, Math.PI * 1.9);
            g.strokePath();
          }
          g.lineStyle(2, 0xff8cc6, 0.7 * a).strokeCircle(x, y, r * (0.9 + 0.1 * k));
          break;
        }
        case 'sonic':
          for (let i = 0; i < 3; i++) {
            const kk = Math.min(1, k + i * 0.18);
            g.lineStyle(3 - i * 0.6, f.color, 0.8 * (1 - kk)).strokeEllipse(x, y - 4, r * 2 * kk, r * 2 * kk);
          }
          break;
        case 'slash': {
          // big 180° scythe sweep: dark trail wedge, bright blade edge, sparks at the end
          const sweep = Math.min(1, k * 2.2), fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
          const start = f.angle - f.spread, span = f.spread * 2, end = start + span * sweep;
          const cy = y - 6, R = r * 0.95;
          const segs = 10;
          for (let i = 0; i < segs; i++) {
            const a0 = start + (end - start) * (i / segs), a1 = start + (end - start) * ((i + 1) / segs);
            const w2 = (i + 1) / segs;
            g.fillStyle(0x2a1238, 0.32 * w2 * fade);
            g.slice(x, cy, R, a0, a1, false).fillPath();
          }
          g.lineStyle(9, 0x120818, 0.55 * fade);
          g.beginPath(); g.arc(x, cy, R, start, end); g.strokePath();
          g.lineStyle(4, 0xb06bff, 0.95 * fade);
          g.beginPath(); g.arc(x, cy, R, Math.max(start, end - span * 0.55), end); g.strokePath();
          g.lineStyle(2, 0xf4e8ff, fade);
          g.beginPath(); g.arc(x, cy, R + 1, Math.max(start, end - span * 0.25), end); g.strokePath();
          // blade at the leading edge
          const bx = x + Math.cos(end) * R, by = cy + Math.sin(end) * R;
          g.lineStyle(3, 0xf4e8ff, 0.9 * fade).lineBetween(x + Math.cos(end) * R * 0.45, cy + Math.sin(end) * R * 0.45, bx, by);
          if (sweep >= 1) {
            for (let i = 0; i < 6; i++) {
              const an = end + (i - 2.5) * 0.35, d0 = R * (0.9 + 0.5 * (k - 0.45));
              g.lineStyle(2, 0xd9b8ff, 0.8 * fade).lineBetween(x + Math.cos(an) * d0, cy + Math.sin(an) * d0, x + Math.cos(an) * (d0 + 8), cy + Math.sin(an) * (d0 + 8));
            }
          }
          break;
        }
        case 'thunderstorm': {
          // dark cloud gathering above, crackling ring on the ground
          const inA = Math.min(1, k * 4) * (k > 0.7 ? (1 - k) / 0.3 : 1);
          const cyy = y - 120;
          for (let i = 0; i < 7; i++) {
            const ox = (i - 3) * r * 0.32, oy = Math.sin(f.seed + i * 1.7) * 8;
            g.fillStyle(i % 2 ? 0x2b2540 : 0x3a3358, 0.85 * inA).fillCircle(x + ox, cyy + oy, r * 0.32 + (i % 3) * 5);
          }
          g.fillStyle(0x8f80d8, 0.25 * inA).fillEllipse(x, cyy + 14, r * 2.2, 18);
          g.fillStyle(0xb8a8ff, 0.16 * inA).fillCircle(x, y, r);
          g.lineStyle(3, 0xd8ccff, 0.85 * inA);
          g.beginPath();
          const n = 28, tick = Math.floor(f.t / 0.07);
          for (let i = 0; i <= n; i++) {
            const an = (i / n) * Math.PI * 2, jr = r * (1 + Math.sin(f.seed + i * 3.1 + tick * 1.7) * 0.05);
            if (i === 0) g.moveTo(x + Math.cos(an) * jr, y + Math.sin(an) * jr * 0.6); else g.lineTo(x + Math.cos(an) * jr, y + Math.sin(an) * jr * 0.6);
          }
          g.strokePath();
          if (k < 0.15) g.fillStyle(0xffffff, 0.35 * (1 - k / 0.15)).fillCircle(x, y, r * 1.2);
          break;
        }
        case 'thunderbolt': {
          // a flickering bolt from the cloud (reshaped every few frames) + ground impact burst
          const top = y - 125, tick = Math.floor(f.t / 0.06);
          const on = k < 0.55 ? (tick % 3 !== 2 ? 1 : 0.35) : (1 - k) / 0.45;
          const wob = (j: number) => Math.sin(f.seed + j * 2.3 + tick * 1.9) * 16;
          for (const [w2, col, al] of [[12, 0x8f80ff, 0.35], [6, f.color, 0.9], [2.5, 0xffffff, 1]] as const) {
            g.lineStyle(w2, col, al * on);
            g.beginPath();
            g.moveTo(x + wob(0), top);
            for (let i = 1; i < 8; i++) { const t2 = i / 8; g.lineTo(x + wob(i) * (1 - t2), top + (y - 8 - top) * t2); }
            g.lineTo(x, y - 8);
            g.strokePath();
          }
          const rr = 18 * f.r + 30 * f.r * k;
          g.fillStyle(0xfff6c0, 0.6 * (1 - k)).fillEllipse(x, y, rr * 2, rr * 0.8);
          g.lineStyle(3, 0xd8ccff, 0.9 * (1 - k)).strokeEllipse(x, y, rr * 2.4, rr);
          for (let i = 0; i < 6; i++) {
            const an = f.seed + i * 1.05, d0 = 8 + k * 26 * f.r;
            g.lineStyle(2, 0xffffff, 0.9 * (1 - k)).lineBetween(x + Math.cos(an) * d0, y + Math.sin(an) * d0 * 0.5, x + Math.cos(an) * (d0 + 7), y + Math.sin(an) * (d0 + 7) * 0.5);
          }
          break;
        }
        case 'blackclaw': {
          // three black claw gashes ripped across the target
          const kk = Math.min(1, k * 2.4), fade = k < 0.5 ? 1 : 1 - (k - 0.5) / 0.5;
          for (let i = 0; i < 3; i++) {
            const off = (i - 1) * 7;
            const ax = x + off * 0.8 - 12, ay = y - 30 + off * 0.3;
            const bx = ax + 24 * kk, by = ay + 26 * kk;
            g.lineStyle(5, 0x0b0b10, 0.9 * fade).lineBetween(ax, ay, bx, by);
            g.lineStyle(2, 0x4a4a58, 0.8 * fade).lineBetween(ax + 1, ay, bx + 1, by - 1);
          }
          break;
        }
        case 'breeze': {
          // gentle curling streaks drifting across the area, no hard ring or fill
          for (let i = 0; i < 7; i++) {
            const ph = f.seed + i * 2.1;
            const yy = y + Math.sin(ph) * r * 0.55;
            const span = Math.sqrt(Math.max(0, r * r - (yy - y) ** 2)) * 0.9;
            const head = x - span + (k * 1.2 + (i % 4) * 0.1) * span * 2;
            const al = Math.sin(Math.min(1, k * 1.05) * Math.PI) * 0.55;
            const len = 14 + (i % 3) * 7;
            for (let j = 0; j < 4; j++) {
              g.lineStyle(1.4, i % 2 ? 0xffffff : 0xd8f4ee, al * ((j + 1) / 4));
              g.beginPath();
              g.arc(Math.min(head, x + span) - len / 2 + j * 3, yy + Math.sin(k * 6 + i) * 3, len / 2, Math.PI * (1.15 + j * 0.05), Math.PI * (1.7 + j * 0.05));
              g.strokePath();
            }
          }
          break;
        }
        case 'snowburst': {
          g.fillStyle(0xe8f6ff, 0.35 * a).fillEllipse(x, y, r * 2 * (0.4 + 0.6 * k), r * 2 * (0.4 + 0.6 * k));
          g.lineStyle(2, 0xffffff, 0.8 * a).strokeEllipse(x, y, r * 2 * (0.3 + 0.7 * k), r * 2 * (0.3 + 0.7 * k));
          for (let i = 0; i < 12; i++) {
            const an = f.seed + i * 0.52, d0 = r * (0.2 + 0.9 * k) * (0.7 + (i % 3) * 0.15);
            g.fillStyle(i % 2 ? 0xffffff : 0xbfe6ff, 0.95 * a).fillCircle(x + Math.cos(an) * d0, y - 8 * k + Math.sin(an) * d0 * 0.6, 2.6 * (1 - k * 0.5));
          }
          break;
        }
        case 'glow': {
          // soft golden pulse
          g.fillStyle(f.color, 0.3 * a).fillEllipse(x, y - 8, r * TILE * 1.6 * (0.6 + 0.8 * k), r * TILE * 2 * (0.6 + 0.8 * k));
          g.lineStyle(2, 0xfff0a0, 0.7 * a).strokeEllipse(x, y - 8, r * TILE * 1.6 * (0.6 + 0.8 * k), r * TILE * 2 * (0.6 + 0.8 * k));
          break;
        }
        case 'petals': {
          // cherry petals whirling outward around Anh Hoa Yêu
          g.fillStyle(0xffd6ea, 0.12 * a).fillCircle(x, y, r);
          for (let i = 0; i < 14; i++) {
            const an = f.seed + i * 0.45 + k * 4;
            const rr = r * (0.25 + 0.75 * ((k + (i % 4) * 0.12) % 1));
            const qx = x + Math.cos(an) * rr, qy = y - 8 + Math.sin(an) * rr;
            g.fillStyle(i % 3 ? 0xffb7d5 : 0xfff0f6, 0.95 * a).fillEllipse(qx, qy, 6, 3.5);
          }
          break;
        }
        case 'featherfall': {
          // pale feathers drifting down over the area
          g.fillStyle(0xd8f0ff, 0.1 * a).fillEllipse(x, y, r * 2 * k, r * 2 * 0.6 * k);
          for (let i = 0; i < 16; i++) {
            const an = f.seed + i * 2.399, rr = r * 0.9 * (((i * 0.37) % 1) * 0.8 + 0.2);
            const fall = Math.min(1, k * 1.2 - (i % 5) * 0.05);
            const fx2 = x + Math.cos(an) * rr + Math.sin(f.t * 5 + i) * 5;
            const fy2 = y + Math.sin(an) * rr * 0.55 - 46 * (1 - Math.max(0, fall));
            g.fillStyle(i % 2 ? 0xffffff : 0x9fd0ff, 0.95 * a).fillEllipse(fx2, fy2, 3.4, 9);
            g.lineStyle(1, 0x5a8ad8, 0.7 * a).lineBetween(fx2, fy2 - 4, fx2, fy2 + 4);
          }
          break;
        }
        case 'shieldpulse':
          g.lineStyle(3, 0x7fd3ff, 0.8 * a).strokeEllipse(x, y, r * 2 * (0.3 + 0.7 * k), r * 2 * (0.3 + 0.7 * k));
          g.fillStyle(0xbfe9ff, 0.12 * a).fillEllipse(x, y, r * 2 * k, r * 2 * k);
          break;
        case 'swarmheal': {
          // glowing healer bugs drifting up over the area
          g.fillStyle(0x9dff7a, 0.1 * a).fillEllipse(x, y, r * 2, r * 2);
          g.lineStyle(2, 0x9dff7a, 0.6 * a).strokeEllipse(x, y, r * 2 * (0.6 + 0.4 * k), r * 2 * (0.6 + 0.4 * k));
          for (let i = 0; i < 12; i++) {
            const ph = f.seed + i * 2.3;
            const qx = x + Math.cos(ph) * r * (0.2 + 0.7 * ((i * 0.37) % 1)) + Math.sin(f.t * 6 + i) * 4;
            const qy = y + Math.sin(ph) * r * 0.5 - k * 30;
            g.fillStyle(0xe8ff9a, 0.9 * a).fillCircle(qx, qy, 2.2);
            g.fillStyle(0x9dff7a, 0.35 * a).fillCircle(qx, qy, 5);
          }
          break;
        }
        case 'curse': {
          // Ngọc Tảo Tiền: fox fire bursting up out of the ground
          const R = r * 1.1;
          const rise = Math.min(1, k / 0.45), fade = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
          g.fillStyle(0x7a3fd9, 0.35 * fade).fillEllipse(x, y, R * 2 * (0.5 + 0.5 * rise), R * 0.9 * (0.5 + 0.5 * rise));
          g.lineStyle(2, 0xd890ff, 0.7 * fade).strokeEllipse(x, y, R * 2 * (0.6 + 0.5 * k), R * 0.9 * (0.6 + 0.5 * k));
          const n = 7;
          for (let i = 0; i < n; i++) {
            const an = f.seed + i * 2.399, d = R * 0.75 * Math.sqrt(((i * 0.618 + f.seed) % 1));
            const fx = x + Math.cos(an) * d, fy = y + Math.sin(an) * d * 0.45;
            const delay = (i % 3) * 0.08, kk = Math.max(0, Math.min(1, (k - delay) / 0.5));
            if (kk <= 0) continue;
            const h = (26 + (i % 3) * 10) * (0.3 + 0.7 * kk) * (1 + (1 - fade) * 0.4);
            const lift = (1 - fade) * 18;
            const sway = Math.sin(f.seed * 3 + i + k * 10) * 5;
            const al = fade * Math.min(1, kk * 3);
            for (const [rr, col, aa] of [[8, 0x6a2ad9, 0.6], [5.5, 0xc07bff, 0.85], [2.8, 0xfff0ff, 1]] as const) {
              const by = fy - lift - rr * 0.6;
              g.fillStyle(col, aa * al);
              g.fillCircle(fx, by, rr);
              g.fillTriangle(fx - rr, by, fx + rr, by, fx + sway, by - h * (rr / 8) - 4);
            }
          }
          if (k > 0.35) {
            const sk = (k - 0.35) / 0.65;
            for (let i = 0; i < 8; i++) {
              const an = -Math.PI / 2 + (i - 3.5) * 0.3, d0 = 20 + sk * 40;
              g.lineStyle(2, 0xf0d0ff, 0.8 * (1 - sk)).lineBetween(x + Math.cos(an) * d0 * 0.6, y - 10 + Math.sin(an) * d0, x + Math.cos(an) * (d0 + 8) * 0.6, y - 10 + Math.sin(an) * (d0 + 8));
            }
          }
          break;
        }
        case 'spin': {
          // Hắc Đồng Tử: two smooth crescent blades whirling once around the body
          const R = r, cy = y - 8, fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
          const head = f.angle + k * Math.PI * 2.2;
          g.fillStyle(0x2a1238, 0.18 * fade).fillEllipse(x, cy + 6, R * 2, R * 2);
          for (let b = 0; b < 2; b++) {
            const h0 = head + b * Math.PI;
            const segs = 14, len = 1.9;
            for (let i = 0; i < segs; i++) {
              const t0 = i / segs, t1 = (i + 1) / segs;
              const a0 = h0 - len * (1 - t0), a1 = h0 - len * (1 - t1);
              const wgt = t1 * t1;
              g.lineStyle(1 + 6 * wgt, 0x3a1a4a, 0.75 * wgt * fade);
              g.beginPath(); g.arc(x, cy, R * 0.92, a0, a1); g.strokePath();
              g.lineStyle(0.6 + 2.4 * wgt, 0xd9b8ff, 0.9 * wgt * fade);
              g.beginPath(); g.arc(x, cy, R * 0.95, a0, a1); g.strokePath();
            }
            g.fillStyle(0xf4e8ff, 0.9 * fade).fillCircle(x + Math.cos(h0) * R * 0.95, cy + Math.sin(h0) * R * 0.95, 2.2);
          }
          break;
        }
        case 'shieldpop': {
          // brief bubble when a shield is created (the amount itself lives on the HP bar)
          const R = r * TILE * 0.5, sc = 0.6 + 0.5 * Math.min(1, k * 3), al = 1 - k;
          g.fillStyle(0x8ff0ff, 0.28 * al).fillEllipse(x, y - R * 0.9, R * 2 * sc, R * 2.3 * sc);
          g.lineStyle(1.5, 0xe8ffff, 0.9 * al).strokeEllipse(x, y - R * 0.9, R * 2 * sc, R * 2.3 * sc);
          g.fillStyle(0xffffff, 0.5 * al).fillCircle(x + R * 0.45 * sc, y - R * 0.5 * sc, R * 0.12);
          g.fillStyle(0xffffff, 0.35 * al).fillEllipse(x - R * 0.35 * sc, y - R * 0.9 - R * 0.55 * sc, R * 0.6 * sc, R * 0.4 * sc);
          break;
        }
        case 'splash': {
          // big water ball bursting into droplets
          g.fillStyle(0x6fd0ff, 0.3 * a).fillEllipse(x, y, r * 2 * (0.5 + 0.5 * k), r * 2 * (0.5 + 0.5 * k));
          g.lineStyle(3, 0xd8f4ff, 0.8 * a).strokeEllipse(x, y, r * 2 * (0.4 + 0.6 * k), r * 2 * (0.4 + 0.6 * k));
          for (let i = 0; i < 10; i++) {
            const an = f.seed + i * 0.63;
            const d = r * (0.2 + 0.8 * k);
            g.fillStyle(0xbfe9ff, a).fillCircle(x + Math.cos(an) * d, y + Math.sin(an) * d - Math.sin(k * Math.PI) * 14, 2.6);
          }
          break;
        }
        case 'charge': {
          // dust streak along the charge path with an impact puff at the end
          g.lineStyle(10, 0xd8c8a0, 0.35 * a).lineBetween(x, y - 4, x2, y2 - 4);
          g.lineStyle(3, 0xfff0c0, 0.8 * a).lineBetween(x, y - 8, x2, y2 - 8);
          g.fillStyle(0xe8dcc0, 0.5 * a).fillCircle(x2, y2 - 4, 10 + k * 16);
          break;
        }
        case 'dash':
          for (let i = 0; i < 3; i++) {
            const o = (i - 1) * 5;
            g.lineStyle(2.5, i === 1 ? 0xe8f0b0 : f.color, 0.8 * a).lineBetween(x + o, y - 10 + o * 0.3, x2 + o * 0.3, y2 - 10);
          }
          break;
        case 'revive': {
          // rising flame/light pillar when a coffin or egg revives its unit
          g.fillStyle(0xffe9b0, 0.35 * a).fillRect(x - 12, y - 70 * (0.3 + k), 24, 70 * (0.3 + k));
          g.fillStyle(0xffffff, 0.45 * a).fillRect(x - 4, y - 70 * (0.3 + k), 8, 70 * (0.3 + k));
          g.lineStyle(2, 0xffd34d, 0.8 * a).strokeEllipse(x, y, 50 * (0.5 + k), 18 * (0.5 + k));
          break;
        }
        case 'puppet': {
          // Khôi Lỗi Sư: a wooden puppet lunges at the target on two strings from the master's hands
          const reach = f.r > 0 ? Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) : Math.min(1, k * 2.5);
          const back = k > 0.7 ? (k - 0.7) / 0.3 : 0;
          const m = reach * (1 - back);
          const qx = x + (x2 - x) * m, qy = y - 14 + (y2 - y) * m;
          g.lineStyle(1, 0xf4e6c0, 0.9 * a).lineBetween(x - 4, y - 26, qx - 4, qy - 10).lineBetween(x + 4, y - 26, qx + 4, qy - 10);
          g.fillStyle(0xb07a3c, a).fillCircle(qx, qy - 9, 4);
          g.fillStyle(0x8a3a2a, a).fillRect(qx - 4, qy - 5, 8, 9);
          g.lineStyle(2, 0xb07a3c, a).lineBetween(qx - 4, qy - 3, qx - 8, qy + 2).lineBetween(qx + 4, qy - 3, qx + 8, qy + 2).lineBetween(qx - 2, qy + 4, qx - 3, qy + 9).lineBetween(qx + 2, qy + 4, qx + 3, qy + 9);
          if (m > 0.9) g.fillStyle(0xfff0c0, 0.7 * a).fillCircle(x2, y2 - 12, 7);
          break;
        }
        case 'birdbloom': {
          // pink-violet birds bursting out of a flower, healing the area
          g.fillStyle(0xe08aff, 0.12 * a).fillEllipse(x, y, r * 2, r * 2);
          g.lineStyle(2, 0xffb8f0, 0.6 * a).strokeEllipse(x, y, r * 2 * (0.5 + 0.5 * k), r * 2 * (0.5 + 0.5 * k));
          for (let i = 0; i < 10; i++) {
            const an = f.seed + i * 0.63;
            const d = r * (0.15 + 0.85 * k);
            const bx = x + Math.cos(an) * d, by = y - 10 + Math.sin(an) * d - k * 18;
            const flap = Math.sin(f.t * 20 + i) * 4;
            g.lineStyle(2, i % 2 ? 0xffb8f0 : 0xc87aff, a).lineBetween(bx - 6, by - flap, bx, by).lineBetween(bx, by, bx + 6, by - flap);
          }
          break;
        }
        case 'sleepwave': {
          // soft violet dream rings spreading out
          for (let i = 0; i < 3; i++) {
            const kk = Math.min(1, k + i * 0.15);
            g.lineStyle(2.5 - i * 0.5, 0xd8c0ff, 0.7 * (1 - kk)).strokeEllipse(x, y, r * 2 * kk, r * 2 * kk);
          }
          g.fillStyle(0xb08aff, 0.12 * a).fillEllipse(x, y, r * 2 * k, r * 2 * k);
          break;
        }
        case 'maplestorm': {
          // red maple leaves whirling outward
          g.fillStyle(0xe0402a, 0.1 * a).fillEllipse(x, y, r * 2, r * 2);
          for (let i = 0; i < 18; i++) {
            const an = f.seed + i * 0.35 + k * 3;
            const d = r * (0.15 + 0.85 * ((k * 1.2 + (i % 5) * 0.1) % 1));
            const lx = x + Math.cos(an) * d, ly = y - 10 + Math.sin(an) * d;
            g.fillStyle(i % 3 ? 0xe0402a : 0xffa040, a);
            g.fillTriangle(lx, ly - 4, lx - 3.5, ly + 2, lx + 3.5, ly + 2);
          }
          break;
        }
        case 'claws': {
          // three fox-claw scratches, drawn one after another
          for (let i = 0; i < 3; i++) {
            const kk = Math.min(1, Math.max(0, k * 3 - i * 0.6));
            if (kk <= 0) continue;
            const ox = (i - 1) * 7;
            g.lineStyle(2.5, i % 2 ? 0xffffff : 0xff9ac8, a).lineBetween(x - 12 + ox, y - 30, x - 12 + ox + 22 * kk, y - 30 + 24 * kk);
          }
          break;
        }
        case 'shadowclone': {
          // dark violet smoke swirling in, an afterimage outline flickering
          const R = Math.max(18, r);
          for (let i = 0; i < 8; i++) {
            const an = f.seed + i * 0.785 + k * 4, d = R * (1 - k * 0.7);
            g.fillStyle(i % 2 ? 0x3a2458 : 0x6a4a9a, 0.5 * a).fillCircle(x + Math.cos(an) * d, y - 12 + Math.sin(an) * d * 0.5, 6 + 4 * (1 - k));
          }
          const fl = Math.floor(f.t / 0.07) % 2 ? 0.8 : 0.4;
          g.lineStyle(2, 0xd8c8ff, fl * a).strokeEllipse(x, y - 14, 18, 30);
          g.fillStyle(0x1a1030, 0.35 * a).fillEllipse(x, y + 2, R * 1.4, R * 0.5);
          break;
        }
        case 'arrowrain': {
          // a dense volley of arrows slanting down into the area, shadowed ground, arrows stuck in after landing
          g.fillStyle(0x3a2a10, 0.18 * a).fillEllipse(x, y, r * 2, r * 2);
          g.lineStyle(2, 0xd8c08a, 0.6 * a).strokeEllipse(x, y, r * 2, r * 2);
          for (let i = 0; i < 26; i++) {
            const ph = Math.min(1, k * 2.2 - (i % 7) * 0.09);
            if (ph <= 0) continue;
            const an = f.seed + i * 2.39, d = r * 0.95 * Math.sqrt(((i * 0.618) % 1));
            const gx = x + Math.cos(an) * d, gy = y + Math.sin(an) * d;
            if (ph < 1) {
              const ax = gx - 50 * (1 - ph), ay = gy - 190 * (1 - ph);
              g.lineStyle(5, 0xffffff, 0.25).lineBetween(ax - 9, ay - 34, ax, ay);
              g.lineStyle(3, 0x6a4420, 1).lineBetween(ax - 8, ay - 30, ax, ay);
              g.fillStyle(0xf4f4ff, 1).fillTriangle(ax + 1, ay + 3, ax - 5, ay - 6, ax + 3, ay - 8);
              g.fillStyle(0xe8d8a0, 1).fillTriangle(ax - 8, ay - 30, ax - 13, ay - 36, ax - 6, ay - 37);
            } else {
              g.lineStyle(3, 0x6a4420, Math.min(1, a * 1.5)).lineBetween(gx - 5, gy - 16, gx, gy);
              g.fillStyle(0xe8d8a0, Math.min(1, a * 1.5)).fillTriangle(gx - 5, gy - 16, gx - 9, gy - 20, gx - 3, gy - 21);
              g.fillStyle(0xc8b080, 0.6 * a).fillEllipse(gx, gy, 12, 5);
            }
          }
          break;
        }
        case 'starseal': {
          // blue pentagram seal drawn on the ground, sparkles falling into it
          const grow = Math.min(1, k * 3), R = r * grow, fadeS = k > 0.7 ? (1 - k) / 0.3 : 1;
          g.fillStyle(0x4a6ad8, 0.18 * fadeS).fillEllipse(x, y, R * 2, R * 2);
          g.lineStyle(2.5, 0x8fb0ff, 0.9 * fadeS).strokeEllipse(x, y, R * 2, R * 2);
          g.lineStyle(2, 0xd8e4ff, 0.85 * fadeS);
          g.beginPath();
          for (let i = 0; i <= 5; i++) {
            const an = -Math.PI / 2 + (i * 2 * Math.PI * 2) / 5 + f.t * 0.6;
            const px = x + Math.cos(an) * R * 0.92, py = y + Math.sin(an) * R * 0.57;
            if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.strokePath();
          for (let i = 0; i < 8; i++) {
            const ph = (k * 1.5 + i * 0.13) % 1;
            const an = f.seed + i * 0.8, d = R * 0.6;
            const px = x + Math.cos(an) * d, py = y + Math.sin(an) * d - 90 * (1 - ph);
            g.fillStyle(0xffffff, fadeS * 0.9).fillCircle(px, py, 2);
            g.lineStyle(1, 0xcfe0ff, fadeS * 0.8).lineBetween(px - 4, py, px + 4, py).lineBetween(px, py - 4, px, py + 4);
          }
          break;
        }
        case 'phoenix': {
          // golden phoenix wings opening over the area, feathers drifting down
          const open = Math.min(1, k * 2.5), fadeP = k > 0.6 ? (1 - k) / 0.4 : 1;
          const cy = y - 30;
          // two wings, each a fan of long feathers (ellipses) from the shoulder, tips curling up
          for (const sgn of [-1, 1]) {
            for (let i = 0; i < 8; i++) {
              const spread = (0.15 + i * 0.16) * open;
              const an = -Math.PI / 2 - sgn * (Math.PI / 2 - 0.25) * Math.min(1, spread * 1.2) + sgn * 0.0;
              const len = r * (1.15 - i * 0.07) * open;
              const ax = Math.cos(an) * len, ay = Math.sin(an) * len * 0.55 + i * 6;
              const mx = x + sgn * 10 + ax * 0.5, my = cy + ay * 0.5;
              const rot = Math.atan2(ay, ax);
              const col = i < 3 ? 0xd6f2ff : i < 6 ? 0x8ad4ff : 0x4aa8f0;
              const pts: { x: number; y: number }[] = [];
              for (let j = 0; j < 12; j++) {
                const th = (j / 12) * Math.PI * 2, ex = Math.cos(th) * len * 0.5, ey = Math.sin(th) * 5;
                pts.push({ x: mx + ex * Math.cos(rot) - ey * Math.sin(rot), y: my + ex * Math.sin(rot) + ey * Math.cos(rot) });
              }
              g.fillStyle(col, 0.85 * fadeP).fillPoints(pts as any, true);
              g.lineStyle(1, 0xffffff, 0.7 * fadeP).lineBetween(x + sgn * 10, cy + i * 3, x + sgn * 10 + ax, cy + ay);
            }
          }
          // body and head of the bird
          g.fillStyle(0x5ab8f5, 0.9 * fadeP).fillEllipse(x, cy + 10, 12, 26);
          g.fillStyle(0xbfe8ff, 0.95 * fadeP).fillCircle(x, cy - 6, 6);
          g.fillStyle(0xd6f2ff, 0.9 * fadeP).fillCircle(x, cy, 6);
          g.fillStyle(0x9fdcff, 0.15 * fadeP).fillEllipse(x, y, r * 2, r * 2);
          for (let i = 0; i < 10; i++) {
            const an = f.seed + i * 0.63, d = r * (0.2 + 0.7 * ((i * 0.37) % 1));
            const fx2 = x + Math.cos(an) * d + Math.sin(f.t * 3 + i) * 5, fy2 = y + Math.sin(an) * d - 40 * (1 - k);
            g.fillStyle(i % 2 ? 0x5ab8f5 : 0xbfe8ff, 0.9 * fadeP).fillEllipse(fx2, fy2, 3, 7);
          }
          break;
        }
        case 'purify': {
          // white-gold pillar of light with rising motes
          const pil = k < 0.25 ? k / 0.25 : 1 - (k - 0.25) / 0.75;
          g.fillStyle(0xfffbe0, 0.35 * pil).fillRect(x - r * 0.5, y - 160, r, 160);
          g.fillStyle(0xffffff, 0.5 * pil).fillRect(x - r * 0.2, y - 160, r * 0.4, 160);
          g.fillStyle(0xf4f0d0, 0.3 * pil).fillEllipse(x, y, r * 2, r * 2);
          g.lineStyle(2, 0x9ae0d0, 0.8 * pil).strokeEllipse(x, y, r * 2 * (0.8 + 0.2 * k), r * 2 * (0.8 + 0.2 * k));
          for (let i = 0; i < 12; i++) {
            const an = f.seed + i * 0.52, d = r * 0.8 * ((i * 0.41) % 1);
            g.fillStyle(i % 2 ? 0xffffff : 0xc8f5e8, a).fillCircle(x + Math.cos(an) * d, y + Math.sin(an) * d - k * (50 + i * 4), 2);
          }
          break;
        }
        case 'redsigil': {
          // blood-red talisman circle with runes, turning slowly
          const grow = Math.min(1, k * 4), fadeR = k > 0.7 ? (1 - k) / 0.3 : 1, R = r * grow;
          g.fillStyle(0x8a0a14, 0.2 * fadeR).fillEllipse(x, y, R * 2, R * 2);
          g.lineStyle(3, 0xe0202a, 0.9 * fadeR).strokeEllipse(x, y, R * 2, R * 2);
          g.lineStyle(1.5, 0xff6060, 0.8 * fadeR).strokeEllipse(x, y, R * 1.6, R * 1.0);
          const rot = f.t * 0.8;
          for (let sq = 0; sq < 2; sq++) {
            g.beginPath();
            for (let i = 0; i <= 4; i++) {
              const an = rot + sq * Math.PI / 4 + i * Math.PI / 2;
              const px = x + Math.cos(an) * R * 0.78, py = y + Math.sin(an) * R * 0.48;
              if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
            }
            g.lineStyle(1.5, 0xff4040, 0.8 * fadeR).strokePath();
          }
          for (let i = 0; i < 12; i++) {
            const an = -rot + i * (Math.PI / 6);
            const px = x + Math.cos(an) * R * 0.9, py = y + Math.sin(an) * R * 0.56;
            g.fillStyle(0x2a0508, 0.9 * fadeR).fillRect(px - 2, py - 4, 4, 8);
            g.fillStyle(0xff8080, 0.9 * fadeR).fillRect(px - 1, py - 2, 2, 2);
          }
          break;
        }
        case 'divinebeam': {
          // a soft golden-blue light from the sky; a bird made of many feathers swoops down it, shedding feathers
          const on = k < 0.6 ? 1 : (1 - k) / 0.4, top = y - 170;
          g.fillStyle(0xfff0b0, 0.18 * on).fillRect(x - 12, top, 24, y - top);
          g.fillStyle(0xbfe4ff, 0.25 * on).fillRect(x - 6, top, 12, y - top);
          g.fillStyle(0xffffff, 0.6 * on).fillRect(x - 1.5, top, 3, y - top);
          const by = top + 10 + k * 40;
          for (let i = -4; i <= 4; i++) {
            const lx = x + i * 5.5, ly = by + Math.abs(i) * 3.2 - Math.sin(f.t * 12 + i) * 2, len = 15 - Math.abs(i) * 0.9;
            g.lineStyle(2, i % 2 ? 0xffe69a : 0x7ac4ff, on).lineBetween(lx, ly, lx + i * 1.4, ly - len);
          }
          g.fillStyle(0xfff3c0, on).fillEllipse(x, by + 2, 9, 14);
          for (let i = 0; i < 14; i++) {
            const ph = (f.seed + i * 0.37) % 1, fy = top + 20 + ((k * 1.4 + ph) % 1) * (y - top - 20), fx = x + Math.sin(ph * 17 + f.t * 4) * (10 + ph * 16);
            g.fillStyle(i % 2 ? 0xffe27a : 0x6ab8ff, 0.85 * on).fillEllipse(fx, fy, 3, 9);
          }
          g.lineStyle(2, 0x6ab8ff, on).strokeEllipse(x, y, 30 + k * 26, 12 + k * 10);
          g.fillStyle(0xfff0b0, 0.45 * on).fillEllipse(x, y, 28, 11);
          break;
        }
        case 'meteorblast': {
          // bright blue-white star explosion with shards
          const R = r * (0.6 + 0.8 * Math.min(1, k * 2.5));
          if (k < 0.12) g.fillStyle(0xffffff, 0.6 * (1 - k / 0.12)).fillCircle(x, y, r * 1.6);
          g.fillStyle(0x2a4ad8, 0.45 * a).fillEllipse(x, y, R * 2.2, R * 1.4);
          g.fillStyle(0x7ad8ff, 0.8 * a).fillCircle(x, y - 6, R * 0.75);
          g.fillStyle(0xffffff, 0.9 * a).fillCircle(x, y - 6, R * 0.35 * (1 - k * 0.5));
          for (let i = 0; i < 10; i++) {
            const an = f.seed + i * 0.628, d0 = R * 0.3, d1 = R * (0.7 + k * 0.6);
            g.lineStyle(4, i % 2 ? 0xffffff : 0x9fe6ff, a).lineBetween(x + Math.cos(an) * d0, y - 6 + Math.sin(an) * d0 * 0.7, x + Math.cos(an) * d1, y - 6 + Math.sin(an) * d1 * 0.7);
          }
          g.lineStyle(3, 0xcfefff, a).strokeEllipse(x, y, R * 2.4, R * 2);
          break;
        }
        case 'sonicpush': {
          // curved sound fronts sweeping forward in the travel direction
          for (let i = 0; i < 3; i++) {
            const kk = Math.min(1, k + i * 0.15);
            const R2 = r * (0.5 + kk * 0.7);
            g.lineStyle(4 - i, f.color, 0.9 * (1 - kk));
            g.beginPath(); g.arc(x - Math.cos(f.angle) * r * 0.6, y - Math.sin(f.angle) * r * 0.4, R2, f.angle - 0.9, f.angle + 0.9); g.strokePath();
          }
          g.fillStyle(0xffe0a0, 0.15 * a).fillEllipse(x, y, r * 2, r * 2);
          break;
        }
        case 'healwave': {
          // Tiểu Hắc: soft green rings rolling out with little "+" signs riding them
          for (let i = 0; i < 2; i++) {
            const kk = Math.min(1, k * 1.2 + i * 0.25);
            if (kk <= 0) continue;
            g.lineStyle(4 - i * 1.5, 0x7dff9a, 0.75 * (1 - kk)).strokeEllipse(x, y, r * 2 * kk, r * 2 * kk);
          }
          g.fillStyle(0x7dff9a, 0.1 * a).fillEllipse(x, y, r * 2 * Math.min(1, k * 1.2), r * 2 * Math.min(1, k * 1.2));
          const rr = Math.min(1, k * 1.2);
          for (let i = 0; i < 8; i++) {
            const an = f.seed + i * 0.785, px = x + Math.cos(an) * r * rr, py = y + Math.sin(an) * r * rr - 6;
            g.fillStyle(0xd8ffe0, 0.9 * a).fillRect(px - 4, py - 1.2, 8, 2.4).fillRect(px - 1.2, py - 4, 2.4, 8);
          }
          break;
        }
        case 'thunderclaw': {
          // Trấn Mộ Thú: three lightning claw rakes across the area, angrier (violet) when badly hurt
          const rage = f.spread, col = rage > 0.5 ? 0xd08aff : 0x9fd8ff;
          g.fillStyle(col, 0.22 * a).fillEllipse(x, y, r * 2, r * 2);
          g.lineStyle(2, col, 0.6 * a).strokeEllipse(x, y, r * 2, r * 2);
          const sweep = Math.min(1, k * 2.5);
          for (let i = 0; i < 3; i++) {
            const off = (i - 1) * r * 0.32;
            const c = Math.cos(f.angle), sn = Math.sin(f.angle);
            const x0 = x - c * r * 0.9 - sn * off, y0 = y - (sn * r * 0.9 - c * off) * 0.62;
            const x1 = x + c * r * 0.9 - sn * off, y1 = y + (sn * r * 0.9 - c * off) * 0.62;
            const ex = x0 + (x1 - x0) * sweep, ey = y0 + (y1 - y0) * sweep;
            const tick = Math.floor(f.t / 0.05);
            for (const [lw, cc, al] of [[12, col, 0.35], [5, col, 0.95], [2.5, 0xffffff, 1]] as const) {
              g.lineStyle(lw, cc, al * a);
              g.beginPath(); g.moveTo(x0, y0);
              for (let j = 1; j <= 6; j++) {
                const tt = j / 6, px = x0 + (ex - x0) * tt, py = y0 + (ey - y0) * tt;
                const jit = j < 6 ? Math.sin(f.seed + j * 2.7 + tick * 1.9 + i) * 5 : 0;
                g.lineTo(px - sn * jit, py + c * jit * 0.6);
              }
              g.strokePath();
            }
          }
          break;
        }
        case 'pierce': {
          // Châm Nữ third needle: a pink burst of needle lines
          for (let i = 0; i < 8; i++) {
            const an = f.seed + i * 0.785, d0 = 4 + k * 10, d1 = d0 + 12 * a;
            g.lineStyle(2, i % 2 ? 0xffffff : 0xff8ad0, a).lineBetween(x + Math.cos(an) * d0, y - 16 + Math.sin(an) * d0, x + Math.cos(an) * d1, y - 16 + Math.sin(an) * d1);
          }
          g.fillStyle(0xffd0f0, 0.7 * a).fillCircle(x, y - 16, 5 * a + 2);
          break;
        }
        case 'moonmorph': {
          // Nguyệt Ma Thố: moon sparkles fly to the target, a crescent and a puff of pink smoke
          const fly = Math.min(1, k * 3);
          const mx = x2 + (x - x2) * fly, my = y2 - 30 + (y - 20 - (y2 - 30)) * fly;
          if (fly < 1) {
            g.fillStyle(0xf4f0ff, 1).fillCircle(mx, my, 4);
            g.lineStyle(2, 0xc8b8ff, 0.7).lineBetween(mx, my, mx - (x - x2) * 0.08, my - (y - y2) * 0.08);
          } else {
            const kk = (k - 0.33) / 0.67;
            for (let i = 0; i < 7; i++) {
              const an = f.seed + i * 0.9, d = 6 + kk * 18;
              g.fillStyle(i % 2 ? 0xffc8e8 : 0xf4f0ff, 0.8 * (1 - kk)).fillCircle(x + Math.cos(an) * d, y - 14 + Math.sin(an) * d * 0.7, 7 * (1 - kk) + 2);
            }
            const pts: { x: number; y: number }[] = [];
            for (let i = 0; i <= 12; i++) { const an = Math.PI * 0.5 + (i / 12) * Math.PI; pts.push({ x: x + Math.cos(an) * 10, y: y - 42 + Math.sin(an) * 10 }); }
            for (let i = 12; i >= 0; i--) { const an = Math.PI * 0.5 + (i / 12) * Math.PI; pts.push({ x: x + 4 + Math.cos(an) * 6, y: y - 42 + Math.sin(an) * 9 }); }
            g.fillStyle(0xfff6c0, 1 - kk).fillPoints(pts as any, true);
          }
          break;
        }
        case 'featherburst': {
          // Trậm: the poison feathers burst into a toxic green cloud with bubbles and dripping venom
          const R = r * 1.3, cy = y - 12;
          const grow = Math.min(1, k * 3);
          for (let i = 0; i < 7; i++) {
            const an = f.seed + i * 0.9, d = R * 0.45 * grow;
            g.fillStyle(i % 2 ? 0x4f8f1a : 0x7fc42a, 0.45 * a).fillCircle(x + Math.cos(an) * d, cy + Math.sin(an) * d - k * 6, R * (0.35 + 0.25 * grow));
          }
          g.fillStyle(0xb8f060, 0.55 * a).fillCircle(x, cy - k * 6, R * 0.35 * (0.5 + grow));
          g.fillStyle(0x2f5a0f, 0.35 * a).fillEllipse(x, y + 2, R * 2.2 * grow, R * 0.8 * grow);
          for (let i = 0; i < 9; i++) {
            const an = f.seed * 2 + i * 0.698, d = R * (0.3 + 0.9 * k);
            const bx = x + Math.cos(an) * d, by = cy + Math.sin(an) * d - k * 14;
            g.lineStyle(1.2, 0xd8ff90, 0.85 * a).strokeCircle(bx, by, 2 + (i % 3));
          }
          for (let i = 0; i < 5; i++) {
            const dx = x + (i - 2) * R * 0.28, dk = Math.min(1, k * 1.6);
            g.fillStyle(0x5a9a1a, 0.8 * a).fillEllipse(dx, cy + 6 + dk * 14 + (i % 2) * 4, 3, 5);
          }
          break;
        }
        case 'dice': {
          // Bất Tương Hồ Thiền: a blue die rolls over her own head, a red die over the target's
          const roll = Math.min(1, k * 2.2), fa = k > 0.75 ? (1 - k) / 0.25 : 1;
          const face = (i: number) => (roll < 1 ? 1 + (Math.floor(f.t * 14) + i * 3) % 6 : i === 0 ? 5 : 6);
          this.die(g, x, y - 52 - Math.sin(roll * Math.PI) * 14, 15, (1 - roll) * 9, 0x3a7fe8, 0xcfe4ff, face(0), fa);
          this.die(g, x2, y2 - 52 - Math.sin(roll * Math.PI) * 14, 15, -(1 - roll) * 9, 0xe03a3a, 0xffd0d0, face(1), fa);
          break;
        }
        case 'mothswarm': {
          // poison leaps from a dead unit to its neighbours as a flock of pale moths
          for (let i = 0; i < 7; i++) {
            const ph = Math.max(0, Math.min(1, k * 1.25 - i * 0.04));
            if (ph <= 0) continue;
            const mx = x + (x2 - x) * ph + Math.sin(f.seed + i * 2 + ph * 9) * 9, my = y + (y2 - y) * ph - 16 - Math.sin(ph * Math.PI) * 18 + Math.cos(f.seed + i + ph * 11) * 6;
            this.moth(g, mx, my, 1, f.t * 30 + i, 0.95 * (ph > 0.9 ? (1 - ph) * 10 : 1));
          }
          break;
        }
        case 'purplepour': {
          // Mạnh Bà: purple water is poured over the whole area and pools on the ground
          const pool = Math.min(1, k * 2), fa = k > 0.7 ? (1 - k) / 0.3 : 1;
          g.fillStyle(0x7a2ac0, 0.3 * fa).fillCircle(x, y, r * pool);
          g.fillStyle(0xb06af0, 0.22 * fa).fillCircle(x, y, r * pool * 0.7);
          g.lineStyle(2.5, 0xd8a8ff, 0.8 * fa).strokeCircle(x, y, r * pool);
          if (k < 0.65) {
            for (let i = 0; i < 22; i++) {
              const an = f.seed + i * 2.39, d = r * 0.95 * Math.sqrt((i * 0.618) % 1);
              const gx = x + Math.cos(an) * d, gy = y + Math.sin(an) * d;
              const ph = ((k * 2.6 + i * 0.11) % 1), fy = gy - 150 * (1 - ph);
              g.lineStyle(3, i % 2 ? 0xa05ae8 : 0xc890ff, 0.85 * (1 - k)).lineBetween(gx, fy - 18, gx, fy);
              if (ph > 0.9) g.lineStyle(1.5, 0xe8d0ff, 0.7).strokeEllipse(gx, gy, 12, 5);
            }
          }
          break;
        }
        case 'mourningflag': {
          // Bạch Đồng Tử: a white mourning flag is planted and an orange-red ring bursts out
          const R = r * (0.35 + 0.65 * Math.min(1, k * 2.2));
          g.lineStyle(4, 0xff7a2a, 0.75 * a).strokeCircle(x, y, R);
          g.lineStyle(2, 0xff3a1a, 0.6 * a).strokeCircle(x, y, R * 0.82);
          g.fillStyle(0xff6a2a, 0.16 * a).fillCircle(x, y, R);
          const drop = Math.min(1, k * 4), fy = y - 8 - 26 * (1 - drop);
          g.fillStyle(0x3a2a20, a).fillRect(x - 1.5, fy - 40, 3, 40);
          const wv = Math.sin(f.t * 12) * 2;
          g.fillStyle(0xf8f8f8, a).fillPoints([{ x: x + 1.5, y: fy - 40 }, { x: x + 22, y: fy - 38 + wv }, { x: x + 19, y: fy - 28 + wv }, { x: x + 22, y: fy - 18 + wv }, { x: x + 1.5, y: fy - 20 }] as any, true);
          g.lineStyle(1, 0x909090, 0.7 * a).lineBetween(x + 4, fy - 34, x + 18, fy - 33 + wv).lineBetween(x + 4, fy - 26, x + 17, fy - 25 + wv);
          break;
        }
        case 'talismanburst': {
          // Ngôn Linh: curse talismans fly out in every direction
          const R = r, cy = y - 10, e = Math.min(1, k * 1.6);
          g.lineStyle(2, 0xff3a3a, 0.5 * a).strokeCircle(x, cy, R * e);
          for (let i = 0; i < 10; i++) {
            const an = f.seed + (i / 10) * Math.PI * 2, d = R * e, rot = an + f.t * 9;
            const tx = x + Math.cos(an) * d, ty = cy + Math.sin(an) * d * 0.8, c = Math.cos(rot), sn = Math.sin(rot);
            const P = (px: number, py: number) => ({ x: tx + px * c - py * sn, y: ty + px * sn + py * c });
            g.fillStyle(0xf8ecc8, a).fillPoints([P(-3.5, -7), P(3.5, -7), P(3.5, 7), P(-3.5, 7)] as any, true);
            g.lineStyle(1.6, 0xd82020, a).lineBetween(P(0, -5).x, P(0, -5).y, P(0, 5).x, P(0, 5).y).lineBetween(P(-2, -1).x, P(-2, -1).y, P(2, -1).x, P(2, -1).y);
          }
          break;
        }
        case 'fanspin': {
          // Bất Tri Hỏa (awakened): two fire fans sweep once around her
          const cy = y - 12, base = f.seed + k * Math.PI * 2;
          for (let j = 0; j < 2; j++) {
            const an = base + j * Math.PI;
            g.fillStyle(0xff5a1a, 0.55 * a).slice(x, cy, r, an - 0.55, an + 0.55, false).fillPath();
            g.fillStyle(0xffb040, 0.6 * a).slice(x, cy, r * 0.62, an - 0.4, an + 0.4, false).fillPath();
            g.lineStyle(2.5, 0xffe08a, 0.9 * a).lineBetween(x, cy, x + Math.cos(an) * r * 1.02, cy + Math.sin(an) * r * 1.02);
            for (let q = 0; q < 4; q++) g.fillStyle(0xfff0a0, 0.8 * a).fillCircle(x + Math.cos(an - 0.5 + q * 0.33) * r * 1.02, cy + Math.sin(an - 0.5 + q * 0.33) * r * 1.02, 3);
          }
          g.lineStyle(2, 0xff9a3a, 0.35 * a).strokeCircle(x, cy, r);
          break;
        }
        case 'meteorfall': {
          // Hoang: a meteor streaks down from the sky onto the marked ground
          const ph = Math.min(1, k), e = ph * ph, mx = x + 120 * (1 - e), my = y - 300 * (1 - e) - 6;
          g.lineStyle(2, 0xb070ff, 0.55).strokeEllipse(x, y, r * 2 * (0.5 + 0.5 * ph), r * 1.4 * (0.5 + 0.5 * ph));
          g.fillStyle(0x2a1a5a, 0.3 * ph).fillEllipse(x, y, r * 1.8, r * 1.2);
          for (let i = 1; i <= 6; i++) g.fillStyle(i % 2 ? 0xffb04a : 0xff6a2a, 0.5 * (1 - i / 7)).fillCircle(mx + 20 * i * (1 - e) + i * 3, my - 50 * i * (1 - e) - i * 4, 10 - i);
          g.fillStyle(0xffe0a0, 0.45).fillCircle(mx, my, 13);
          g.fillStyle(0x6a4a8a, 1).fillCircle(mx, my, 8);
          g.fillStyle(0xffd070, 0.95).fillCircle(mx - 2, my - 2, 4);
          break;
        }
      }
    }
    this.list = this.list.filter((f) => f.t < f.dur);
  }
  /** A small six-sided die seen from above, rotated by `rot`, with pips for `n`. */
  private die(g: Phaser.GameObjects.Graphics, cx: number, cy: number, sz: number, rot: number, col: number, edge: number, n: number, alpha: number) {
    const h = sz / 2, c = Math.cos(rot), s = Math.sin(rot);
    const P = (px: number, py: number) => ({ x: cx + px * c - py * s, y: cy + px * s + py * c });
    g.fillStyle(0x000000, 0.25 * alpha).fillEllipse(cx, cy + sz * 0.75, sz * 1.2, sz * 0.4);
    g.fillStyle(col, alpha).fillPoints([P(-h, -h), P(h, -h), P(h, h), P(-h, h)] as any, true);
    g.lineStyle(2, edge, alpha).strokePoints([P(-h, -h), P(h, -h), P(h, h), P(-h, h), P(-h, -h)] as any, false);
    const o = h * 0.52, pos: Record<number, number[][]> = { 1: [[0, 0]], 2: [[-o, -o], [o, o]], 3: [[-o, -o], [0, 0], [o, o]], 4: [[-o, -o], [o, -o], [-o, o], [o, o]], 5: [[-o, -o], [o, -o], [0, 0], [-o, o], [o, o]], 6: [[-o, -o], [o, -o], [-o, 0], [o, 0], [-o, o], [o, o]] };
    for (const [dx, dy] of pos[Math.max(1, Math.min(6, n))]) { const q = P(dx, dy); g.fillStyle(0xffffff, alpha).fillCircle(q.x, q.y, 1.9); }
  }

  /** A pale moth with flapping wings. */
  private moth(g: Phaser.GameObjects.Graphics, x: number, y: number, s: number, ph: number, alpha: number) {
    const fl = 0.35 + 0.65 * Math.abs(Math.sin(ph)), w = 5.5 * s * fl;
    g.fillStyle(0xf6f6ee, alpha).fillEllipse(x - w * 0.8, y - 1.5 * s, w * 1.6, 6 * s).fillEllipse(x + w * 0.8, y - 1.5 * s, w * 1.6, 6 * s);
    g.fillStyle(0xdcdccc, alpha).fillEllipse(x - w * 0.6, y + 2 * s, w, 3.6 * s).fillEllipse(x + w * 0.6, y + 2 * s, w, 3.6 * s);
    g.fillStyle(0x6a6a58, alpha).fillEllipse(x, y, 1.8 * s, 7 * s);
  }
}
