// Battle-only rendering: a compact row of small badges under a unit's HP bar showing its debuffs (squares),
// buffs (diamonds) and marks / stacks (circles with pips). Reads sim state only, never changes it.
import type Phaser from 'phaser';
import type { Unit } from '../entities/Unit';
import type { World } from '../combat/World';

export interface Badge { c: number; shape: 'sq' | 'dia' | 'dot'; n?: number; max?: number; pulse?: boolean }

const DEBUFF_COL: Record<string, number> = {
  mute: 0xb06be0, taunt: 0xe04040, root: 0x4caf50, slow: 0x7fd0ff, slowMove: 0x7fd0ff, atkSlow: 0x9fb8ff, burn: 0xff8a2a, poison: 0x8ad13a,
  healCut: 0xff7ab0, vuln: 0xd0583a, weaken: 0xb0a090, morph: 0xffb0ff, chaos: 0xffe04a, sleep: 0x5a7ad8,
};
const BUFF_COL: Record<string, number> = { atkUp: 0xff9a3a, hasteAtk: 0xffe27a, hasteMove: 0x6fe0b0, defUp: 0x5aa0ff, rangeUp: 0xf5d24a, mend: 0x6fe08a, rangedDef: 0x9ad0ff };
const DEBUFFS = new Set(Object.keys(DEBUFF_COL));

/** Bách Mục eye stacks per target id, rebuilt once per frame by the scene. */
export function eyeMarks(w: World, out: Map<number, { n: number; fuse: boolean }>) {
  out.clear();
  for (const u of w.units) {
    if (!u.alive) continue;
    const s = u.skill('multi_eye');
    const eyes = s?.mem.eyes as Record<number, { n: number; at: number }> | undefined;
    if (!eyes) continue;
    for (const k of Object.keys(eyes)) { const e = eyes[+k]; if (e.n > 0 || e.at > 0) out.set(+k, { n: e.at > 0 ? s!.params.stacks : e.n, fuse: e.at > 0 }); }
  }
}

export function badgesFor(w: World, u: Unit, eyes: Map<number, { n: number; fuse: boolean }>): Badge[] {
  const out: Badge[] = [];
  const seen = new Set<string>();
  for (const st of u.statuses) {
    if (st.remaining <= 0) continue;
    if (st.key === 'erode') {
      const per = w.getUnit(st.sourceId)?.skill('toxic_flame')?.params.erode ?? 0.05;
      out.push({ c: 0xd0583a, shape: 'dot', n: Math.max(1, Math.round(st.value / per)), max: 10 });
      continue;
    }
    if (st.key === 'soulfire') { out.push({ c: 0xff6a2a, shape: 'dot', n: 1, max: 1 }); continue; }
    if (st.type === 'stun') continue; // drawn as stars over the head
    const key = st.type;
    if (seen.has(key)) continue;
    seen.add(key);
    if (DEBUFFS.has(key)) out.push({ c: DEBUFF_COL[key], shape: 'sq' });
    else if (BUFF_COL[key] !== undefined) out.push({ c: BUFF_COL[key], shape: 'dia' });
  }
  if (u.shield > 0) out.push({ c: 0xeaf6ff, shape: 'dia' });
  const ey = eyes.get(u.id);
  if (ey) out.push({ c: 0xa84ae0, shape: 'dot', n: ey.n, max: 5, pulse: ey.fuse });
  if (u.poisonStacks > 0) out.push({ c: 0x8ad13a, shape: 'dot', n: u.poisonStacks, max: 5 });
  // own stacks
  const lord = u.skill('serpent_lord');
  if (lord?.mem.snakes) out.push({ c: 0x9a4ae0, shape: 'dot', n: lord.mem.snakes, max: lord.params.cap, pulse: lord.mem.emp > w.time });
  const astral = u.skill('astral');
  if (astral?.mem.stk) out.push({ c: 0xffe27a, shape: 'dot', n: astral.mem.stk, max: astral.params.max });
  const tails = u.skill('peacock_tails');
  if (tails?.mem.tails) out.push({ c: 0x3ac8e0, shape: 'dot', n: tails.mem.tails, max: tails.params.stacks });
  const sh = u.skill('siege_haste');
  if (sh?.mem.n) out.push({ c: 0xffb04a, shape: 'dot', n: sh.mem.n, max: Math.round(sh.params.max / sh.params.per) });
  return out.slice(0, 6);
}

/** Draw the row centred on x, top at y. Shapes only (no text) so it stays cheap on phones. */
export function drawBadges(g: Phaser.GameObjects.Graphics, x: number, y: number, list: Badge[], t: number) {
  if (!list.length) return;
  const S = 8, GAP = 2;
  let bx = x - (list.length * (S + GAP) - GAP) / 2;
  for (const b of list) {
    const cx = bx + S / 2, cy = y + S / 2;
    const a = b.pulse ? 0.6 + 0.4 * Math.sin(t * 10) : 1;
    if (b.shape === 'sq') {
      g.fillStyle(0x140c08, 0.85).fillRect(bx - 1, y - 1, S + 2, S + 2);
      g.fillStyle(b.c, a).fillRect(bx, y, S, S);
    } else if (b.shape === 'dia') {
      g.fillStyle(0x140c08, 0.85).fillPoints([{ x: cx, y: y - 2 }, { x: cx + S / 2 + 2, y: cy }, { x: cx, y: y + S + 2 }, { x: cx - S / 2 - 2, y: cy }], true);
      g.fillStyle(b.c, a).fillPoints([{ x: cx, y: y }, { x: cx + S / 2, y: cy }, { x: cx, y: y + S }, { x: cx - S / 2, y: cy }], true);
    } else {
      g.fillStyle(0x140c08, 0.85).fillCircle(cx, cy, S / 2 + 1);
      g.fillStyle(b.c, a).fillCircle(cx, cy, S / 2);
      const n = Math.min(b.n ?? 0, b.max ?? 6);
      if (n > 1) {
        const m = Math.min(n, 10), w0 = m * 3;
        for (let i = 0; i < m; i++) g.fillStyle(0xffffff, 0.95).fillRect(cx - w0 / 2 + i * 3, y + S + 3, 2, 2);
      }
    }
    bx += S + GAP;
  }
}
