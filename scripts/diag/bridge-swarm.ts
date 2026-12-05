// Diagnostic: a swarm marching to a bridge — does it stall at the bridge mouth?
import { World } from '../../src/combat/World';
import { PRESET_DECKS, getCard } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
const card = process.argv[2] ?? 'daomo', n = Number(process.argv[3] ?? 10), lane = Number(process.argv[4] ?? 3.5);
const DT = 1 / 30;
const w = new World({ decks: [PRESET_DECKS[0].cards, PRESET_DECKS[1].cards], levels: [{}, {}], seed: 5 });
const rng = new Rng(9);
const us = [];
for (let i = 0; i < n; i++) us.push(w.spawnUnit(getCard(card), 0, lane + (rng.next() - 0.5) * 2.4, 19.5 + rng.next() * 2.5, 1));
let t = 0;
const last = us.map((u) => ({ x: u.x, y: u.y }));
for (let step = 0; step < 30 * 14; step++) {
  w.update(DT); w.events.length = 0; t += DT;
  if (step % 15 === 14) {
    const slow = us.filter((u, i) => u.alive && Math.hypot(u.x - last[i].x, u.y - last[i].y) < 0.25).length;
    const ys = us.filter((u) => u.alive).map((u) => u.y);
    console.log(`t=${t.toFixed(1)} slow=${slow}/${us.length} y:${Math.min(...ys).toFixed(1)}..${Math.max(...ys).toFixed(1)} states:${[...new Set(us.map((u) => u.state))]} tgt:${us[0].target?.name ?? '-'}`);
    us.forEach((u, i) => { last[i] = { x: u.x, y: u.y }; });
  }
}
