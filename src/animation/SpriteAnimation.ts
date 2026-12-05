// Reusable directional sprite animation.
// A sheet is `cols` walk phases x `rows` directions, rows ordered S, SE, E, NE, N, NW, W, SW.
// Optional sheets (idle / attack / skill / death) plug in with the same layout; missing ones fall back to walk.
import Phaser from 'phaser';
import { directionRow } from '../core/math';

export type Motion = 'walk' | 'idle' | 'attack' | 'skill' | 'death';

export interface SheetInfo {
  key: string;
  cols: number;
  rows: number;
  fps: number;
  /** play once then return to walk/idle (attack, skill, death) */
  once?: boolean;
}

export interface AnimatorConfig {
  sheets: Partial<Record<Motion, SheetInfo>>;
  scale?: number;
  pivotX?: number;
  pivotY?: number;
  offsetX?: number;
  offsetY?: number;
  /** No idle sheet: loop the walk frames in place at this speed instead of holding one frame (Đại Linh). */
  idleFps?: number;
}

export class SpriteAnimator {
  readonly sprite: Phaser.GameObjects.Sprite;
  private cfg: AnimatorConfig;
  private motion: Motion = 'idle';
  private t = 0;
  private dir = 0;
  private oneShot: { motion: Motion; t: number } | null = null;

  constructor(scene: Phaser.Scene, cfg: AnimatorConfig) {
    this.cfg = cfg;
    const first = cfg.sheets.walk ?? cfg.sheets.idle!;
    this.sprite = scene.add.sprite(0, 0, first.key, 0);
    this.sprite.setOrigin(cfg.pivotX ?? 0.5, cfg.pivotY ?? 0.9);
    this.sprite.setScale(cfg.scale ?? 1);
  }

  get offsetX() {
    return this.cfg.offsetX ?? 0;
  }
  get offsetY() {
    return this.cfg.offsetY ?? 0;
  }

  /** Face along a velocity vector (ignored when the vector is ~0). */
  faceVelocity(vx: number, vy: number) {
    if (Math.abs(vx) + Math.abs(vy) < 1e-3) return;
    this.dir = directionRow(vx, vy);
  }
  /** Face a sheet row directly (0..7). */
  faceRow(row: number) {
    this.dir = row;
  }
  setMoving(moving: boolean) {
    const m: Motion = moving ? 'walk' : 'idle';
    if (m !== this.motion) {
      this.motion = m;
      this.t = 0;
    }
  }
  /** Play an optional one-shot sheet; returns false if this character has none. */
  play(motion: Motion): boolean {
    if (!this.cfg.sheets[motion]) return false;
    this.oneShot = { motion, t: 0 };
    return true;
  }
  has(motion: Motion) {
    return !!this.cfg.sheets[motion];
  }

  update(dt: number): void {
    this.t += dt;
    let sheet: SheetInfo | undefined;
    let col = 0;
    if (this.oneShot) {
      sheet = this.cfg.sheets[this.oneShot.motion]!;
      this.oneShot.t += dt;
      col = Math.floor(this.oneShot.t * sheet.fps);
      if (col >= sheet.cols) {
        this.oneShot = null;
        return this.update(0);
      }
    } else if (this.motion === 'walk' && this.cfg.sheets.walk) {
      sheet = this.cfg.sheets.walk;
      col = Math.floor(this.t * sheet.fps) % sheet.cols;
    } else if (this.cfg.sheets.idle) {
      sheet = this.cfg.sheets.idle;
      col = Math.floor(this.t * sheet.fps) % sheet.cols;
    } else {
      // No idle sheet: loop the walk frames in place (totems), or hold the first frame.
      sheet = this.cfg.sheets.walk!;
      col = this.cfg.idleFps ? Math.floor(this.t * this.cfg.idleFps) % sheet.cols : 0;
    }
    const row = sheet.rows > 1 ? this.dir % sheet.rows : 0;
    const frame = row * sheet.cols + col;
    if (this.sprite.texture.key !== sheet.key) this.sprite.setTexture(sheet.key, frame);
    else this.sprite.setFrame(frame);
  }

  destroy() {
    this.sprite.destroy();
  }
}
