// Totem (Đại Linh) defence check: how much mixed push (in elixir) one totem holds off. npx tsx scripts/diag/totem.ts
import { World } from '../../src/combat/World';
import { getCard, CARDS } from '../../src/data/cards';
import { spawnList } from '../../src/cards/CardStats';
const PUSH = ['sontho','quanho','tamvi','huynhthao','cotnu','tieudo','hacvo','thietthu']; // costs 3 each
const TOT = CARDS.filter((c) => c.type === 'totem');
function run(tid: string, n: number) {
  const w = new World({ decks: [Array(10).fill(tid), Array(10).fill('sontho')] as any, levels: [{}, {}], seed: 7 });
  w.units = w.units.filter((u) => u.kind !== 'tower');
  const spawn = (cid: string, side: 0 | 1, x: number, y: number) => spawnList(getCard(cid)).forEach((e, i) => { const u = w.spawnUnit(e.def, side, x + Math.cos(i * 2) * 0.5, y + Math.sin(i * 2) * 0.5, 1, e.scale); u.deployTimer = 0; });
  spawn(tid, 0, 9, 25);
  let cost = 0;
  for (let k = 0; k < n; k++) { const c = PUSH[k % PUSH.length]; spawn(c, 1, 5 + (k % 4) * 2.7, 20 - Math.floor(k / 4)); cost += getCard(c).cost; }
  let dealt = 0; const start = w.units.filter((u) => u.side === 1).reduce((t, u) => t + u.hp, 0);
  let t = 0; let totemDiedAt = -1;
  for (; t < 20 * 50; t++) {
    w.update(1 / 20); w.events.length = 0;
    const tot = w.units.find((u) => u.side === 0 && u.cardId === tid);
    if (!tot || !tot.alive) { totemDiedAt = t / 20; break; }
    if (!w.units.some((u) => u.side === 1 && u.alive)) break;
  }
  const left = w.units.filter((u) => u.side === 1 && u.alive).reduce((s, u) => s + u.hp, 0);
  return { cost, held: totemDiedAt < 0 || !w.units.some((u) => u.side === 0 && u.cardId === tid && u.alive) ? (totemDiedAt < 0) : false, killed: 1 - left / start, diedAt: totemDiedAt };
}
for (const c of TOT) {
  let maxN = 0, killed = 0, life = 0;
  for (let n = 1; n <= 8; n++) { const r = run(c.id, n); if (r.held) maxN = n; if (n === 4) { killed = r.killed; life = r.diedAt; } }
  const mc = maxN * 3;
  console.log(`${c.id.padEnd(10)} ${c.rarity.padEnd(4)} cost ${c.cost}  holds ${maxN} cards (${mc} qh) ratio ${(mc / c.cost).toFixed(2)}  vs4: killed ${(killed * 100).toFixed(0)}% totemDiedAt ${life < 0 ? 'survived' : life.toFixed(1) + 's'}`);
}
console.log('--- push of 1/2/3 cards (3/6/9 qh): % push HP killed, seconds totem survives');
for (const c of TOT) console.log(c.id.padEnd(10), c.rarity.padEnd(4), c.cost, [1, 2, 3].map((n) => { const r = run(c.id, n); return `${(r.killed * 100).toFixed(0)}%/${r.diedAt < 0 ? 'sống' : r.diedAt.toFixed(0) + 's'}`; }).join('  '));
