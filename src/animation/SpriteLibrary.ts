// Builds every texture the battle needs: real sprite sheets when provided in card data,
// procedural placeholders otherwise.
import Phaser from 'phaser';
import { CARDS, TOKENS } from '../data/cards';
import type { CardDef, SpriteSheetRef } from '../data/types';
import type { AnimatorConfig, Motion } from './SpriteAnimation';
import { SPRITES } from '../assets/spriteManifest';
import { MAP_IMAGES } from '../assets/mapAssets';
import { PORTRAITS } from '../assets/portraits';
import { setCardArtOverride } from '../ui/cardArt';
import {
  FRAME, SHEET_COLS, SHEET_ROWS, makeUnitSheet, makeTotem, makeCardArt, makeTower, makePaperDoll, makePuff, makePetal, makeFlame,
} from './PlaceholderArt';

const sheetKey = (id: string, m: Motion) => `${m}_${id}`;

/** Sprite config for a card: shipped sprite manifest first, then anything declared in card data. */
export const spriteOf = (def: CardDef) => ({ ...(SPRITES[def.id] ?? {}), ...(def.sprite ?? {}) });

/** Queue external sprite sheets declared in data (call from a scene's preload). Missing files are tolerated. */
export function preloadExternalSprites(scene: Phaser.Scene) {
  // map art; tower images use the tower_* keys so the drawn placeholders are skipped
  for (const [k, url] of Object.entries(MAP_IMAGES)) scene.load.image(k.startsWith('tower_') ? k : `map_${k}`, url);
  for (const [id, url] of Object.entries(PORTRAITS)) scene.load.image(`portrait_${id}`, url);
  scene.load.on('loaderror', (file: Phaser.Loader.File) => console.warn('[sprites] missing', file.src, '- using placeholder'));
  for (const c of [...CARDS, ...TOKENS]) {
    const sp = spriteOf(c);
    for (const m of ['walk', 'idle', 'attack', 'skill', 'death'] as Motion[]) {
      const ref = sp[m] as SpriteSheetRef | undefined;
      if (ref) scene.load.spritesheet(sheetKey(c.id, m), ref.url, { frameWidth: ref.frameWidth, frameHeight: ref.frameHeight });
    }
  }
}

function addCanvasSheet(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, fw: number, fh: number, cols: number, rows: number) {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.addCanvas(key, canvas)!;
  let i = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) tex.add(i++, 0, c * fw, r * fh, fw, fh);
}

function addCanvas(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement) {
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, canvas);
}

export function buildTextures(scene: Phaser.Scene) {
  for (const c of [...CARDS, ...TOKENS]) {
    if (c.type === 'shikigami' && !c.spawn) {
      if (!scene.textures.exists(sheetKey(c.id, 'walk'))) addCanvasSheet(scene, sheetKey(c.id, 'walk'), makeUnitSheet(c), FRAME, FRAME, SHEET_COLS, SHEET_ROWS);
    }
    if (c.type === 'totem') addCanvasSheet(scene, sheetKey(c.id, 'walk'), makeTotem(c), 96, 96, 1, 1);
    const walkKey = sheetKey(c.id, 'walk');
    if (scene.textures.exists(`portrait_${c.id}`)) {
      // Toàn's hand-drawn portrait, redrawn at 128 px for the card slots
      const img = scene.textures.get(`portrait_${c.id}`).getSourceImage() as HTMLImageElement;
      const cv = document.createElement('canvas');
      cv.width = cv.height = 128;
      const cx = cv.getContext('2d')!;
      cx.imageSmoothingQuality = 'high';
      cx.drawImage(img, 0, 0, 128, 128);
      addCanvas(scene, `card_${c.id}`, cv);
    } else if (scene.textures.exists(walkKey) && spriteOf(c).walk) {
      // Card portrait from the real sprite: first south-facing frame, trimmed to the character.
      const art = portraitFromSheet(scene, walkKey);
      addCanvas(scene, `card_${c.id}`, art);
      setCardArtOverride(c.id, art.toDataURL());
    } else addCanvas(scene, `card_${c.id}`, makeCardArt(c, 128));
  }
  for (const side of [0, 1]) {
    addCanvas(scene, `tower_${side}_guard`, makeTower(side, false));
    addCanvas(scene, `tower_${side}_king`, makeTower(side, true));
    addCanvas(scene, `tower_${side}_guard_broken`, makeTower(side, false, true));
    addCanvas(scene, `tower_${side}_king_broken`, makeTower(side, true, true));
  }
  addCanvas(scene, 'paperdoll', makePaperDoll());
  addCanvas(scene, 'puff', makePuff(0xffffff, 32));
  addCanvas(scene, 'glow', makePuff(0xb47bff, 32));
  addCanvas(scene, 'petal', makePetal());
  addCanvas(scene, 'flame', makeFlame(32));
}

/** Animator configuration for a card, honouring per-character size/offset/pivot/scale from data. */
export function animatorConfig(scene: Phaser.Scene, def: CardDef): AnimatorConfig {
  const sp = spriteOf(def);
  const sheets: AnimatorConfig['sheets'] = {};
  for (const m of ['walk', 'idle', 'attack', 'skill', 'death'] as Motion[]) {
    const key = sheetKey(def.id, m);
    if (!scene.textures.exists(key)) continue;
    const ref = sp[m] as SpriteSheetRef | undefined;
    const isTotem = def.type === 'totem';
    sheets[m] = {
      key,
      cols: ref?.cols ?? (isTotem ? 1 : SHEET_COLS),
      rows: ref?.rows ?? (isTotem ? 1 : SHEET_ROWS),
      fps: ref?.fps ?? 9,
      once: m === 'attack' || m === 'skill' || m === 'death',
    };
  }
  const radius = def.unit?.radius ?? 0.45;
  const baseScale = def.type === 'totem' ? 0.62 : 0.62 + radius * 0.75;
  return {
    sheets,
    scale: sp.scale ?? baseScale,
    pivotX: sp.pivotX ?? 0.5,
    pivotY: sp.pivotY ?? (def.type === 'totem' ? 0.86 : 0.9),
    offsetX: sp.offsetX ?? 0,
    offsetY: sp.offsetY ?? 0,
    idleFps: def.type === 'totem' ? 6 : undefined,
  };
}

function portraitFromSheet(scene: Phaser.Scene, key: string): HTMLCanvasElement {
  const frame = scene.textures.getFrame(key, 0);
  const src = frame.source.image as CanvasImageSource;
  const fw = frame.cutWidth, fh = frame.cutHeight;
  const tmp = document.createElement('canvas');
  tmp.width = fw;
  tmp.height = fh;
  const t = tmp.getContext('2d')!;
  t.drawImage(src, frame.cutX, frame.cutY, fw, fh, 0, 0, fw, fh);
  // trim to the opaque bounding box
  const data = t.getImageData(0, 0, fw, fh).data;
  let l = fw, r = 0, top = fh, b = 0;
  for (let y = 0; y < fh; y++)
    for (let x = 0; x < fw; x++)
      if (data[(y * fw + x) * 4 + 3] > 40) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < top) top = y;
        if (y > b) b = y;
      }
  if (r <= l) return tmp;
  const size = Math.max(r - l, b - top) + 8;
  const out = document.createElement('canvas');
  out.width = out.height = 128;
  const o = out.getContext('2d')!;
  const k = 120 / size;
  o.imageSmoothingQuality = 'high';
  o.drawImage(tmp, l, top, r - l + 1, b - top + 1, 64 - ((r - l) * k) / 2, 124 - (b - top) * k, (r - l + 1) * k, (b - top + 1) * k);
  return out;
}
