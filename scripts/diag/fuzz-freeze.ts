// Freeze hunt: random all-card decks, AI vs AI, checks every tick for exceptions, non-finite numbers and slow updates.
// Run: npx tsx scripts/diag/fuzz-freeze.ts [matches] [seed0]
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { CARDS } from '../../src/data/cards';
import { Rng } from '../../src/core/rng';
import { MATCH } from '../../src/data/config';

const N = Number(process.argv[2] ?? 30), S0 = Number(process.argv[3] ?? 1000), DT = 1 / 30;
let worst = 0, bad = 0;
for (let m = 0; m < N; m++) {
  const rng = new Rng(S0 + m);
  const pick = () => { const a = CARDS.map((c) => c.id); const out: string[] = []; while (out.length < 10) { const i = Math.floor(rng.next() * a.length); out.push(a.splice(i, 1)[0]); } return out; };
  const levels = [{}, {}];
  const w = new World({ decks: [pick(), pick()], levels: levels as any, seed: S0 + m });
  const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, 'hard', () => rng.next())];
  const chaos = m % 2 === 1; // odd matches: side 0 is a random clicker (any slot, any spot) instead of the AI
  let nextClick = 0;
  let steps = 0;
  try {
    while (w.phase !== 'ended' && steps < (MATCH.duration + MATCH.overtime + 5) / DT) {
      if (chaos) {
        if (w.time >= nextClick) { nextClick = w.time + 0.3 + rng.next() * 1.2; w.sides[0].elixir = 10; w.playCard(0, Math.floor(rng.next() * 4), rng.next() * 18, rng.next() * 32); }
      } else ais[0].update(w, DT);
      ais[1].update(w, DT);
      const t0 = performance.now();
      w.update(DT);
      const dt = performance.now() - t0;
      if (dt > worst) worst = dt;
      w.events.length = 0;
      steps++;
      for (const u of w.units) if (![u.x, u.y, u.hp, u.maxHp, u.vx, u.vy].every(Number.isFinite)) { bad++; console.log(`match ${m} t=${w.time.toFixed(1)}: non-finite ${u.cardId}`, u.x, u.y, u.hp); break; }
      for (const p of w.projectiles) if (![p.x, p.y, p.tx, p.ty].every(Number.isFinite)) { bad++; console.log(`match ${m}: non-finite projectile`); break; }
      if (dt > 100) console.log(`match ${m} t=${w.time.toFixed(1)}: slow update ${dt.toFixed(0)}ms, units ${w.units.length}`);
    }
    if (w.phase !== 'ended') { bad++; console.log(`match ${m}: did not end`); }
  } catch (e) { bad++; console.log(`match ${m} t=${w.time.toFixed(1)}: EXCEPTION`, (e as Error).stack?.split('\n').slice(0, 4).join('\n')); }
}
console.log(`done ${N} matches, problems ${bad}, worst update ${worst.toFixed(1)}ms`);
