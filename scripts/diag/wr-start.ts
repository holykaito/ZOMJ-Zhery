// Balance check: many AI-vs-AI matches with random decks; per-card win rate when the card is in a deck.
// npx tsx scripts/diag/card-winrates.ts [matches=300] [seed=1]
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { CARDS } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
import { startLevel } from '../../src/data/config';
const LV = Object.fromEntries(CARDS.map((c) => [c.id, startLevel(c.rarity)]));
const N = +(process.argv[2] ?? 300), SEED = +(process.argv[3] ?? 1);
const DT = 1 / 20;
const ids = CARDS.filter((c) => !['xich', 'luc', 'kim', 'lam'].includes(c.id) || true).map((c) => c.id);
const stat: Record<string, { w: number; n: number; played: number }> = {};
for (const id of ids) stat[id] = { w: 0, n: 0, played: 0 };
const t0 = Date.now();
for (let m = 0; m < N; m++) {
  const rng = new Rng(SEED * 10000 + m);
  const pick = () => { const a = [...ids]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 10); };
  const decks: [string[], string[]] = [pick(), pick()];
  const w = new World({ decks, levels: [LV, LV], seed: SEED * 10000 + m });
  const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, 'hard', () => rng.next())];
  while (w.phase !== 'ended') {
    ais[0].update(w, DT); ais[1].update(w, DT); w.update(DT);
    for (const e of w.events) if (e.type === 'card') stat[e.cardId].played++;
    w.events.length = 0;
  }
  const win = w.result!.winner;
  for (const s of [0, 1]) for (const id of new Set(decks[s])) {
    stat[id].n++;
    if (win === s) stat[id].w += 1; else if (win === -1) stat[id].w += 0.5;
  }
}
const rows = Object.entries(stat).map(([id, s]) => ({ id, rar: CARDS.find((c) => c.id === id)!.rarity, cost: CARDS.find((c) => c.id === id)!.cost, wr: s.w / Math.max(1, s.n), n: s.n, pl: s.played / Math.max(1, s.n), type: CARDS.find((c) => c.id === id)!.type }));
rows.sort((a, b) => b.wr - a.wr);
for (const r of rows) console.log(`${r.id.padEnd(14)} ${r.rar.padEnd(4)} ${String(r.cost).padStart(2)}  ${(r.wr * 100).toFixed(1).padStart(5)}%  n=${r.n}  plays/match=${r.pl.toFixed(2)}  ${r.type}`);
for (const t of ['shikigami', 'totem', 'spell']) { const rs = rows.filter((r) => r.type === t); console.log(`avg ${t}: ${(rs.reduce((a, r) => a + r.wr, 0) / rs.length * 100).toFixed(1)}%  plays/match ${(rs.reduce((a, r) => a + r.pl, 0) / rs.length).toFixed(2)}`); }
console.log(`${N} matches in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
