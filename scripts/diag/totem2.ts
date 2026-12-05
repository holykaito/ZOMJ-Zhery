import { World } from '../../src/combat/World';
import { getCard } from '../../src/data/cards';
import { spawnList } from '../../src/cards/CardStats';
const PUSH = ['sontho','quanho','tamvi','huynhthao','cotnu','tieudo'];
function run(tid: string, n: number, skills: boolean) {
  const w = new World({ decks: [Array(10).fill(tid), Array(10).fill('sontho')] as any, levels: [{}, {}], seed: 7 });
  w.units = w.units.filter((u) => u.kind !== 'tower');
  const spawn = (cid: string, side: 0 | 1, x: number, y: number) => spawnList(getCard(cid)).forEach((e, i) => { const u = w.spawnUnit(e.def, side, x + Math.cos(i * 2) * 0.5, y + Math.sin(i * 2) * 0.5, 1, e.scale); u.deployTimer = 0; if (!skills && cid === tid) u.skills = []; });
  spawn(tid, 0, 9, 25);
  for (let k = 0; k < n; k++) spawn(PUSH[k], 1, 5 + (k % 4) * 2.7, 20);
  const start = w.units.filter((u) => u.side === 1).reduce((t, u) => t + u.hp, 0);
  let died = -1, raised = 0;
  for (let t = 0; t < 1000; t++) { w.update(1 / 20); w.events.length = 0;
    raised = Math.max(raised, w.units.filter((u) => u.side === 0 && u.alive && /quybinh/.test(u.cardId) && u.cardId !== tid).length);
    const tot = w.units.find((u) => u.cardId === tid && u.alive); if (!tot) { died = t / 20; break; }
    if (!w.units.some((u) => u.side === 1 && u.alive)) break; }
  const left = w.units.filter((u) => u.side === 1 && u.alive).reduce((s, u) => s + u.hp, 0);
  return `diệt ${((1 - left / start) * 100).toFixed(0)}% trụ ${died < 0 ? 'sống' : died.toFixed(0) + 's'} lính-triệu-hồi-tối-đa ${raised}`;
}
for (const id of ['thanlong', 'quybinh']) for (const n of [2, 3, 4, 5]) console.log(id, n * 3 + 'qh', 'có kỹ năng:', run(id, n, true), '| bỏ kỹ năng:', run(id, n, false));
