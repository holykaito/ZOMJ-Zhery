// Diagnostic: how often units drop a still-valid target, and how often they flip back (A -> B -> A).
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { PRESET_DECKS } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
const DT = 1 / 30;
const reasons: Record<string, number> = {};
const cat: Record<string, number> = {}, fc: Record<string, number> = {};
let switches = 0, flips = 0, unitSec = 0, waterCross = 0, waterUnits = 0;
for (let m = 0; m < 20; m++) {
  const rng = new Rng(100 + m);
  const w = new World({ decks: [PRESET_DECKS[m % PRESET_DECKS.length].cards, PRESET_DECKS[(m + 2) % PRESET_DECKS.length].cards], levels: [{}, {}], seed: 100 + m });
  const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, 'normal', () => rng.next())];
  const hist = new Map<number, { cur: any; prev: any; t: number }>();
  let t = 0;
  while (w.phase !== 'ended') {
    ais[0].update(w, DT); ais[1].update(w, DT); w.update(DT); w.events.length = 0; t += DT;
    for (const u of w.units) {
      if (u.kind !== 'shikigami' || !u.alive) continue;
      unitSec += DT;
      const h = hist.get(u.id) ?? { cur: null, prev: null, t: 0 };
      if (u.target !== h.cur) {
        if (h.cur && h.cur.alive && u.target) {
          switches++;
          if (h.cur.kind !== 'tower' && u.target.kind === 'tower') { const o = h.cur; const r = `${u.name}->${o.name} inv=${o.invisible} bur=${o.burrowed} spirit=${o.spirit} side=${o.side===u.side} gap=${(Math.hypot(o.x-u.x,o.y-u.y)).toFixed(1)} sight=${u.stats.sight} forced=${!!u.forcedTarget}`; reasons[r.replace(/gap=[\d.]+ /,'')] = (reasons[r.replace(/gap=[\d.]+ /,'')] ?? 0) + 1; }
          const k = `${h.cur.kind === 'tower' ? 'T' : 'U'}->${u.target.kind === 'tower' ? 'T' : 'U'}`; cat[k] = (cat[k] ?? 0) + 1;
          if (u.target === h.prev && t - h.t < 3) { const f = k + (u.state); fc[f] = (fc[f] ?? 0) + 1; }
          if (u.target === h.prev && t - h.t < 3) flips++;
        }
        h.prev = h.cur; h.cur = u.target; h.t = t;
      }
      hist.set(u.id, h);
    }
  }
}
console.log(`switches away from live target: ${switches}, flip-backs within 3s: ${flips}, per unit-minute: ${(switches / unitSec * 60).toFixed(2)}`);
console.log(cat, fc);
console.log(Object.entries(reasons).sort((a,b)=>b[1]-a[1]).slice(0,15));
