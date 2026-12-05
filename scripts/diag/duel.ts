// Elixir-equal duels between cards on one bank (towers removed). npx tsx scripts/diag/duel.ts [reps=3]
import { World } from '../../src/combat/World';
import { CARDS, getCard } from '../../src/data/cards';
import { spawnList } from '../../src/cards/CardStats';
const REPS = +(process.argv[2] ?? 3);
const MULTI = ['xich','luc','kim','lam','nhom_thienta','danglung','tanyeu','dobich','kysinh','cotnu','sondong','tamvi','quanho','thietthu','huynhthao','quybinhdoi','dungsi','docnhan','bachlang','hoadieu','daomo'];
const BENCH = ['sontho','tieudo','tuyetnu','daithiencau'];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
function duel(a: string, b: string, rep: number, flip: boolean) {
  const ca = getCard(a), cb = getCard(b);
  const L = ca.cost * cb.cost / gcd(ca.cost, cb.cost);
  const na = L / ca.cost, nb = L / cb.cost;
  const w = new World({ decks: [Array(10).fill(a), Array(10).fill(b)] as any, levels: [{}, {}], seed: 100 + rep });
  w.units = w.units.filter((u) => u.kind !== 'tower');
  const place = (cid: string, n: number, side: 0 | 1, y: number) => {
    const def = getCard(cid);
    for (let k = 0; k < n; k++) {
      const x = 9 + (k - (n - 1) / 2) * 1.5 + (rep - 1) * 0.3;
      const list = spawnList(def);
      list.forEach((e, i) => { const u = w.spawnUnit(e.def, side, Math.max(0.6, Math.min(17.4, x + Math.cos(i * 2) * 0.5)), y + Math.sin(i * 2) * 0.5, 1, e.scale); u.deployTimer = 0; });
    }
  };
  // side 0 = a unless flipped; side 0 starts south (y 26), side 1 north (y 21)
  const [s0, n0, s1, n1] = flip ? [b, nb, a, na] : [a, na, b, nb];
  place(s0, n0, 0, 26); place(s1, n1, 1, 21);
  const hp0 = () => w.units.filter((u) => u.alive && u.kind !== 'tower').reduce((t, u) => t + (u.side === 0 ? u.hp : 0), 0);
  const hp1 = () => w.units.filter((u) => u.alive && u.kind !== 'tower').reduce((t, u) => t + (u.side === 1 ? u.hp : 0), 0);
  const tot = [hp0(), hp1()];
  for (let t = 0; t < 20 * 60; t++) {
    w.update(1 / 20); w.events.length = 0;
    if (hp0() <= 0 || hp1() <= 0) break;
  }
  const f0 = hp0() / tot[0], f1 = hp1() / tot[1];
  const fa = flip ? f1 : f0, fb = flip ? f0 : f1;
  return fa > fb ? 1 : fa < fb ? 0 : 0.5;
}
const all = [...MULTI, ...BENCH];
const res: Record<string, Record<string, number>> = {};
for (let i = 0; i < MULTI.length; i++) for (const b of all) {
  const a = MULTI[i]; if (a === b) continue;
  if (MULTI.includes(b) && MULTI.indexOf(b) < i) continue;
  let s = 0, n = 0;
  for (let r = 0; r < REPS; r++) for (const f of [false, true]) { s += duel(a, b, r, f); n++; }
  (res[a] ??= {})[b] = s / n; (res[b] ??= {})[a] = 1 - s / n;
}
console.log(JSON.stringify(res));
