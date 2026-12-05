// Procedural placeholder art drawn on <canvas>. No external images are needed to run the game.
// Each Shikigami gets a 4 x 8 walk sheet (cols = walk phase, rows = S, SE, E, NE, N, NW, W, SW),
// exactly the layout real sprite sheets should use later.
import type { CardDef } from '../data/types';
import { getCard } from '../data/cards';

export const FRAME = 64;
export const SHEET_COLS = 4;
export const SHEET_ROWS = 8;

const hex = (c: number, a = 1) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
function shade(c: number, f: number) {
  const r = Math.max(0, Math.min(255, ((c >> 16) & 255) * f));
  const g = Math.max(0, Math.min(255, ((c >> 8) & 255) * f));
  const b = Math.max(0, Math.min(255, (c & 255) * f));
  return (r << 16) | (g << 8) | b;
}
const luminance = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

function newCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const ROW_ANGLE = (row: number) => ((90 - 45 * row) * Math.PI) / 180;

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, stroke?: string, lw = 2) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}
function tri(ctx: CanvasRenderingContext2D, pts: number[], fill: string, stroke?: string) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/** Xà Ma: a coiled purple serpent with a raised, swaying head. */
function drawSnake(ctx: CanvasRenderingContext2D, def: CardDef, row: number, col: number, ox: number, oy: number) {
  const a = ROW_ANGLE(row);
  const dx = Math.abs(Math.cos(a)) < 0.25 ? (Math.sin(a) > 0 ? 0.35 : -0.35) : Math.cos(a) > 0 ? 1 : -1;
  const away = Math.sin(a) < -0.4;
  const cx = ox + 32, base = oy + 57;
  const sway = [0, 2, 0, -2][col % 4];
  const body = hex(def.color), dark = hex(shade(def.color, 0.4)), belly = hex(shade(def.color, 1.6)), acc = hex(def.accent);
  // shadow-ish coil
  const coil = [[0, -5, 19, 7], [0, -10, 15, 6], [0, -15, 11, 5]];
  for (const [x, y, rx, ry] of coil) ellipse(ctx, cx + x, base + y, rx, ry, body, dark, 2);
  for (const [x, y, rx, ry] of coil) { ctx.fillStyle = acc; for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.ellipse(cx + x + k * rx * 0.55, base + y, 2.2, ry * 0.55, 0, 0, Math.PI * 2); ctx.fill(); } }
  // tail tip curling out behind
  tri(ctx, [cx - dx * 14, base - 4, cx - dx * 26, base - 12 - sway, cx - dx * 18, base - 9], body, dark);
  // neck: a chain of circles up to the head
  const hx = cx + dx * 7 + sway, hy = base - 38;
  for (let i = 0; i <= 5; i++) {
    const k = i / 5;
    ellipse(ctx, cx + (hx - cx) * k * k, base - 17 + (hy - (base - 17)) * k, 7.5 - k * 1.5, 6.5, body, dark, 1.5);
  }
  ctx.fillStyle = belly; ctx.beginPath(); ctx.ellipse(cx + (hx - cx) * 0.3, base - 25, 3, 7, 0, 0, Math.PI * 2); ctx.fill();
  // head: wide triangular snake head
  ellipse(ctx, hx, hy, 10, 7.5, body, dark, 2);
  tri(ctx, [hx - 9, hy - 1, hx, hy - 10, hx + 9, hy - 1], body, dark);
  if (!away) {
    ctx.fillStyle = '#ffe35a'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + s * 4.5 + dx * 1.5, hy - 1, 2.6, 3.2, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#1a0a20'; for (const s of [-1, 1]) ctx.fillRect(hx + s * 4.5 + dx * 1.5 - 0.7, hy - 3.5, 1.4, 5);
    ctx.strokeStyle = '#e03050'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(hx + dx * 2, hy + 6); ctx.lineTo(hx + dx * 3, hy + 11); ctx.lineTo(hx + dx * 3 - 3, hy + 14); ctx.moveTo(hx + dx * 3, hy + 11); ctx.lineTo(hx + dx * 3 + 3, hy + 14); ctx.stroke();
  } else {
    ctx.fillStyle = acc; ctx.fillRect(hx - 2, hy - 8, 4, 10);
  }
}

/** Cá Vàng: a plump orange goldfish with flowing fins, floating just above the ground. */
function drawFish(ctx: CanvasRenderingContext2D, def: CardDef, row: number, col: number, ox: number, oy: number) {
  const a = ROW_ANGLE(row);
  const dx = Math.abs(Math.cos(a)) < 0.2 ? (Math.sin(a) > 0 ? 1 : -1) : Math.cos(a) > 0 ? 1 : -1;
  const cx = ox + 32, base = oy + 57;
  const bob = [0, -2, 0, -2][col % 4], wag = [0, 4, 0, -4][col % 4];
  const cy = base - 24 + bob;
  const body = hex(0xff9a1a), dark = hex(0x9a3a0a), light = hex(0xffd27a);
  ctx.globalAlpha = 0.85;
  // flowing tail (two lobes) behind
  tri(ctx, [cx - dx * 11, cy, cx - dx * 28, cy - 13 + wag, cx - dx * 22, cy - 1], hex(0xff6a1a), dark);
  tri(ctx, [cx - dx * 11, cy, cx - dx * 28, cy + 13 + wag, cx - dx * 22, cy + 1], hex(0xff7a2a), dark);
  // dorsal + belly fins
  tri(ctx, [cx - dx * 4, cy - 9, cx + dx * 2, cy - 21 - wag * 0.3, cx + dx * 9, cy - 8], hex(0xff6a1a), dark);
  tri(ctx, [cx - dx * 1, cy + 8, cx - dx * 5, cy + 16, cx + dx * 5, cy + 9], hex(0xff6a1a), dark);
  ctx.globalAlpha = 1;
  ellipse(ctx, cx, cy, 15, 11, body, dark, 2);
  ctx.fillStyle = light; ctx.beginPath(); ctx.ellipse(cx + dx * 1, cy + 4, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
  // scales
  ctx.strokeStyle = dark; ctx.lineWidth = 1; for (const k of [-6, 0, 6]) { ctx.beginPath(); ctx.arc(cx + k * dx * 0.8, cy - 1, 4, 0.2, Math.PI - 0.2); ctx.stroke(); }
  // eye
  ellipse(ctx, cx + dx * 8, cy - 3, 4, 4.2, '#ffffff', dark, 1);
  ellipse(ctx, cx + dx * 9, cy - 3, 2, 2.2, '#1a1220');
  ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx + dx * 13, cy + 3, 2, 0, Math.PI); ctx.stroke();
  // little water drops under it
  ctx.fillStyle = 'rgba(150,220,255,0.7)'; for (const [x, y] of [[-8, 14], [4, 17], [10, 13]]) { ctx.beginPath(); ctx.arc(cx + x, cy + y + (col % 2), 2.2, 0, Math.PI * 2); ctx.fill(); }
}

/** Draw one chibi frame with its feet at (ox+32, oy+57). */
export function drawChibi(ctx: CanvasRenderingContext2D, def: CardDef, row: number, col: number, ox = 0, oy = 0) {
  if (def.shape === 'snake') return drawSnake(ctx, def, row, col, ox, oy);
  if (def.shape === 'fish') return drawFish(ctx, def, row, col, ox, oy);
  const a = ROW_ANGLE(row);
  const dx = Math.cos(a), dy = Math.sin(a);
  const facingAway = dy < -0.4;
  const bob = col % 2 === 1 ? -2 : 0;
  const step = col === 1 ? 1 : col === 3 ? -1 : 0;
  const cx = ox + 32;
  const base = oy + 57;
  const body = def.color;
  const dark = hex(shade(body, 0.45));
  const acc = def.accent;
  const giant = def.shape === 'giant';
  const bird = def.shape === 'bird';
  const spirit = def.shape === 'spirit';
  const headR = giant ? 12 : 14;
  const bodyRx = giant ? 15 : 10;
  const bodyRy = giant ? 12 : 9;
  const bodyY = base - (bird ? 16 : 11) + bob;
  const headY = bodyY - bodyRy - headR + 6;
  const px = -dy, py = dx; // perpendicular

  // back layers ----------------------------------------------------------
  if (def.shape === 'lady') {
    // long hair behind
    ellipse(ctx, cx - dx * 2, headY + 6, headR + 2, headR + 7, hex(shade(acc, luminance(acc) > 0.6 ? 0.35 : 0.8)));
  }
  if (bird) {
    const flap = col % 2 === 0 ? 0 : 6;
    const wing = hex(shade(body, 0.8));
    tri(ctx, [cx - 6, bodyY - 4, cx - 28, bodyY - 14 + flap, cx - 20, bodyY + 6], wing, dark);
    tri(ctx, [cx + 6, bodyY - 4, cx + 28, bodyY - 14 + flap, cx + 20, bodyY + 6], wing, dark);
  }

  // legs / base ----------------------------------------------------------
  if (spirit) {
    // wispy tail
    const sway = (col - 1.5) * 2;
    tri(ctx, [cx - 8, bodyY + 4, cx + 8, bodyY + 4, cx - dx * 6 + sway, base - 1], hex(shade(body, 0.85), 0.85));
  } else if (!bird) {
    const fx = 5;
    for (const s of [-1, 1]) {
      const fwd = step * s * 3;
      ellipse(ctx, cx + px * fx * s + dx * fwd, base - 2 + dy * fwd * 0.5, giant ? 5 : 4, 3, hex(shade(body, 0.35)));
    }
  }

  // body -----------------------------------------------------------------
  ellipse(ctx, cx, bodyY, bodyRx, bodyRy, hex(shade(body, 0.85)), dark);
  // sash in accent color
  ctx.fillStyle = hex(acc, 0.9);
  ctx.fillRect(cx - bodyRx + 2, bodyY - 1, bodyRx * 2 - 4, 3);
  // arms
  for (const s of [-1, 1]) {
    const swing = step * s * 2;
    ellipse(ctx, cx + px * (bodyRx + 1) * s + dx * swing, bodyY - 1, 3.5, 4.5, hex(shade(body, 0.75)), dark, 1);
  }

  // head -----------------------------------------------------------------
  ellipse(ctx, cx, headY, headR, headR - 1, hex(body), dark);

  // accessories
  switch (def.shape) {
    case 'oni':
    case 'giant':
      tri(ctx, [cx - 9, headY - 8, cx - 5, headY - headR - 7, cx - 2, headY - 11], hex(acc), dark);
      tri(ctx, [cx + 9, headY - 8, cx + 5, headY - headR - 7, cx + 2, headY - 11], hex(acc), dark);
      break;
    case 'beast':
      tri(ctx, [cx - 12, headY - 4, cx - 9, headY - headR - 9, cx - 3, headY - 10], hex(body), dark);
      tri(ctx, [cx + 12, headY - 4, cx + 9, headY - headR - 9, cx + 3, headY - 10], hex(body), dark);
      tri(ctx, [cx - 9, headY - 6, cx - 8, headY - headR - 4, cx - 5, headY - 9], hex(acc));
      tri(ctx, [cx + 9, headY - 6, cx + 8, headY - headR - 4, cx + 5, headY - 9], hex(acc));
      break;
    case 'bird':
      if (!facingAway) tri(ctx, [cx + dx * 8 - 3, headY + 3, cx + dx * 8 + 3, headY + 3, cx + dx * 16, headY + 6 + dy * 3], hex(0xffc23a), dark);
      tri(ctx, [cx - 4, headY - headR + 2, cx, headY - headR - 8, cx + 4, headY - headR + 2], hex(acc));
      break;
    case 'monk':
      ellipse(ctx, cx, headY - headR + 4, headR + 7, 5, hex(acc), dark);
      ellipse(ctx, cx, headY - headR + 1, 7, 5, hex(acc), dark);
      break;
    case 'lady':
      ellipse(ctx, cx, headY - headR + 3, headR - 2, 6, hex(shade(acc, luminance(acc) > 0.6 ? 0.35 : 0.8)));
      ellipse(ctx, cx + 9, headY - headR + 3, 3.5, 3.5, hex(0xff5f8f));
      break;
    case 'spirit': {
      const flick = col % 2 ? 2 : 0;
      tri(ctx, [cx - 5, headY - headR + 3, cx, headY - headR - 9 - flick, cx + 5, headY - headR + 3], hex(acc, 0.95));
      break;
    }
  }

  // face -----------------------------------------------------------------
  if (!facingAway) {
    const sep = 3 + 3.5 * Math.abs(dy);
    const fcx = cx + dx * 6;
    const fcy = headY + 1 + Math.max(0, dy) * 2;
    const eye = luminance(body) > 0.6 ? '#1b1b28' : '#fff8e8';
    for (const s of [-1, 1]) {
      if (Math.abs(dy) < 0.3 && s * dx < 0) continue; // profile: one eye
      ellipse(ctx, fcx + s * sep * (Math.abs(dy) < 0.3 ? 0 : 1), fcy, 2.4, 3, eye);
    }
    // blush
    ctx.fillStyle = 'rgba(255,120,140,0.35)';
    ctx.beginPath();
    ctx.ellipse(fcx, fcy + 5, 6, 2, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // glyph on the chest / back
  ctx.font = `bold ${giant ? 13 : 11}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP","MS Mincho",serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = luminance(acc) > 0.5 ? '#1a1220' : '#fff8e8';
  ctx.fillStyle = hex(luminance(body) > 0.55 ? shade(body, 0.3) : 0xfff6e0);
  ctx.fillText(def.glyph, cx, bodyY + 3);
}

/** 4 x 8 walk sheet for a shikigami. */
export function makeUnitSheet(def: CardDef): HTMLCanvasElement {
  const c = newCanvas(FRAME * SHEET_COLS, FRAME * SHEET_ROWS);
  const ctx = c.getContext('2d')!;
  for (let r = 0; r < SHEET_ROWS; r++) for (let col = 0; col < SHEET_COLS; col++) drawChibi(ctx, def, r, col, col * FRAME, r * FRAME);
  return c;
}

/** Totem (Đại linh): stone shrine pedestal with a spirit orb. 96 x 96. */
export function makeTotem(def: CardDef): HTMLCanvasElement {
  const c = newCanvas(96, 96);
  const ctx = c.getContext('2d')!;
  const body = def.color;
  // pedestal
  ellipse(ctx, 48, 80, 30, 10, '#6d6a66', '#3a3836');
  ctx.fillStyle = '#8a8680';
  ctx.fillRect(26, 58, 44, 22);
  ctx.strokeStyle = '#3a3836';
  ctx.lineWidth = 2;
  ctx.strokeRect(26, 58, 44, 22);
  ellipse(ctx, 48, 58, 22, 7, '#a19d96', '#3a3836');
  // spirit
  const g = ctx.createRadialGradient(44, 34, 4, 48, 38, 26);
  g.addColorStop(0, hex(shade(body, 1.4)));
  g.addColorStop(1, hex(body));
  ctx.beginPath();
  ctx.arc(48, 38, 22, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = hex(def.accent);
  ctx.stroke();
  // ears / horns hint
  tri(ctx, [30, 24, 34, 8, 40, 20], hex(body), hex(def.accent));
  tri(ctx, [66, 24, 62, 8, 56, 20], hex(body), hex(def.accent));
  ctx.font = 'bold 22px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = luminance(body) > 0.55 ? '#1a1220' : '#fff6e0';
  ctx.fillText(def.glyph, 48, 40);
  // shimenawa rope
  ctx.strokeStyle = '#e9d9a6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(26, 64);
  ctx.quadraticCurveTo(48, 72, 70, 64);
  ctx.stroke();
  return c;
}

/** Spell sigil. */
export function makeSpellIcon(def: CardDef, size = 96): HTMLCanvasElement {
  const c = newCanvas(size, size);
  const ctx = c.getContext('2d')!;
  const s = size / 96;
  ctx.scale(s, s);
  const g = ctx.createRadialGradient(48, 48, 6, 48, 48, 44);
  g.addColorStop(0, hex(shade(def.color, 1.3)));
  g.addColorStop(1, hex(shade(def.color, 0.6)));
  ctx.beginPath();
  ctx.arc(48, 48, 40, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = hex(def.accent);
  ctx.stroke();
  // star seal (seiman)
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    const x = 48 + Math.cos(a) * 33, y = 48 + Math.sin(a) * 33;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = hex(def.accent, 0.55);
  ctx.lineWidth = 2;
  ctx.stroke();
  // ofuda paper
  ctx.fillStyle = '#fbf3dc';
  ctx.fillRect(36, 26, 24, 44);
  ctx.strokeStyle = hex(def.accent);
  ctx.strokeRect(36, 26, 24, 44);
  ctx.font = 'bold 20px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#b3141e';
  ctx.fillText(def.glyph, 48, 48);
  return c;
}

/** Portrait used on cards in the HUD and DOM screens. */
export function makeCardArt(def: CardDef, size = 128): HTMLCanvasElement {
  if (def.type === 'spell') return makeSpellIcon(def, size);
  const c = newCanvas(size, size);
  const ctx = c.getContext('2d')!;
  if (def.type === 'totem') {
    ctx.drawImage(makeTotem(def), 0, 0, size, size);
    return c;
  }
  const s = size / 64;
  ctx.save();
  ctx.scale(s, s);
  ctx.translate(0, 2);
  if (def.spawn) {
    // group card: draw the members small
    ctx.scale(0.62, 0.62);
    const offs = [[-2, 0], [36, 0], [-2, 38], [36, 38]];
    def.spawn.forEach((_sp, i) => {
      const m = getCard(def.spawn![i].unit);
      drawChibi(ctx, m, 0, 0, offs[i][0] + 2, offs[i][1] - 4);
    });
  } else {
    drawChibi(ctx, def, 0, 0, 0, -2);
  }
  ctx.restore();
  return c;
}

/** Shrine tower art. side 0 = blue roof, side 1 = red roof. */
export function makeTower(side: number, king: boolean, broken = false): HTMLCanvasElement {
  const W = king ? 136 : 104, H = king ? 150 : 120;
  const c = newCanvas(W, H);
  const ctx = c.getContext('2d')!;
  const roof = side === 0 ? 0x2f6fd0 : 0xc83a32;
  const roofDark = shade(roof, 0.6);
  const cx = W / 2;
  const groundY = H - 14;
  // stone platform
  ellipse(ctx, cx, groundY, W * 0.46, 12, '#5f5c58');
  ctx.fillStyle = '#9b968e';
  ctx.fillRect(cx - W * 0.42, groundY - 22, W * 0.84, 22);
  ctx.strokeStyle = '#4a4744';
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - W * 0.42, groundY - 22, W * 0.84, 22);
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.42 + (W * 0.84 * i) / 5, groundY - 22);
    ctx.lineTo(cx - W * 0.42 + (W * 0.84 * i) / 5, groundY);
    ctx.stroke();
  }
  if (broken) {
    // rubble
    for (let i = 0; i < 9; i++) {
      const x = cx - W * 0.35 + ((i * 37) % (W * 0.7));
      const y = groundY - 26 - ((i * 13) % 14);
      tri(ctx, [x, y, x + 10, y - 8, x + 18, y + 2], '#7c766e', '#3d3a36');
    }
    ctx.fillStyle = hex(roofDark);
    ctx.fillRect(cx - 18, groundY - 40, 36, 8);
    return c;
  }
  // hall
  const hallTop = groundY - (king ? 84 : 64);
  ctx.fillStyle = '#f3e7cf';
  ctx.fillRect(cx - W * 0.3, hallTop + 18, W * 0.6, groundY - 22 - hallTop - 18);
  // vermilion pillars
  ctx.fillStyle = '#d2412c';
  for (const s of [-1, 1]) ctx.fillRect(cx + s * W * 0.27 - 4, hallTop + 16, 8, groundY - 22 - hallTop - 16);
  ctx.fillStyle = '#3b2a22';
  ctx.fillRect(cx - 10, groundY - 42, 20, 20);
  // roof (curved eaves)
  ctx.beginPath();
  ctx.moveTo(cx - W * 0.48, hallTop + 22);
  ctx.quadraticCurveTo(cx - W * 0.3, hallTop + 12, cx - W * 0.2, hallTop);
  ctx.lineTo(cx + W * 0.2, hallTop);
  ctx.quadraticCurveTo(cx + W * 0.3, hallTop + 12, cx + W * 0.48, hallTop + 22);
  ctx.closePath();
  ctx.fillStyle = hex(roof);
  ctx.fill();
  ctx.strokeStyle = hex(roofDark);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = hex(roofDark);
  ctx.fillRect(cx - W * 0.22, hallTop - 6, W * 0.44, 7);
  if (king) {
    // upper roof
    ctx.beginPath();
    ctx.moveTo(cx - W * 0.34, hallTop - 4);
    ctx.quadraticCurveTo(cx - W * 0.2, hallTop - 14, cx - W * 0.12, hallTop - 26);
    ctx.lineTo(cx + W * 0.12, hallTop - 26);
    ctx.quadraticCurveTo(cx + W * 0.2, hallTop - 14, cx + W * 0.34, hallTop - 4);
    ctx.closePath();
    ctx.fillStyle = hex(roof);
    ctx.fill();
    ctx.stroke();
    // golden finials
    ellipse(ctx, cx, hallTop - 30, 5, 5, '#f1c94a', '#8a6a1a');
  }
  // plaque
  ctx.fillStyle = '#1e1a16';
  ctx.fillRect(cx - 9, hallTop + 20, 18, 16);
  ctx.font = 'bold 12px "Hiragino Mincho ProN","Yu Mincho","Noto Serif CJK JP",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f1c94a';
  ctx.fillText(king ? '王' : '社', cx, hallTop + 28);
  // shimenawa
  ctx.strokeStyle = '#e9d9a6';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - W * 0.28, hallTop + 40);
  ctx.quadraticCurveTo(cx, hallTop + 50, cx + W * 0.28, hallTop + 40);
  ctx.stroke();
  return c;
}

/** White paper doll (người giấy) left behind by defeated units. */
export function makePaperDoll(): HTMLCanvasElement {
  const c = newCanvas(40, 48);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fbf8f0';
  ctx.strokeStyle = '#b9b1a0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(20, 9, 7, 0, Math.PI * 2);
  ctx.moveTo(13, 17);
  ctx.lineTo(27, 17);
  ctx.lineTo(37, 25);
  ctx.lineTo(27, 26);
  ctx.lineTo(28, 46);
  ctx.lineTo(21, 46);
  ctx.lineTo(20, 33);
  ctx.lineTo(19, 46);
  ctx.lineTo(12, 46);
  ctx.lineTo(13, 26);
  ctx.lineTo(3, 25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#c0392b';
  ctx.fillRect(18, 20, 4, 8);
  return c;
}

/** Soft round puff used for smoke / glow particles. */
export function makePuff(color = 0xffffff, size = 32): HTMLCanvasElement {
  const c = newCanvas(size, size);
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  g.addColorStop(0, hex(color, 1));
  g.addColorStop(1, hex(color, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function makePetal(): HTMLCanvasElement {
  const c = newCanvas(12, 12);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffc6dc';
  ctx.beginPath();
  ctx.ellipse(6, 6, 5, 3, 0.6, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

/** Quỷ hỏa (spirit flame) icon. */
export function makeFlame(size = 32): HTMLCanvasElement {
  const c = newCanvas(size, size);
  const ctx = c.getContext('2d')!;
  const s = size / 32;
  ctx.scale(s, s);
  const g = ctx.createLinearGradient(0, 4, 0, 30);
  g.addColorStop(0, '#e6c8ff');
  g.addColorStop(0.5, '#a05bff');
  g.addColorStop(1, '#4b1fb3');
  ctx.beginPath();
  ctx.moveTo(16, 2);
  ctx.bezierCurveTo(24, 10, 28, 16, 26, 22);
  ctx.bezierCurveTo(24, 29, 8, 31, 6, 22);
  ctx.bezierCurveTo(5, 16, 11, 14, 12, 8);
  ctx.bezierCurveTo(14, 12, 16, 12, 16, 2);
  ctx.fillStyle = g;
  ctx.fill();
  ellipse(ctx, 16, 22, 5, 5, 'rgba(255,255,255,0.75)');
  return c;
}
