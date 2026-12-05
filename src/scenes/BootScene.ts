import Phaser from 'phaser';
import { buildTextures, preloadExternalSprites } from '../animation/SpriteLibrary';

/** Loads optional external sprite sheets, then generates all placeholder textures. */
export class BootScene extends Phaser.Scene {
  static ready: Promise<void>;
  private static resolveReady: () => void;

  constructor() {
    super('Boot');
  }

  preload() {
    preloadExternalSprites(this);
  }

  create() {
    buildTextures(this);
    BootScene.resolveReady?.();
  }

  static {
    BootScene.ready = new Promise((r) => (BootScene.resolveReady = r));
  }
}
