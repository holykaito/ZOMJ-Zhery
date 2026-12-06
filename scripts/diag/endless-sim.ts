// Headless Vô Tận run: the normal AI plays the player's side. Usage: tsx scripts/diag/endless-sim.ts [seed] [level] [maxWave]
import { EndlessController } from '../../src/endless/controller';
import { AIController } from '../../src/ai/AIController';
import { STARTER } from '../../src/data/config';
import { PRESET_DECKS } from '../../src/data/cards';
import { ENDLESS } from '../../src/endless/config';
if (process.env.OVR) Object.assign(ENDLESS, JSON.parse(process.env.OVR));

const seed = Number(process.argv[2] ?? 1), lv = Number(process.argv[3] ?? 5), maxWave = Number(process.argv[4] ?? 30);
const deck = (PRESET_DECKS[seed % PRESET_DECKS.length]?.cards ?? STARTER.deck).slice();
const levels: Record<string, number> = Object.fromEntries(deck.map((id) => [id, lv]));
const c = EndlessController.create({ deck, levels, towerLv: lv, seed });
const ai = new AIController(0, 'normal', () => c.world.rng.next());
const STEP = 1 / 30;
let steps = 0, last = 0, maxUnits = 0;
const t0 = Date.now();
while (!c.over && c.run.stats.waves < maxWave && steps < 400000) {
  if (c.blocking) {
    const p = c.run.pending;
    if (p?.kind === 'blessing') c.pickBlessing(p.options[0] ?? '');
    else if (p?.kind === 'boss') c.pickBossReward(p.legend ? 'legend' : 'heal');
    else if (p?.kind === 'deck') c.skipDeck();
    if (!p) { console.log('stuck in', c.phase); break; }
    continue;
  }
  ai.update(c.world, STEP);
  c.world.update(STEP);
  steps++;
  maxUnits = Math.max(maxUnits, c.world.units.length);
  if (c.run.stats.waves !== last) { last = c.run.stats.waves; console.log(`wave ${last} cleared at battle ${c.run.battleTime.toFixed(0)}s, king ${(c.hpOfKing * 100).toFixed(0)}%, units ${c.world.units.length}`); }
}
const s = c.summary();
console.log(`seed ${seed} lv ${lv}: cleared ${s.waves}, died in wave ${s.failedWave}, ${s.totalTime}s battle, maxUnits ${maxUnits}, blessings ${JSON.stringify(s.blessings)}, kills ${s.stats.kills}, portals ${s.stats.portalsDown}, real ${(Date.now() - t0) / 1000}s`);
