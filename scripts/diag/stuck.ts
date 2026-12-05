// Diagnostic: ground units that stay in MOVE state but barely move for 2 s, grouped by where they are.
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { PRESET_DECKS } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
import { ARENA } from '../../src/data/config';
const DT = 1 / 30;
const N = Number(process.argv[2] ?? 30);
let stuck = 0, unitSec = 0;
const where: Record<string, number> = {};
const samples: string[] = [];
for (let m = 0; m < N; m++) {
  const rng = new Rng(300 + m);
  const w = new World({ decks: [PRESET_DECKS[m % PRESET_DECKS.length].cards, PRESET_DECKS[(m + 1) % PRESET_DECKS.length].cards], levels: [{}, {}], seed: 300 + m });
  const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, 'hard', () => rng.next())];
  const hist = new Map<number, { x: number; y: number; t: number; flagged: boolean }>();
  let t = 0;
  while (w.phase !== 'ended') {
    ais[0].update(w, DT); ais[1].update(w, DT); w.update(DT); w.events.length = 0; t += DT;
    for (const u of w.units) {
      if (u.kind !== 'shikigami' || !u.alive || u.flying) continue;
      unitSec += DT;
      const moving = u.state === 'MOVE' && !u.stunned && !u.rooted && u.dormant <= 0;
      let h = hist.get(u.id);
      if (!h || !moving) { hist.set(u.id, { x: u.x, y: u.y, t, flagged: false }); continue; }
      if (Math.hypot(u.x - h.x, u.y - h.y) > 0.5) { hist.set(u.id, { x: u.x, y: u.y, t, flagged: false }); continue; }
      if (t - h.t > 2 && !h.flagged) {
        h.flagged = true;
        stuck++;
        const nearB = ARENA.bridges.some((b) => Math.abs(u.x - b) < 2.5) && Math.abs(u.y - (ARENA.riverTop + ARENA.riverBottom) / 2) < 3.5;
        const k = nearB ? 'bridge' : 'other';
        where[k] = (where[k] ?? 0) + 1;
        if (nearB && samples.length < 12) samples.push(`${u.name} side${u.side} at ${u.x.toFixed(2)},${u.y.toFixed(2)} tgt ${u.target?.name} ${u.target?.x.toFixed(1)},${u.target?.y.toFixed(1)} v=${u.vx.toFixed(2)},${u.vy.toFixed(2)} near: ` + w.units.filter((o) => o !== u && o.alive && !o.flying && Math.hypot(o.x - u.x, o.y - u.y) < 1.3).map((o) => `${o.name}/s${o.side}/${o.state}@${o.x.toFixed(1)},${o.y.toFixed(1)}`).join(' '));
      }
    }
  }
}
console.log(`stuck events: ${stuck} (${(stuck / unitSec * 60).toFixed(2)} per unit-minute)`, where);
console.log(samples.join('\n'));
