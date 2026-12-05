// Thám hiểm smoke + balance check: AI plays the player's deck against each stage at the stage's own level.
// npx tsx scripts/diag/stages.ts [matches=6] [stageFilter e.g. 4-]
import { World } from '../../src/combat/World';
import { AIController } from '../../src/ai/AIController';
import { CARDS, PRESET_DECKS } from '../../src/data/cards';
import { ALL_STAGES, meetsRequirement } from '../../src/data/explore';
import { STARTER } from '../../src/data/config';
import { Rng } from '../../src/core/rng';
const N = +(process.argv[2] ?? 6), F = process.argv[3] ?? '';
const DT = 1 / 20;
void PRESET_DECKS;
const decks = [STARTER.deck, ALL_STAGES[10].aiDeck, ALL_STAGES[20].aiDeck, ALL_STAGES[31].aiDeck];
for (const st of ALL_STAGES) {
  if (F && !st.id.startsWith(F)) continue;
  let deck = decks[st.chapter].slice();
  if (!meetsRequirement(st.require, deck)) deck = CARDS.filter((c) => c.type !== 'shikigami' || c.cost <= 3).map((c) => c.id).slice(0, 10);
  const pl = Math.max(1, st.level - (st.chapter === 0 ? 0 : 1));
  const lv = Object.fromEntries(CARDS.map((c) => [c.id, pl]));
  const lvAi = Object.fromEntries(CARDS.map((c) => [c.id, st.level]));
  let wins = 0, t = 0, bossSeen = 0, err = 0;
  for (let m = 0; m < N; m++) {
    const rng = new Rng(77 + m * 13 + st.index);
    const w = new World({ decks: [deck, st.aiDeck], levels: [lv, lvAi], seed: 500 + m, rules: st.rules });
    const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, st.difficulty, () => rng.next())];
    let steps = 0;
    while (w.phase !== 'ended' && steps++ < 20 * 60 * 6) {
      ais[0].update(w, DT); ais[1].update(w, DT); w.update(DT);
      if (w.units.some((u) => u.boss)) bossSeen = 1;
      for (const u of w.units) if (!Number.isFinite(u.x + u.y + u.hp)) err++;
      w.events.length = 0;
    }
    if (w.result?.winner === 0) wins++;
    t += w.time;
  }
  console.log(`${st.id.padEnd(5)} L${String(st.level).padStart(2)} ${st.name.padEnd(26)} win ${wins}/${N}  avg ${Math.round(t / N)}s${st.boss ? `  boss=${bossSeen}` : ''}${err ? '  NaN!' + err : ''}`);
}
