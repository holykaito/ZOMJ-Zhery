// Heian-style arena background drawn once to a canvas: grass & stone, spirit river, wooden bridges,
// stone lanterns, sakura and a torii standing in the river. Decorations stay off the lanes for readability.
import { ARENA } from '../data/config';
import { TILE, ARENA_PX_W, ARENA_PX_H, FRAME_X, FRAME_Y } from './layout';
import { MAP_SIZES } from '../assets/mapAssets';
import { Rng } from '../core/rng';

/**
 * Arena built from Toàn's map art (layout after Toàn's reference picture), in two static layers around the
 * animated water:
 *  base  - field + a decorative frame around it (sakura, stone lanterns, rocks, red torii at the enemy end,
 *          blue torii at ours), forest floor shade. Sized (field + FRAME_X/FRAME_Y tiles each side) so the
 *          map fills the screen whatever its shape.
 *  top   - field-sized: north forest, rocks lining the river, bridges, south forest (painter's order).
 * Everything here sits below units, so nothing hides a shikigami.
 */
export function drawArenaLayers(scene: Phaser.Scene, theme = 0): { base: HTMLCanvasElement; top: HTMLCanvasElement } | null {
  if (!scene.textures.exists('map_map_full')) return null;
  // Thám hiểm chapters have their own map + decoration set (suffix _t1.._t4); anything missing falls back to the base art
  const sfx = (k: string) => (theme && scene.textures.exists(`map_${k}_t${theme}`) ? `${k}_t${theme}` : k);
  const img = (k: string) => scene.textures.get(`map_${sfx(k)}`).getSourceImage() as CanvasImageSource;
  const T = TILE;
  const FX = FRAME_X, FY = FRAME_Y;
  const mk = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };
  /** Draw sprite k with its bottom-centre at tile (x, y) (field coords, plus offset ox/oy px), scaled by s. */
  const FLAT = new Set(['grass', 'flowers', 'fern', 'petals', 'mushroom']);
  const putAt = (ox: number, oy: number) => (g: CanvasRenderingContext2D, k: string, x: number, y: number, s = 1, flip = false) => {
    const [w, h] = MAP_SIZES[sfx(k)] ?? MAP_SIZES[k];
    const dw = w * s, dh = h * s;
    g.save();
    g.translate(ox + x * T, oy + y * T);
    if (!FLAT.has(k)) {
      // soft contact shadow, nudged toward the bottom-right (light from the top-left)
      g.fillStyle = 'rgba(10,25,10,0.32)';
      g.beginPath();
      g.ellipse(dw * 0.06, -dh * 0.02, dw * 0.4, Math.max(3, dw * 0.13), 0, 0, Math.PI * 2);
      g.fill();
    }
    if (flip) g.scale(-1, 1);
    g.drawImage(img(k), -dw / 2, -dh * 0.97, dw, dh);
    g.restore();
  };
  const rng = new Rng(7);
  const r = () => rng.next();

  // ---------------------------------------------------------------- base layer (field + frame)
  const BW = ARENA_PX_W + FX * 2 * T, BH = ARENA_PX_H + FY * 2 * T;
  const base = mk(BW, BH);
  const b = base.getContext('2d')!;
  const put = putAt(FX * T, FY * T);
  b.fillStyle = b.createPattern(img('grass_tile') as HTMLImageElement, 'repeat')!;
  b.fillRect(0, 0, BW, BH);
  // the painted map: its lanes line up with the bridges, its river with the field's middle
  const [mw, mh] = MAP_SIZES.map_full;
  const ts = 11 / (738 - 197); // tiles per source px (lane centres 197 / 738 -> x 3.5 / 14.5)
  b.drawImage(img('map_full'), FX * T - (197 * ts - 3.5) * T, FY * T - (835 * ts - 16) * T, mw, mh);
  // soft shade over the frame so the field reads as the arena
  b.fillStyle = 'rgba(16,40,16,0.22)';
  b.fillRect(0, 0, BW, FY * T - 6);
  b.fillRect(0, FY * T + ARENA_PX_H + 6, BW, FY * T);
  b.fillRect(0, 0, FX * T - 6, BH);
  b.fillRect(FX * T + ARENA_PX_W + 6, 0, FX * T, BH);
  // forest floor: mossy shade so the concealment band reads even between trees
  for (const f of ARENA.forests) {
    const y0 = FY * T + f.y * T, y1 = y0 + f.h * T;
    const gr = b.createLinearGradient(0, y0 - 10, 0, y1 + 10);
    gr.addColorStop(0, 'rgba(24,52,22,0)');
    gr.addColorStop(0.2, 'rgba(24,52,22,0.5)');
    gr.addColorStop(0.8, 'rgba(24,52,22,0.5)');
    gr.addColorStop(1, 'rgba(24,52,22,0)');
    b.fillStyle = gr;
    b.fillRect(FX * T + f.x * T, y0 - 10, f.w * T, y1 - y0 + 20);
  }
  // frame decor (reference layout): sakura + lanterns + rocks down both sides, torii at the lane ends
  const W = ARENA.width, H = ARENA.height;
  const frame: [string, number, number, number?, boolean?][] = [];
  for (const side of [0, 1]) {
    const x = side ? W + 0.9 : -0.9, fl = side === 1;
    frame.push(['bush', side ? W + 2.2 : -2.2, -3.5, 1.2, fl], ['rock_big', side ? W + 1.6 : -1.6, -1.2, 1.1, fl]);
    for (const y of [1.6, 10.6, 21.8, 31.2]) frame.push(['sakura_big', x - (side ? -0.3 : 0.3), y, 1.05, (y > 16) !== fl]);
    for (const y of [5.4, 19.6, 26.6]) frame.push(['lantern', side ? W + 0.55 : -0.55, y, 0.9]);
    for (const y of [8.0, 13.2, 24.2]) frame.push(['rock_mid', side ? W + 0.6 : -0.6, y, 0.8, fl]);
    for (const y of [3.4, 16.0, 29.0]) frame.push(['bush_flower', side ? W + 0.7 : -0.7, y, 0.8, fl]);
    frame.push(['rock_big', side ? W + 1.4 : -1.4, H + 1.6, 1.1, fl], ['bush', side ? W + 2.0 : -2.0, H + 3.4, 1.2, fl]);
  }
  frame.push(['rock_mid', 6.0, -0.4, 0.8], ['rock_mid', 12.0, -0.4, 0.8, true], ['bush', 9, -1.0, 1.0], ['rock_mid', 6.0, H + 1.3, 0.8, true], ['rock_mid', 12.0, H + 1.3, 0.8], ['bush', 9, H + 2.2, 1.0]);
  frame.sort((p, q) => p[2] - q[2]);
  for (const [k, x, y, s, f] of frame) put(b, k, x, y, s ?? 1, f);
  // field decor: torii at the far end of each lane, lanterns by the kings, a few tufts
  const field: [string, number, number, number?, boolean?][] = [
    ['torii_red', 3.5, 1.7, 0.9], ['torii_red', 14.5, 1.7, 0.9], ['lantern', 6.2, 1.9, 0.85], ['lantern', 11.8, 1.9, 0.85],
    ['grass', 7.0, 9.4, 0.7], ['flowers', 11.2, 10.6, 0.7], ['fern', 6.8, 22.2, 0.7, true], ['flowers', 11.0, 21.4, 0.7],
    ['lantern', 6.2, 31.6, 0.85], ['lantern', 11.8, 31.6, 0.85], ['torii_blue', 3.5, 32.25, 0.9], ['torii_blue', 14.5, 32.25, 0.9],
  ];
  for (const [k, x, y, s, f] of field) put(b, k, x, y, s ?? 1, f);

  // ---------------------------------------------------------------- top layer (same size as base)
  const top = mk(BW, BH);
  const t = top.getContext('2d')!;
  const tput = put;
  const rt = (FY + ARENA.riverTop) * T, rb = (FY + ARENA.riverBottom) * T;
  // stone banks straddling both river edges
  const bank = img('bank') as HTMLImageElement;
  const bw = bank.width / 2;
  for (const [y, flip] of [[rt, false], [rb, true]] as const) {
    for (let x = 0; x < BW; x += bw) {
      t.save();
      t.translate(x, y);
      if (flip) t.scale(1, -1);
      t.drawImage(bank, 0, -11, bw, 14);
      t.restore();
    }
  }
  // one tree species, loosely spaced in two staggered rows
  const TREE = theme ? 'sakura_small' : 'tree_conifer';
  const forestRows = (f: { y: number; h: number }) => {
    const items: [string, number, number, number, boolean][] = [];
    // trees stand on their base; on the far (north) bank keep the second row back from the water's edge
    const north = f.y < ARENA.riverTop;
    const rows = north ? [f.y + f.h * 0.3, f.y + f.h * 0.72] : [f.y + f.h * 0.45, f.y + f.h * 0.98];
    for (const [row, yy] of [[0, rows[0]], [1, rows[1]]] as const) {
      for (let x = -FX + (row ? 0.2 : 1.25) + r() * 0.4; x < ARENA.width + FX + 0.5; x += 2.0 + r() * 0.5) {
        items.push([TREE, x, yy + (r() - 0.5) * 0.2, 0.92 + r() * 0.16, r() < 0.5]);
      }
    }
    return items.sort((p, q) => p[2] - q[2]);
  };
  /** Mossy rocks lining a bank, leaving the bridge decks clear. */
  const bankRocks = (y: number) => {
    for (let x = -FX + 0.25 + r() * 0.3; x < ARENA.width + FX; x += 0.75 + r() * 0.35) {
      if (ARENA.bridges.some((bx) => Math.abs(x - bx) < ARENA.bridgeHalfWidth + 0.35)) continue;
      tput(t, r() < 0.65 ? 'rock_small' : 'rock_mid', x, y + (r() - 0.5) * 0.1, 0.5 + r() * 0.2, r() < 0.5);
    }
  };
  const north = ARENA.forests.filter((f) => f.y < ARENA.riverTop);
  const south = ARENA.forests.filter((f) => f.y >= ARENA.riverBottom);
  for (const f of north) for (const [k, x, y, s, fl] of forestRows(f)) tput(t, k, x, y, s, fl);
  bankRocks(ARENA.riverTop + 0.3);
  for (const bx of ARENA.bridges) {
    const dw = (ARENA.bridgeHalfWidth * 2 + 0.5) * T;
    const len = (ARENA.riverBottom - ARENA.riverTop + 1.1) * T;
    t.fillStyle = 'rgba(0,30,40,0.3)';
    t.fillRect((FX + bx) * T - dw / 2 + 6, (FY + ARENA.riverTop) * T, dw - 4, (ARENA.riverBottom - ARENA.riverTop) * T + 4);
    t.drawImage(img('bridge'), (FX + bx) * T - dw / 2, (FY + (ARENA.riverTop + ARENA.riverBottom) / 2) * T - len / 2, dw, len);
  }
  bankRocks(ARENA.riverBottom + 0.35);
  for (const f of south) for (const [k, x, y, s, fl] of forestRows(f)) tput(t, k, x, y, s, fl);
  return { base, top };
}

/** Code-drawn arena, used only if the map art failed to load. */
export function drawArenaFallback(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = ARENA_PX_W;
  c.height = ARENA_PX_H;
  const g = c.getContext('2d')!;
  const T = TILE;

  // grass checkerboard
  for (let y = 0; y < ARENA.height; y++)
    for (let x = 0; x < ARENA.width; x++) {
      g.fillStyle = (x + y) % 2 ? '#79ad5c' : '#72a656';
      g.fillRect(x * T, y * T, T, T);
    }
  // darker edge
  const edge = g.createLinearGradient(0, 0, ARENA_PX_W, 0);
  edge.addColorStop(0, 'rgba(20,40,20,0.35)');
  edge.addColorStop(0.08, 'rgba(0,0,0,0)');
  edge.addColorStop(0.92, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(20,40,20,0.35)');
  g.fillStyle = edge;
  g.fillRect(0, 0, ARENA_PX_W, ARENA_PX_H);

  // stone paths: lanes from bridges to towers, and a plaza joining guards to king
  const stone = (x: number, y: number, w: number, h: number) => {
    g.fillStyle = '#c8bfa9';
    roundRect(g, x * T, y * T, w * T, h * T, 10);
    g.fill();
    g.strokeStyle = 'rgba(90,80,60,0.35)';
    g.lineWidth = 1;
    for (let yy = y; yy < y + h; yy += 0.5) {
      const off = ((yy * 2) % 2) * 0.5;
      for (let xx = x + off; xx < x + w; xx += 1) g.strokeRect(xx * T + 1, yy * T + 1, T - 2, T / 2 - 2);
    }
  };
  for (const bx of ARENA.bridges) {
    stone(bx - 1.1, 6.5, 2.2, ARENA.riverTop - 6.5);
    stone(bx - 1.1, ARENA.riverBottom, 2.2, 25.5 - ARENA.riverBottom);
  }
  stone(3.5, 28.2, 11, 1.6);
  stone(3.5, 2.2, 11, 1.6);
  for (const y of [29, 3]) {
    g.fillStyle = '#c8bfa9';
    g.beginPath();
    g.arc(9 * T, y * T, 2.6 * T, 0, Math.PI * 2);
    g.fill();
  }

  // forests hugging the banks (drawn before the river so the bank edge sits on top)
  for (const f of ARENA.forests) forest(g, f.x * T, f.y * T, f.w * T, f.h * T, f.y < ARENA.riverTop);

  // river of spirit energy
  const rt = ARENA.riverTop * T, rb = ARENA.riverBottom * T;
  const rg = g.createLinearGradient(0, rt, 0, rb);
  rg.addColorStop(0, '#2a7e9c');
  rg.addColorStop(0.5, '#4fd1d6');
  rg.addColorStop(1, '#3a5fc9');
  g.fillStyle = rg;
  g.fillRect(0, rt, ARENA_PX_W, rb - rt);
  g.strokeStyle = 'rgba(220,255,255,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    g.beginPath();
    for (let x = 0; x <= ARENA_PX_W; x += 8) {
      const y = rt + (rb - rt) * (0.3 + i * 0.2) + Math.sin(x / 30 + i * 2) * 3;
      if (x === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  // banks
  g.fillStyle = '#5d6d4a';
  g.fillRect(0, rt - 4, ARENA_PX_W, 4);
  g.fillRect(0, rb, ARENA_PX_W, 4);

  // torii standing in the river (Itsukushima vibe)
  torii(g, 9 * T, rb - 4, 1.0);

  // bridges
  for (const bx of ARENA.bridges) {
    const x0 = (bx - ARENA.bridgeHalfWidth) * T, w = ARENA.bridgeHalfWidth * 2 * T;
    const y0 = rt - 14, h = rb - rt + 28;
    g.fillStyle = '#9a6035';
    roundRect(g, x0, y0, w, h, 6);
    g.fill();
    g.strokeStyle = '#5e3518';
    g.lineWidth = 1.5;
    for (let y = y0 + 6; y < y0 + h; y += 8) {
      g.beginPath();
      g.moveTo(x0 + 2, y);
      g.lineTo(x0 + w - 2, y);
      g.stroke();
    }
    // vermilion rails + posts
    g.fillStyle = '#d2412c';
    g.fillRect(x0 - 3, y0, 5, h);
    g.fillRect(x0 + w - 2, y0, 5, h);
    g.fillStyle = '#f1c94a';
    for (const yy of [y0, y0 + h / 2, y0 + h]) {
      g.beginPath();
      g.arc(x0 - 0.5, yy, 4, 0, Math.PI * 2);
      g.arc(x0 + w + 0.5, yy, 4, 0, Math.PI * 2);
      g.fill();
    }
  }

  // stone lanterns
  for (const [x, y] of [[6.2, 30.8], [11.8, 30.8], [6.2, 1.2], [11.8, 1.2]]) lantern(g, x * T, y * T);
  // sakura trees at the edges
  for (const [x, y] of [[0.6, 22.5], [17.4, 22.5], [0.6, 9.5], [17.4, 9.5], [0.4, 31], [17.6, 31], [0.4, 1], [17.6, 1]]) sakura(g, x * T, y * T);
  return c;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function torii(g: CanvasRenderingContext2D, cx: number, baseY: number, s: number) {
  const red = '#d2412c';
  g.fillStyle = 'rgba(0,0,0,0.18)';
  g.fillRect(cx - 34 * s, baseY - 2, 68 * s, 6);
  g.fillStyle = red;
  g.fillRect(cx - 24 * s, baseY - 54 * s, 6 * s, 54 * s);
  g.fillRect(cx + 18 * s, baseY - 54 * s, 6 * s, 54 * s);
  g.fillRect(cx - 30 * s, baseY - 46 * s, 60 * s, 5 * s);
  g.fillStyle = '#2a1a16';
  g.beginPath();
  g.moveTo(cx - 40 * s, baseY - 58 * s);
  g.quadraticCurveTo(cx, baseY - 52 * s, cx + 40 * s, baseY - 58 * s);
  g.lineTo(cx + 36 * s, baseY - 52 * s);
  g.quadraticCurveTo(cx, baseY - 47 * s, cx - 36 * s, baseY - 52 * s);
  g.closePath();
  g.fill();
}

function lantern(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = 'rgba(0,0,0,0.25)';
  g.beginPath();
  g.ellipse(x, y + 8, 9, 4, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#9d988f';
  g.fillRect(x - 3, y - 6, 6, 14);
  g.fillRect(x - 7, y - 14, 14, 8);
  g.fillStyle = '#ffe9a0';
  g.fillRect(x - 4, y - 13, 8, 5);
  g.fillStyle = '#77726a';
  g.beginPath();
  g.moveTo(x - 10, y - 14);
  g.lineTo(x, y - 21);
  g.lineTo(x + 10, y - 14);
  g.closePath();
  g.fill();
}

function sakura(g: CanvasRenderingContext2D, x: number, y: number) {
  g.fillStyle = 'rgba(0,0,0,0.2)';
  g.beginPath();
  g.ellipse(x, y + 10, 18, 7, 0, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#5a3a2a';
  g.fillRect(x - 3, y - 6, 6, 16);
  for (const [dx, dy, r, col] of [[-9, -10, 11, '#f6b6cf'], [8, -12, 12, '#f9c7da'], [0, -20, 12, '#f3a6c4'], [0, -9, 9, '#ffd6e5']] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    g.fill();
  }
}

/** Dense yokai forest strip: mossy ground, pines and bamboo, a soft dark rim so its edge reads clearly. */
function forest(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, top: boolean) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.fillStyle = '#3f6e3a';
  g.fillRect(x, y, w, h);
  // moss speckles
  let seed = Math.floor(x * 7 + y * 13);
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < (w * h) / 60; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(90,140,70,0.5)' : 'rgba(30,60,35,0.45)';
    g.beginPath();
    g.arc(x + rnd() * w, y + rnd() * h, 2 + rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }
  // trees: small pines / round canopies, staggered in two rows
  const step = 22;
  for (let tx = x + 10; tx < x + w - 6; tx += step) {
    for (let row = 0; row < 2; row++) {
      const cx = tx + (row ? step / 2 : 0) + (rnd() - 0.5) * 6;
      if (cx > x + w - 6) continue;
      const cy = y + h * (row ? 0.72 : 0.3) + (rnd() - 0.5) * 6;
      const r = 8 + rnd() * 4;
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(cx + 2, cy + r * 0.7, r, r * 0.45, 0, 0, Math.PI * 2);
      g.fill();
      if (rnd() < 0.3) {
        // bamboo cluster
        g.strokeStyle = '#8fbf5a';
        g.lineWidth = 2.5;
        for (let k = -1; k <= 1; k++) {
          g.beginPath();
          g.moveTo(cx + k * 4, cy + 8);
          g.lineTo(cx + k * 4 + 1, cy - 12);
          g.stroke();
        }
        g.fillStyle = '#6fa848';
        g.beginPath();
        g.ellipse(cx, cy - 12, 9, 4, 0.3, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = '#2a4f2c';
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#3d6e3a';
        g.beginPath();
        g.arc(cx - r * 0.25, cy - r * 0.3, r * 0.6, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  g.restore();
  // rim on the land side
  g.strokeStyle = 'rgba(20,45,25,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  const ey = top ? y : y + h;
  g.moveTo(x, ey);
  g.lineTo(x + w, ey);
  g.stroke();
}
