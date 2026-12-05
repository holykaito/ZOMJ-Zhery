import { World } from '../../src/combat/World';
import { PRESET_DECKS, getCard } from '../../src/data/cards';
const card = process.argv[2] ?? 'daomo', n = Number(process.argv[3] ?? 10), lane = Number(process.argv[4] ?? 3.5), foe = process.argv[5];
const DT = 1 / 30;
for (const seed of [1, 2, 3]) {
  const w = new World({ decks: [PRESET_DECKS[0].cards, PRESET_DECKS[1].cards], levels: [{}, {}], seed });
  // play via the real deploy formation, as close to the bank as allowed
  const list = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = 0.55 + n * 0.08; return [lane + Math.cos(a) * r, 19.2 + Math.sin(a) * r]; });
  const us = list.map(([x, y]) => w.spawnUnit(getCard(card), 0, Math.max(0.5, x), y, 1));
  if (foe) w.spawnUnit(getCard(foe), 1, lane + 1, 11, 1);
  let t = 0, stall = 0, prev = us.map((u) => u.y), worst = 0, crossAt = -1;
  for (let step = 0; step < 30 * 16; step++) {
    w.update(DT); w.events.length = 0; t += DT;
    if (step % 15 === 14) {
      const moved = us.filter((u, i) => u.alive && u.y > 13.5 && u.y < 19.5 && prev[i] - u.y < 0.15 && u.state !== 'ATTACK').length;
      const inz = us.filter((u) => u.alive && u.y > 13.5 && u.y < 19.5).length;
      if (inz && moved === inz) { stall += 0.5; } else { worst = Math.max(worst, stall); stall = 0; }
      prev = us.map((u) => u.y);
    }
  }
  console.log(`seed ${seed}: worst full-stall ${Math.max(worst, stall)}s, states ${[...new Set(us.map((u) => u.state))]}, ys ${Math.min(...us.map((u) => u.y)).toFixed(1)}..${Math.max(...us.map((u) => u.y)).toFixed(1)}`);
}
{
  const w = new World({ decks: [PRESET_DECKS[0].cards, PRESET_DECKS[1].cards], levels: [{}, {}], seed: 1 });
  const us = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = 0.55 + n * 0.08; return w.spawnUnit(getCard(card), 0, Math.max(0.5, lane + Math.cos(a) * r), 19.2 + Math.sin(a) * r, 1); });
  if (foe) w.spawnUnit(getCard(foe), 1, lane + 1, 11, 1);
  for (let step = 1; step <= 30 * 10; step++) {
    w.update(DT); w.events.length = 0;
    if (step % 15 === 0) console.log((step / 30).toFixed(1), us.map((u) => `${u.x.toFixed(1)},${u.y.toFixed(1)}${u.state[0]}`).join(' '));
  }
}
