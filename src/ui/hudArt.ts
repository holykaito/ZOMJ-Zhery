// Canvas-drawn textures for the battle HUD, in the approved art direction:
// Toàn's palette (cream, red, dark brown, wood brown, tan), tan "gold" trim with a thin ink outline,
// light wood card tray, lacquer bars, seigaiha wave texture, blue fireball quỷ hỏa.
import Phaser from 'phaser';

export const PAL = {
  ink: '#22120f', cream: '#f2d1b5', red: '#9f3434', dark: '#331d1d', brown: '#8d7051', tan: '#e1b486',
  brownL: '#a8896a', brownD: '#66503a', tanD: '#b88c5e', redL: '#c04b45', redD: '#742424',
  elx: '#3f95e6', elxD: '#1c4f9c', elxL: '#bfe9ff',
};
export const PALN = { ink: 0x22120f, cream: 0xf2d1b5, red: 0x9f3434, dark: 0x331d1d, tan: 0xe1b486, elx: 0x3f95e6, brownD: 0x66503a };

/** Inner card colours per rarity (top, bottom). */
const RARITY: Record<string, [string, string]> = {
  N: ['#9a9a9e', '#55555c'], R: ['#8fbbe0', '#4f80aa'], SR: ['#8f68ad', '#4c3066'], SSR: ['#e0b44c', '#8a6118'], SP: ['#d0708e', '#7a2a4a'],
};

const RES = 2; // textures are drawn at 2x for crisp phones

type Ctx = CanvasRenderingContext2D;

function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (c: Ctx) => void, res = RES) {
  if (scene.textures.exists(key)) return key;
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(w * res);
  cv.height = Math.ceil(h * res);
  const c = cv.getContext('2d')!;
  c.scale(res, res);
  draw(c);
  scene.textures.addCanvas(key, cv);
  return key;
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function trim(c: Ctx, y0: number, y1: number) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#f8e3c6');
  g.addColorStop(0.4, PAL.tan);
  g.addColorStop(0.6, PAL.tanD);
  g.addColorStop(1, '#ecc89c');
  return g;
}

let wave: HTMLCanvasElement | null = null;
/** Seigaiha (wave scale) tile, drawn as white strokes at low alpha. */
function wavePattern(c: Ctx, alpha = 0.14) {
  if (!wave) {
    wave = document.createElement('canvas');
    wave.width = 32;
    wave.height = 16;
    const w = wave.getContext('2d')!;
    w.strokeStyle = '#ffffff';
    w.lineWidth = 1.1;
    for (const [cx, cy, rs] of [[16, 16, [14, 10, 6]], [0, 8, [14, 10]], [32, 8, [14, 10]]] as [number, number, number[]][])
      for (const r of rs) {
        w.beginPath();
        w.arc(cx, cy, r, 0, Math.PI * 2);
        w.stroke();
      }
  }
  c.save();
  c.globalAlpha = alpha;
  c.fillStyle = c.createPattern(wave, 'repeat')!;
  c.fill();
  c.restore();
}

function grain(c: Ctx, w: number, h: number, light: string, dark: string) {
  for (let x = 0; x < w; x += 12) {
    c.fillStyle = light;
    c.fillRect(x, 0, 2, h);
    c.fillStyle = dark;
    c.fillRect(x + 11, 0, 1, h);
  }
}

/** Light wood board (card tray). trimAt: 'top' | 'bottom' | 'left' | 'right' edge trim line. */
export function woodPanel(scene: Phaser.Scene, key: string, w: number, h: number, edge: 'top' | 'left') {
  return make(scene, key, w, h, (c) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c3a17b');
    g.addColorStop(0.35, PAL.brownL);
    g.addColorStop(1, PAL.brown);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    grain(c, w, h, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.10)');
    // plank seams with small iron nails
    for (let x = 128; x < w; x += 128) {
      c.fillStyle = 'rgba(51,29,29,0.28)';
      c.fillRect(x, 0, 2, h);
      c.fillStyle = 'rgba(255,240,220,0.18)';
      c.fillRect(x + 2, 0, 1, h);
    }
    edgeTrim(c, w, h, edge);
  }, 1);
}

/** Dark lacquer board (top bar, desktop side panel). */
export function lacquerPanel(scene: Phaser.Scene, key: string, w: number, h: number, edge: 'bottom' | 'right') {
  return make(scene, key, w, h, (c) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4a2a26');
    g.addColorStop(0.5, PAL.dark);
    g.addColorStop(1, PAL.ink);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    grain(c, w, h, 'rgba(255,255,255,0.025)', 'rgba(0,0,0,0.12)');
    edgeTrim(c, w, h, edge);
  }, 1);
}

function edgeTrim(c: Ctx, w: number, h: number, edge: string) {
  const t = 3;
  const r = edge === 'top' ? [0, 0, w, t] : edge === 'bottom' ? [0, h - t, w, t] : edge === 'left' ? [0, 0, t, h] : [w - t, 0, t, h];
  c.fillStyle = PAL.ink;
  c.fillRect(r[0] - (edge === 'left' || edge === 'right' ? 1 : 0), r[1] - (edge === 'top' || edge === 'bottom' ? 1 : 0), r[2] + (edge === 'left' || edge === 'right' ? 2 : 0), r[3] + (edge === 'top' || edge === 'bottom' ? 2 : 0));
  c.fillStyle = edge === 'top' || edge === 'bottom' ? trim(c, r[1], r[1] + t) : PAL.tan;
  c.fillRect(r[0], r[1], r[2], r[3]);
}

/** Card frame: tan trim, rarity-coloured inner panel with waves, dark art window. */
export function cardFrame(scene: Phaser.Scene, rarity: string, W: number, H: number, art: { x: number; y: number; s: number }, named: boolean) {
  const key = `hud_card_${rarity}_${W}x${H}_${named ? 1 : 0}`;
  return make(scene, key, W, H, (c) => {
    const [r1, r2] = RARITY[rarity] ?? RARITY.N;
    const R = Math.max(6, W * 0.07);
    rr(c, 0.75, 0.75, W - 1.5, H - 1.5, R);
    c.fillStyle = trim(c, 0, H);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    const p = Math.max(3, W * 0.03);
    rr(c, p, p, W - 2 * p, H - 2 * p, R - 2);
    const g = c.createLinearGradient(0, p, 0, H - p);
    g.addColorStop(0, r1);
    g.addColorStop(1, r2);
    c.fillStyle = g;
    c.fill();
    wavePattern(c);
    c.lineWidth = 1;
    c.strokeStyle = PAL.ink;
    rr(c, p, p, W - 2 * p, H - 2 * p, R - 2);
    c.stroke();
    // art window
    const half = art.s / 2 + 1.5;
    rr(c, art.x - half, art.y - half, half * 2, half * 2, 4);
    c.fillStyle = PAL.ink;
    c.fill();
    if (named) {
      c.fillStyle = 'rgba(34,18,15,0.35)';
      rr(c, p + 3, art.y + half + 3, W - 2 * p - 6, H - (art.y + half) - p - 6, 4);
      c.fill();
    }
  });
}

/** Glow ring shown around the selected card. */
export function cardGlow(scene: Phaser.Scene, W: number, H: number) {
  const pad = 14;
  return make(scene, `hud_glow_${W}x${H}`, W + pad * 2, H + pad * 2, (c) => {
    const R = Math.max(6, W * 0.07) + 3;
    c.shadowColor = PAL.tan;
    c.shadowBlur = 12;
    rr(c, pad - 3, pad - 3, W + 6, H + 6, R);
    c.lineWidth = 3.5;
    c.strokeStyle = '#fff1dc';
    c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = 1;
    c.strokeStyle = PAL.ink;
    rr(c, pad - 5, pad - 5, W + 10, H + 10, R + 2);
    c.stroke();
  });
}

/** Blue fireball (quỷ hỏa), drawn from a 40x48 design. */
export function fireball(scene: Phaser.Scene) {
  return make(scene, 'hud_fire', 48, 56, (c) => {
    c.translate(4, 4);
    const body = new Path2D('M20 46a15 15 0 0 1-15-15c0-7 3-11 6-15 0 4 1 6 3 7 0-7 2-13 7-19 1 6 3 9 5 11 1-3 1-6 0-9 5 5 9 12 9 25a15 15 0 0 1-15 15z');
    const core = new Path2D('M20 41a9 9 0 0 1-9-9c0-4 2-6 4-8 0 2 1 3 2 4 0-4 2-7 4-10 1 4 3 6 4 8 1-1 1-3 1-4 2 3 3 6 3 10a9 9 0 0 1-9 9z');
    c.save();
    c.shadowColor = 'rgba(63,149,230,0.8)';
    c.shadowBlur = 6;
    const g = c.createRadialGradient(20, 32, 1, 20, 32, 26);
    g.addColorStop(0, '#f2fbff');
    g.addColorStop(0.3, '#8fd6ff');
    g.addColorStop(0.65, PAL.elx);
    g.addColorStop(1, PAL.elxD);
    c.fillStyle = g;
    c.fill(body);
    c.restore();
    c.globalAlpha = 0.55;
    c.fillStyle = '#e8f8ff';
    c.fill(core);
    c.globalAlpha = 1;
    c.lineWidth = 1.6;
    c.lineJoin = 'round';
    c.strokeStyle = PAL.ink;
    c.stroke(body);
  }, 3);
}

/** Elixir bar pieces: trimmed capsule track, blue fill strip, and tick marks. */
export function elixirBar(scene: Phaser.Scene, w: number, h: number, segs: number) {
  const pad = 3;
  const track = make(scene, `hud_ebar_${w}x${h}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, h / 2);
    c.fillStyle = trim(c, 0, h);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, pad, pad, w - pad * 2, h - pad * 2, (h - pad * 2) / 2);
    c.fillStyle = '#5a3f30';
    c.fill();
    c.lineWidth = 1;
    c.stroke();
  });
  const iw = w - pad * 2, ih = h - pad * 2;
  const fill = make(scene, `hud_efill_${iw}x${ih}`, iw, ih, (c) => {
    rr(c, 0, 0, iw, ih, ih / 2);
    const g = c.createLinearGradient(0, 0, 0, ih);
    g.addColorStop(0, PAL.elxL);
    g.addColorStop(0.45, PAL.elx);
    g.addColorStop(1, PAL.elxD);
    c.fillStyle = g;
    c.fill();
    wavePattern(c, 0.2);
  });
  const ticks = make(scene, `hud_eticks_${iw}x${ih}_${segs}`, iw, ih, (c) => {
    c.fillStyle = 'rgba(34,18,15,0.7)';
    for (let i = 1; i < segs; i++) c.fillRect((iw / segs) * i - 1, 0, 2, ih);
    rr(c, 0, 0, iw, ih, ih / 2);
    c.lineWidth = 1;
    c.strokeStyle = PAL.ink;
    c.stroke();
  });
  return { track, fill, ticks, pad, iw, ih };
}

/** Timer plaque: trimmed rounded frame with a dark lacquer centre. */
export function plaque(scene: Phaser.Scene, w: number, h: number) {
  return make(scene, `hud_plaque_${w}x${h}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, 8);
    c.fillStyle = trim(c, 0, h);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, 4, 4, w - 8, h - 8, 5);
    const g = c.createLinearGradient(0, 4, 0, h - 4);
    g.addColorStop(0, '#5a2c2a');
    g.addColorStop(1, PAL.ink);
    c.fillStyle = g;
    c.fill();
    wavePattern(c);
    c.lineWidth = 1;
    c.stroke();
  });
}

/** Diamond icon button with a pause glyph. */
export function pauseDiamond(scene: Phaser.Scene, s: number) {
  return make(scene, `hud_pause_${s}`, s, s, (c) => {
    const m = s / 2, r = s / 2 - 2;
    const dia = (rad: number) => {
      c.beginPath();
      c.moveTo(m, m - rad);
      c.lineTo(m + rad, m);
      c.lineTo(m, m + rad);
      c.lineTo(m - rad, m);
      c.closePath();
    };
    dia(r);
    c.fillStyle = trim(c, 0, s);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.lineJoin = 'round';
    c.stroke();
    dia(r - 4);
    const g = c.createLinearGradient(0, 0, s, s);
    g.addColorStop(0, '#fbe6d2');
    g.addColorStop(1, '#e4bf9f');
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = PAL.dark;
    const bw = s * 0.09, bh = s * 0.3;
    rr(c, m - bw * 1.6, m - bh / 2, bw, bh, 1);
    c.fill();
    rr(c, m + bw * 0.6, m - bh / 2, bw, bh, 1);
    c.fill();
  });
}

/** Framed box on the lacquer panel (card info, enemy feed). */
export function infoBox(scene: Phaser.Scene, w: number, h: number) {
  return make(scene, `hud_box_${w}x${h}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, 10);
    c.fillStyle = trim(c, 0, h);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, 4, 4, w - 8, h - 8, 7);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#4a2a26');
    g.addColorStop(1, '#2c1816');
    c.fillStyle = g;
    c.fill();
    wavePattern(c, 0.06);
    c.lineWidth = 1;
    c.stroke();
  }, 1);
}

/** Soft dark gradient strip cast by a panel onto the map ('h': fades left to right, 'v': top to bottom). */
export function edgeShade(scene: Phaser.Scene, dir: 'h' | 'v', w: number, h: number) {
  return make(scene, `hud_shade_${dir}_${w}x${h}`, w, h, (c) => {
    const g = dir === 'h' ? c.createLinearGradient(0, 0, w, 0) : c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(34,18,15,0.55)');
    g.addColorStop(1, 'rgba(34,18,15,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }, 1);
}

/** Tag background for a rarity label on a card. */
export function rarityTag(r: string) {
  return ({ N: '#55555c', R: '#4f80aa', SR: '#4c3066', SSR: '#8a6118', SP: '#7a2a4a' } as Record<string, string>)[r] ?? PAL.dark;
}

/** Small pill badge for card corners (rarity, card type): vertical gradient, ink outline, thin cream inner line. */
export function pillBadge(scene: Phaser.Scene, w: number, h: number, top: string, bottom: string, rim = '#f2d1b5') {
  w = Math.ceil(w); h = Math.ceil(h);
  return make(scene, `hud_pill_${w}x${h}_${top}_${bottom}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, h / 2);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    c.fillStyle = g;
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, 2, 2, w - 4, h - 4, (h - 4) / 2);
    c.lineWidth = 0.75;
    c.strokeStyle = rim;
    c.globalAlpha = 0.7;
    c.stroke();
    c.globalAlpha = 1;
  });
}

/** Pill colours per rarity (top, bottom). */
export function rarityPill(r: string): [string, string] {
  return ({ N: ['#8a8a90', '#4a4a52'], R: ['#6aa2d4', '#3a6490'], SR: ['#a07ac0', '#4c3066'], SSR: ['#f0c45a', '#9a6a18'], SP: ['#e07a9a', '#7a2a4a'] } as Record<string, [string, string]>)[r] ?? ['#8a8a90', '#4a4a52'];
}

/** Keyboard keycap: cream top face, darker front lip, thin ink outline. Label drawn separately. */
export function keycap(scene: Phaser.Scene, w: number, h: number) {
  return make(scene, `hud_key_${w}x${h}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, 5);
    c.fillStyle = '#b88c5e';
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, 2.5, 2, w - 5, h - 7, 4);
    const g = c.createLinearGradient(0, 2, 0, h - 5);
    g.addColorStop(0, '#fff1dc');
    g.addColorStop(1, PAL.cream);
    c.fillStyle = g;
    c.fill();
  });
}

/** Mouse icon with the left or right button highlighted. */
export function mouseIcon(scene: Phaser.Scene, side: 'L' | 'R') {
  return make(scene, `hud_mouse_${side}`, 20, 28, (c) => {
    rr(c, 1, 1, 18, 26, 9);
    c.fillStyle = PAL.cream;
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = PAL.red;
    if (side === 'L') c.fillRect(1, 1, 9, 11);
    else c.fillRect(10, 1, 9, 11);
    c.restore();
    c.strokeStyle = PAL.ink;
    c.lineWidth = 1.25;
    rr(c, 1, 1, 18, 26, 9);
    c.stroke();
    c.beginPath();
    c.moveTo(10, 1);
    c.lineTo(10, 12);
    c.moveTo(1, 12);
    c.lineTo(19, 12);
    c.lineWidth = 1;
    c.stroke();
  }, 3);
}

/** Capsule button (tan trim, coloured wave-textured core) for Phaser overlays. */
export function capsule(scene: Phaser.Scene, w: number, h: number, tone: 'red' | 'brown') {
  return make(scene, `hud_cap_${tone}_${w}x${h}`, w, h, (c) => {
    rr(c, 0.75, 0.75, w - 1.5, h - 1.5, h / 2);
    c.fillStyle = trim(c, 0, h);
    c.fill();
    c.lineWidth = 1.25;
    c.strokeStyle = PAL.ink;
    c.stroke();
    rr(c, 3.5, 3.5, w - 7, h - 7, (h - 7) / 2);
    const g = c.createLinearGradient(0, 0, 0, h);
    const [a, b, d] = tone === 'red' ? [PAL.redL, PAL.red, PAL.redD] : [PAL.brownL, PAL.brown, PAL.brownD];
    g.addColorStop(0, a);
    g.addColorStop(0.6, b);
    g.addColorStop(1, d);
    c.fillStyle = g;
    c.fill();
    wavePattern(c, 0.14);
    c.lineWidth = 1;
    c.stroke();
  });
}
