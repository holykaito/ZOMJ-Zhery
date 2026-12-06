// 2v2 determinism + sanity: two copies of a 4-AI match must stay identical, towers carry summed HP.
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { pvpBot } from '../../src/ai/PvpBot';
import { CARDS } from '../../src/data/cards';

const build = (seed: number, l: number[]) => {
  const bots = [0, 1, 2, 3].map((i) => pvpBot(seed + 7919 * (i + 1)));
  const lv = (n: number) => Object.fromEntries(CARDS.map((c) => [c.id, n]));
  const w = new World({ decks: [bots[0].deck, bots[2].deck], levels: [lv(l[0]), lv(l[2])], seed, towerLevels: [l[0], l[2]],
    partner: { decks: [bots[1].deck, bots[3].deck], levels: [lv(l[1]), lv(l[3])], towerLevels: [l[1], l[3]] } });
  const ai = [0, 1, 2, 3].map((i) => new AIController((i >> 1) as 0 | 1, 'normal', () => w.rng.next(), bots[i].style));
  return { w, step: () => { ai.forEach((a, i) => w.asPlayer((i >> 1) as 0 | 1, i & 1, () => a.update(w, 1 / 60))); w.update(1 / 60); } };
};
const sig = (w: World) => w.units.reduce((h, u) => (Math.imul(h ^ Math.round(u.x * 100 + u.y * 7 + u.hp), 16777619) >>> 0), 7) + w.sides[0].elixir + w.partner![1].elixir;
let bad = 0, ended = 0;
for (let seed = 1; seed <= 6; seed++) {
  const a = build(seed, [3, 9, 6, 6]), b = build(seed, [3, 9, 6, 6]);
  const king = (x: ReturnType<typeof build>) => x.w.towers(0).find((t) => t.kind === 'tower')!.maxHp;
  if (seed === 1) { const w1 = build(1, [6, 6, 6, 6]).w, w2 = build(1, [3, 9, 6, 6]).w; console.log('tower hp 6+6 vs 3+9 (king)', w1.towers(0).map((t) => t.maxHp).join(','), '|', w2.towers(0).map((t) => t.maxHp).join(',')); void king; }
  for (let t = 0; t < 60 * 200 && a.w.phase !== 'ended'; t++) {
    a.step(); b.step();
    if (t % 60 === 0 && sig(a.w) !== sig(b.w)) { bad++; console.log('DESYNC seed', seed, 't', t); break; }
  }
  if (a.w.phase === 'ended') ended++;
  console.log('seed', seed, 'time', a.w.time.toFixed(0), 'result', JSON.stringify(a.w.result), 'plays', a.w.sides.map((s) => s.cardsPlayed), a.w.partner!.map((s) => s.cardsPlayed));
}
console.log(bad ? 'FAIL desync' : 'OK', 'ended', ended);
