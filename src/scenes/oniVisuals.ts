// Battle-only drawing for the Bách Quỷ batch: zones, head icons, orbiting stars, barrier butterflies, moth projectile.
// Reads sim state only (never changes it) and uses Graphics only, so it stays cheap on phones.
import type Phaser from 'phaser';
import type { Zone } from '../entities/Zone';
import type { Unit } from '../entities/Unit';
import { sx, sy } from './layout';

type G = Phaser.GameObjects.Graphics;

export function butterfly(g: G, x: number, y: number, s: number, ph: number, c1: number, c2: number, a: number) {
  const fl = 0.3 + 0.7 * Math.abs(Math.sin(ph)), w = 5 * s * fl;
  g.fillStyle(c1, a).fillEllipse(x - w * 0.8, y - 3 * s, w * 1.5, 8 * s).fillEllipse(x + w * 0.8, y - 3 * s, w * 1.5, 8 * s);
  g.fillStyle(c2, a).fillEllipse(x - w * 0.6, y + 3 * s, w, 5.5 * s).fillEllipse(x + w * 0.6, y + 3 * s, w, 5.5 * s);
  g.fillStyle(0x2a1a1a, a).fillRect(x - 0.7 * s, y - 5 * s, 1.4 * s, 10 * s);
}

export function drawMoth(g: G, x: number, y: number, ph: number) {
  const fl = 0.3 + 0.7 * Math.abs(Math.sin(ph)), w = 5.5 * fl;
  g.fillStyle(0xffffff, 0.25).fillCircle(x, y, 8);
  g.fillStyle(0xf8f8f0, 0.95).fillEllipse(x - w * 0.8, y - 1.5, w * 1.6, 6.5).fillEllipse(x + w * 0.8, y - 1.5, w * 1.6, 6.5);
  g.fillStyle(0xdcdccc, 0.95).fillEllipse(x - w * 0.6, y + 2, w, 3.8).fillEllipse(x + w * 0.6, y + 2, w, 3.8);
  g.fillStyle(0x6a6a58, 1).fillEllipse(x, y, 2, 7.5);
}

/** Draws the new zone kinds. Returns true when it handled the zone. */
export function drawOniZone(zg: G, pg: G, z: Zone, t: number, x: number, y: number, r: number, fade: number): boolean {
  const seed = z.id * 1.37;
  switch (z.kind) {
    case 'arrowfield': {
      // Ngự Soạn Tân: a sheaf of golden arrows flies up from the archer, arcs over and lands in the area; they stay stuck while the slow lasts
      const e = z.duration - z.remaining, fall = Math.max(0.1, z.params.fall ?? 0.4);
      const ox = sx(z.params.ox ?? z.x), oy = sy(z.params.oy ?? z.y) - 30;
      zg.fillStyle(0x3a2a10, 0.12 * fade).fillCircle(x, y, r);
      zg.lineStyle(2, 0xe8c040, 0.45 * fade).strokeCircle(x, y, r);
      for (let i = 0; i < 14; i++) {
        const an = seed + i * 2.39, d = r * 0.9 * Math.sqrt((i * 0.618) % 1);
        const gx = x + Math.cos(an) * d, gy = y + Math.sin(an) * d;
        const ph = Math.min(1, e / fall - (i % 4) * 0.04);
        if (ph <= 0) continue;
        if (ph < 1) {
          const at = (q: number) => ({ x: ox + (gx - ox) * q, y: oy + (gy - oy) * q - Math.sin(q * Math.PI) * 150 });
          const a0 = at(ph), a1 = at(Math.max(0, ph - 0.06));
          pg.lineStyle(5, 0xffe066, 0.3).lineBetween(a1.x, a1.y, a0.x, a0.y);
          pg.lineStyle(2.5, 0xe0a820, 1).lineBetween(a1.x, a1.y, a0.x, a0.y);
          pg.fillStyle(0xfff2a0, 1).fillCircle(a0.x, a0.y, 2.4);
        } else {
          zg.fillStyle(0xc8a860, 0.5 * fade).fillEllipse(gx, gy, 10, 4);
          zg.lineStyle(2.5, 0xe0a820, fade).lineBetween(gx - 3, gy - 16, gx, gy);
          zg.fillStyle(0xffe066, fade).fillTriangle(gx - 3, gy - 16, gx - 7, gy - 20, gx - 1, gy - 21);
          zg.fillStyle(0xfff2a0, fade).fillCircle(gx, gy, 1.6);
        }
      }
      return true;
    }
    case 'foxbloom': {
      // Bất Tương Hồ Thiền: a pale pink zone with little foxes trotting around
      zg.fillStyle(0xffc8e2, 0.2 * fade).fillCircle(x, y, r);
      zg.fillStyle(0xffe4f0, 0.14 * fade).fillCircle(x, y, r * 0.65);
      zg.lineStyle(2, 0xffa8d0, 0.7 * fade).strokeCircle(x, y, r);
      for (let i = 0; i < 4; i++) {
        const an = seed + t * 1.3 + (i * Math.PI) / 2, rr = r * (i % 2 ? 0.55 : 0.78);
        const fx = x + Math.cos(an) * rr, fy = y + Math.sin(an) * rr * 0.75 - 6, dir = Math.sin(an) > 0 ? -1 : 1, hop = Math.abs(Math.sin(t * 9 + i)) * 3;
        const yy = fy - hop;
        pg.fillStyle(0x000000, 0.2 * fade).fillEllipse(fx, fy + 4, 14, 4);
        pg.fillStyle(0xfff4f8, fade).fillEllipse(fx - dir * 8, yy - 1 + Math.sin(t * 10 + i) * 2, 9, 5); // tail
        pg.fillStyle(0xffa8c4, fade).fillEllipse(fx, yy, 13, 7);                                           // body
        pg.fillStyle(0xffa8c4, fade).fillCircle(fx + dir * 7, yy - 3, 4.2);                                 // head
        pg.fillTriangle(fx + dir * 5, yy - 6, fx + dir * 5 + 3, yy - 11, fx + dir * 8, yy - 6);             // ears
        pg.fillTriangle(fx + dir * 8, yy - 6, fx + dir * 10.5, yy - 11, fx + dir * 11, yy - 5);
        pg.fillStyle(0x4a1a2a, fade).fillCircle(fx + dir * 8.5, yy - 3.5, 0.9);
      }
      return true;
    }
    case 'carpmist': {
      // Huệ Bỉ Thọ: a faintly green area around a carp streamer (koinobori)
      zg.fillStyle(0x9fe0b0, 0.16 * fade).fillCircle(x, y, r);
      zg.fillStyle(0xc8f4d0, 0.1 * fade).fillCircle(x, y, r * 0.6);
      zg.lineStyle(2, 0x7fd89a, 0.6 * fade).strokeCircle(x, y, r);
      zg.fillStyle(0x3a2a20, fade).fillRect(x - 1.5, y - 52, 3, 52);
      zg.fillStyle(0xd8b040, fade).fillCircle(x, y - 53, 3);
      // the streamer: five wind-filled segments, waving
      const segs = 6, len = 34, top = y - 46;
      let px = x + 2, py = top;
      for (let i = 0; i < segs; i++) {
        const k = i / (segs - 1), wave = Math.sin(t * 4 - i * 0.8 + seed) * (2 + i * 1.3);
        const nx = px + len / segs, ny = top + wave + i * 0.8;
        const hh = 8 * (1 - k * 0.55);
        pg.fillStyle(i % 2 ? 0xe85a2a : 0xf27a3a, fade).fillEllipse((px + nx) / 2, (py + ny) / 2, len / segs + 3, hh * 2);
        pg.lineStyle(1, 0xffd0a0, 0.6 * fade).strokeCircle((px + nx) / 2, (py + ny) / 2, hh * 0.45);
        px = nx; py = ny;
      }
      pg.fillStyle(0xd84a1a, fade).fillTriangle(px - 2, py, px + 9, py - 8 + Math.sin(t * 5) * 2, px + 9, py + 8 + Math.sin(t * 5 + 1) * 2); // tail
      pg.fillStyle(0xffffff, fade).fillCircle(x + 7, top - 2, 2.6);
      pg.fillStyle(0x1a1a1a, fade).fillCircle(x + 7.6, top - 2, 1.2);
      return true;
    }
    case 'smokeveil': {
      // Yên Yên La: a faint white smoke that drifts
      zg.fillStyle(0xffffff, 0.1 * fade).fillCircle(x, y, r);
      for (let i = 0; i < 10; i++) {
        const an = seed + i * 0.63 + t * 0.35 * (i % 2 ? 1 : -1), rr = r * (0.2 + 0.65 * ((i * 0.37) % 1));
        const bx = x + Math.cos(an) * rr, by = y + Math.sin(an) * rr * 0.8 - 6 - Math.sin(t * 1.5 + i) * 4;
        zg.fillStyle(0xf4f4fa, 0.2 * fade).fillCircle(bx, by, r * (0.3 + 0.12 * Math.sin(t + i)));
        pg.fillStyle(0xffffff, 0.12 * fade).fillCircle(bx + 3, by - 4, r * 0.2);
      }
      zg.lineStyle(1.5, 0xe8e8f0, 0.35 * fade).strokeCircle(x, y, r);
      return true;
    }
    case 'rainfield': {
      // Vũ Nữ: a blue patch of falling rain with ripples
      zg.fillStyle(0x4a7ad0, 0.17 * fade).fillCircle(x, y, r);
      zg.lineStyle(2, 0x9fc8ff, 0.5 * fade).strokeCircle(x, y, r);
      for (let i = 0; i < 30; i++) {
        const an = seed + i * 2.39, d = r * 0.97 * Math.sqrt((i * 0.618) % 1);
        const gx = x + Math.cos(an) * d, gy = y + Math.sin(an) * d;
        const ph = (t * 2.2 + i * 0.173) % 1, fy = gy - 70 * (1 - ph);
        pg.lineStyle(1.5, 0xd8ecff, 0.75 * fade).lineBetween(gx - 2, fy - 9, gx, fy);
        if (ph > 0.85) zg.lineStyle(1, 0xe8f4ff, 0.7 * fade).strokeEllipse(gx, gy, (ph - 0.85) * 90, (ph - 0.85) * 36);
      }
      return true;
    }
  }
  return false;
}

/** Small icons floating above the head (mute, taunt, poison skull, Tà Nhãn eye). */
export function drawHeadIcons(o: G, cx: number, y: number, u: Unit, eye: { n: number; fuse: boolean } | undefined, t: number) {
  const icons: string[] = [];
  let mute = false, taunt = false, poison = false;
  for (const st of u.statuses) {
    if (st.remaining <= 0) continue;
    if (st.type === 'mute') mute = true;
    else if (st.type === 'taunt') taunt = true;
    else if (st.type === 'poison') poison = true;
  }
  if (mute) icons.push('mute');
  if (taunt) icons.push('taunt');
  if (poison) icons.push('skull');
  if (eye) icons.push('eye');
  if (!icons.length) return;
  const step = 17;
  let x = cx - ((icons.length - 1) * step) / 2;
  for (const k of icons) {
    const bob = Math.sin(t * 4 + x) * 1.2, yy = y + bob;
    if (k === 'mute') {
      // prohibition sign
      o.fillStyle(0xffffff, 0.9).fillCircle(x, yy, 7.5);
      o.lineStyle(2.6, 0xd82a2a, 1).strokeCircle(x, yy, 6).lineBetween(x - 4.2, yy + 4.2, x + 4.2, yy - 4.2);
    } else if (k === 'taunt') {
      // angry face
      o.fillStyle(0xe83a2a, 1).fillCircle(x, yy, 7.5);
      o.lineStyle(1, 0x5a0a0a, 1).strokeCircle(x, yy, 7.5);
      o.lineStyle(1.8, 0x2a0505, 1).lineBetween(x - 5, yy - 4.5, x - 1, yy - 2).lineBetween(x + 5, yy - 4.5, x + 1, yy - 2);
      o.fillStyle(0xffffff, 1).fillCircle(x - 2.7, yy - 0.3, 1.4).fillCircle(x + 2.7, yy - 0.3, 1.4);
      o.lineStyle(1.6, 0x2a0505, 1).beginPath().arc(x, yy + 6, 3.4, Math.PI * 1.15, Math.PI * 1.85).strokePath();
    } else if (k === 'skull') {
      // green skull
      o.fillStyle(0x0c2a0c, 0.9).fillCircle(x, yy - 1, 8);
      o.fillStyle(0x7fe04a, 1).fillCircle(x, yy - 1.5, 6.4).fillRect(x - 3.2, yy + 2, 6.4, 4);
      o.fillStyle(0x0c2a0c, 1).fillCircle(x - 2.4, yy - 1.5, 1.8).fillCircle(x + 2.4, yy - 1.5, 1.8).fillRect(x - 0.6, yy + 1, 1.2, 1.6);
      o.lineStyle(1, 0x2f7a1a, 1).lineBetween(x - 1, yy + 3, x - 1, yy + 6).lineBetween(x + 1, yy + 3, x + 1, yy + 6);
    } else {
      // Tà Nhãn: pale purple eye, deep purple once all marks are in
      const full = !!eye?.fuse, col = full ? 0x5a1a90 : 0xc9a2f0, a = full ? 0.75 + 0.25 * Math.sin(t * 12) : 0.55 + 0.45 * Math.min(1, (eye?.n ?? 1) / 5);
      o.fillStyle(0x140a1e, 0.8).fillEllipse(x, yy, 20, 12);
      o.fillStyle(col, a).fillEllipse(x, yy, 17, 9);
      o.fillStyle(full ? 0xe8d0ff : 0xffffff, 0.95).fillCircle(x, yy, 3.3);
      o.fillStyle(0x1a0a2a, 1).fillCircle(x, yy, 1.8);
      for (let i = 0; i < Math.min(5, eye?.n ?? 0); i++) o.fillStyle(col, 1).fillRect(x - 7 + i * 3.2, yy + 7, 2, 2);
    }
    x += step;
  }
}

/** Hoang: one star per stack circling the body; bigger, brighter and faster while in astral state. */
export function drawHoangStars(o: G, cx: number, cy: number, rad: number, stk: number, on: boolean, t: number) {
  const R = rad + (on ? 10 : 4);
  for (let i = 0; i < stk; i++) {
    const an = t * (on ? 3.2 : 1.6) + (i / Math.max(1, stk)) * Math.PI * 2, sx0 = cx + Math.cos(an) * R, sy0 = cy + Math.sin(an) * R * 0.5 - (on ? 4 : 0);
    const sz = on ? 6 : 3.2;
    if (on) o.fillStyle(0xc8a8ff, 0.3).fillCircle(sx0, sy0, sz * 2);
    o.fillStyle(on ? 0xfff2b0 : 0xe8d8ff, on ? 1 : 0.9);
    const pts: { x: number; y: number }[] = [];
    for (let j = 0; j < 8; j++) { const a2 = an * 2 + (j * Math.PI) / 4, rr = j % 2 ? sz * 0.4 : sz; pts.push({ x: sx0 + Math.cos(a2) * rr, y: sy0 + Math.sin(a2) * rr }); }
    o.fillPoints(pts as any, true);
    if (on) o.fillStyle(0xffffff, 0.95).fillCircle(sx0, sy0, 1.8);
  }
}

/** Bất Tri Hỏa: red-orange barrier with orange and bright blue butterflies fluttering inside. */
export function drawButterflyBarrier(g: G, o: G, px: number, py: number, r: number, id: number, t: number) {
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.2);
  g.fillStyle(0xff5a1a, 0.11 + 0.04 * pulse).fillCircle(px, py, r);
  g.fillStyle(0xff8a3a, 0.08).fillCircle(px, py, r * 0.62);
  g.lineStyle(2.5, 0xff6a2a, 0.55 + 0.25 * pulse).strokeCircle(px, py, r);
  g.lineStyle(1, 0xffc080, 0.4).strokeCircle(px, py, r * (0.93 + 0.03 * pulse));
  for (let i = 0; i < 14; i++) {
    const blue = i % 3 === 2, an = id + i * 0.9 + t * (0.35 + (i % 4) * 0.12) * (i % 2 ? 1 : -1), rr = r * (0.2 + 0.72 * ((i * 0.618) % 1));
    const bx = px + Math.cos(an) * rr, by = py + Math.sin(an) * rr * 0.75 - 12 - Math.sin(t * 2 + i) * 5;
    if (blue) { o.fillStyle(0x7fe8ff, 0.25).fillCircle(bx, by, 9); butterfly(o, bx, by, 1.1, t * 11 + i, 0x2ac8ff, 0xb8f4ff, 1); }
    else butterfly(o, bx, by, 1, t * 10 + i, 0xff5a1a, 0xffa040, 0.95);
  }
}

/** Bất Tương Hồ Thiền: a small die floating over a unit (blue on her, red on swapped targets) for as long as the swap lasts. */
export function drawDie(g: G, cx: number, cy: number, col: number, edge: number, n: number, t: number) {
  const y = cy + Math.sin(t * 3 + cx) * 1.5, h = 6;
  g.fillStyle(0x000000, 0.3).fillEllipse(cx, y + 9, 12, 4);
  g.fillStyle(col, 1).fillRect(cx - h, y - h, h * 2, h * 2);
  g.lineStyle(1.5, edge, 1).strokeRect(cx - h, y - h, h * 2, h * 2);
  const o = 3.2, pos: Record<number, number[][]> = { 1: [[0, 0]], 5: [[-o, -o], [o, -o], [0, 0], [-o, o], [o, o]], 6: [[-o, -o], [o, -o], [-o, 0], [o, 0], [-o, o], [o, o]] };
  for (const [dx, dy] of pos[n]) g.fillStyle(0xffffff, 1).fillCircle(cx + dx, y + dy, 1.2);
}
