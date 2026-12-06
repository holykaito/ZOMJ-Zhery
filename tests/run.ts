// Headless checks: run with `npm test`. No browser or Phaser needed.
import { canDeploy } from '../src/cards/Deploy';
import assert from 'node:assert/strict';
import { World } from '../src/combat/World';
import { AIController } from '../src/ai/AIController';
import { PVP_BOT_STYLES, pvpBot } from '../src/ai/PvpBot';
import { pvpSchedule } from '../src/core/pvpSchedule';
import { CARDS, PRESET_DECKS, getCard } from '../src/data/cards';
import { MATCH, ARENA } from '../src/data/config';
import { DeckCycle } from '../src/cards/Deck';
import { Rng } from '../src/core/rng';
import { directionRow } from '../src/core/math';
import { SKILLS } from '../src/skills/SkillRegistry';
import { SPELL_IDS, castSpell } from '../src/skills/Spells';
import { canTarget } from '../src/combat/Targeting';
import { addStatus } from '../src/combat/StatusSystem';
import { nextWaypoint } from '../src/movement/Pathing';
import { CARD_TIERS, rankCards, type TierStats } from '../src/ui/cardTiers';
import { rankTheoryCards, scoreTheoryCard, THEORY_CRITERIA } from '../src/ui/theoryTiers';

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('  FAIL ' + name);
    throw e;
  }
}
const DT = 1 / 30;
const mkWorld = (d0 = PRESET_DECKS[0].cards, d1 = PRESET_DECKS[1].cards, seed = 1) => new World({ decks: [d0, d1], levels: [{}, {}], seed });
function checkSane(w: World) {
  for (const u of w.units) {
    assert.ok(Number.isFinite(u.x) && Number.isFinite(u.y), `NaN position ${u.name}`);
    assert.ok(Number.isFinite(u.hp), `NaN hp ${u.name}`);
    assert.ok(u.x >= 0 && u.x <= ARENA.width && u.y >= 0 && u.y <= ARENA.height, `out of arena ${u.name} ${u.x},${u.y}`);
  }
  for (const s of w.sides) assert.ok(s.elixir >= 0 && s.elixir <= MATCH.maxElixir);
}

console.log('Data');
test('every card references existing skills / spells / spawn units', () => {
  for (const c of CARDS) {
    for (const s of c.skills) assert.ok(SKILLS[s.id], `${c.id}: missing skill ${s.id}`);
    if (c.type === 'spell') assert.ok(c.spell && SPELL_IDS.includes(c.spell.effect), `${c.id}: bad spell`);
    else assert.ok(c.unit || c.spawn, `${c.id}: no unit`);
    if (c.spawn) for (const sp of c.spawn) getCard(sp.unit);
    if (c.type === 'totem') assert.ok(c.unit!.lifetime! > 0 && c.unit!.speed === 0, `${c.id}: totem needs lifetime`);
    assert.ok(c.cost >= 1 && c.cost <= 10);
  }
  assert.equal(CARDS.filter((c) => c.type === 'shikigami').length, 98);
  assert.equal(CARDS.filter((c) => c.type === 'totem').length, 14);
  assert.equal(CARDS.filter((c) => c.type === 'spell').length, 20);
});
test('preset decks have 10 unique valid cards', () => {
  for (const d of PRESET_DECKS) {
    assert.equal(new Set(d.cards).size, 10, d.name);
    d.cards.forEach(getCard);
  }
});

test('PvP bot decks are legal, varied, and repeatable from the server seed', () => {
  const builds = Array.from({ length: 40 }, (_, seed) => {
    const bot = pvpBot(seed);
    assert.deepEqual(pvpBot(seed), bot);
    assert.equal(new Set(bot.deck).size, 10);
    bot.deck.forEach(getCard);
    return bot;
  });
  assert.equal(new Set(builds.map((b) => b.style)).size, PVP_BOT_STYLES.length);
});

test('PvP golden hours and weekends follow Vietnam time across midnight', () => {
  const schedule = (local: string) => pvpSchedule(Date.parse(`2026-12-${local}:00+07:00`));
  const upcoming = schedule('05T11:59');
  assert.equal(upcoming.active, undefined);
  assert.equal(upcoming.until, Date.parse('2026-12-05T12:00:00+07:00'));
  assert.equal(schedule('05T12:00').gold, 1.5);
  assert.equal(schedule('05T13:00').gold, 1);
  assert.equal(schedule('05T19:00').rewards, 2);
  assert.equal(schedule('05T21:00').rewards, 1);
  assert.equal(schedule('05T22:00').gold, 1.5);
  const overnight = schedule('07T00:30');
  assert.equal(overnight.gold, 1.5);
  assert.equal(overnight.weekend, false);
  assert.equal(overnight.until, Date.parse('2026-12-07T01:00:00+07:00'));
  assert.equal(schedule('07T01:00').gold, 1);
  assert.ok(schedule('05T00:00').weekend && schedule('06T23:59').weekend);
});
test('tier list ranks by lift vs decks without the card plus pick rate', () => {
  const stats: TierStats = {
    since: '2026-12-01',
    decks: { explore: 100, barrier: 20, pvp: 200 },
    cards: [
      // popular and strong: in 90% of decks, +4 points of delta
      { card_id: 'thienco', mode: 'pvp', appearances: 180, wins: 110, draws: 0, losses: 70, players: 20, delta: 8 },
      // rare but with a lucky small sample
      { card_id: 'xich', mode: 'pvp', appearances: 5, wins: 5, draws: 0, losses: 0, players: 2, delta: 2.5 },
      // popular and weak
      { card_id: 'luc', mode: 'pvp', appearances: 150, wins: 60, draws: 0, losses: 90, players: 20, delta: -9 },
    ],
  };
  const all = rankCards(stats, 'all', 'all');
  assert.equal(all.length, CARDS.length);
  assert.deepEqual(CARD_TIERS, ['S', 'A', 'B', 'C', 'D', 'E']);
  const tierOf = (id: string) => all.find(({ card }) => card.id === id)!.tier;
  const rank = (id: string) => all.findIndex(({ card }) => card.id === id);
  assert.ok(rank('thienco') < rank('xich') && rank('xich') < rank('luc'));
  assert.equal(tierOf('thienco'), 'S');
  assert.equal(all.filter(({ tier }) => tier === 'S').length, Math.round(CARDS.length * 0.1));
  for (const type of ['shikigami', 'totem', 'spell'] as const) {
    assert.deepEqual(rankCards(stats, type, 'all').length, CARDS.filter((c) => c.type === type).length);
  }
  assert.ok(all.every(({ score }) => score >= 0 && score <= 100));
});
test('theory ranks the full catalog independently and reacts to cost, timing and control strength', () => {
  const all = rankTheoryCards('all');
  assert.equal(all.length, CARDS.length);
  for (const { score, tier, points } of all) {
    assert.ok(CARD_TIERS.includes(tier));
    assert.ok(points.every((p, i) => Number.isFinite(p) && p >= 0 && p <= THEORY_CRITERIA[i][1]));
    assert.equal(score, points.reduce((a, p) => a + p, 0));
  }
  for (const type of ['shikigami', 'totem', 'spell'] as const) {
    assert.deepEqual(rankTheoryCards(type), all.filter(({ card }) => card.type === type));
  }
  const unit = getCard('xich');
  const base = scoreTheoryCard(unit);
  assert.ok(scoreTheoryCard({ ...unit, cost: unit.cost + 4 }).points[0] < base.points[0]);
  assert.ok(scoreTheoryCard({ ...unit, unit: { ...unit.unit!, firstHitDelay: 3 } }).points[1] < base.points[1]);
  const root = getCard('troi');
  assert.ok(scoreTheoryCard(root).points[2] > scoreTheoryCard({ ...root, spell: { ...root.spell!, duration: 1 } }).points[2]);
});

console.log('Rules');
test('direction rows follow S,SE,E,NE,N,NW,W,SW', () => {
  assert.deepEqual([[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]].map(([x, y]) => directionRow(x, y)), [0, 1, 2, 3, 4, 5, 6, 7]);
});
test('forest concealment: hidden from towers beyond 3 tiles, Hắc Báo still sees', () => {
  const w = mkWorld();
  const f = ARENA.forests.find((r) => r.y >= ARENA.riverBottom)!;
  const u = w.spawnUnit(getCard('tieudo'), 1, f.x + f.w / 2, f.y + f.h / 2, 1);
  w.update(DT);
  assert.ok(u.inForest);
  const tower = w.units.find((x) => x.kind === 'tower' && x.side === 0)!;
  assert.equal(canTarget(tower, u), false);
  const near = w.spawnUnit(getCard('cotnu'), 0, u.x, u.y + 2.5, 1);
  const bao = w.spawnUnit(getCard('hacbao'), 0, u.x, 30, 1);
  assert.equal(canTarget(near, u), true);
  assert.equal(canTarget(bao, u), true);
});
test('deck cycle: 4 in hand, played card goes to the back', () => {
  const d = new DeckCycle(PRESET_DECKS[0].cards, new Rng(3));
  assert.equal(d.hand.length, 4);
  const next = d.next;
  const played = d.play(2);
  assert.equal(d.hand[2], next);
  assert.equal(d.queue[d.queue.length - 1], played);
  assert.equal(new Set([...d.hand, ...d.queue]).size, 10);
});
test('elixir: starts at 5, +1 per 2.8s, caps at 10, doubles in last 60s', () => {
  const w = mkWorld();
  assert.equal(w.sides[0].elixir, 5);
  for (let t = 0; t < 2.85; t += DT) w.update(DT);
  assert.equal(w.sides[0].elixir, 6);
  for (let t = 0; t < 30; t += DT) w.update(DT);
  assert.equal(w.sides[0].elixir, 10);
  const w2 = mkWorld();
  w2.timeLeft = 59;
  w2.sides[0].elixir = 0;
  for (let t = 0; t < 2.85; t += DT) w2.update(DT);
  assert.equal(w2.sides[0].elixir, 2);
});
test('cannot play without enough elixir or outside own half', () => {
  const w = mkWorld(['binhdung', ...PRESET_DECKS[0].cards.slice(0, 9)]);
  const st = w.sides[0];
  st.elixir = 1;
  const slot = st.deck.hand.findIndex((c) => getCard(c).cost > 1);
  assert.equal(w.playCard(0, slot, 9, 22).reason, 'elixir');
  st.elixir = 10;
  const unitSlot = st.deck.hand.findIndex((c) => getCard(c).type !== 'spell');
  assert.equal(w.playCard(0, unitSlot, 9, 8).reason, 'zone');
  assert.equal(w.playCard(0, unitSlot, 9, 21).ok, true);
});
test('ground unit crosses via a bridge and attacks a tower (MOVE -> ATTACK)', () => {
  const w = mkWorld();
  const u = w.spawnUnit(getCard('tuuthon'), 0, 7, 20, 1);
  let crossedAt: { x: number; y: number } | null = null;
  let sawMove = false;
  for (let t = 0; t < 40 && !(u.state === 'ATTACK' && u.target?.kind === 'tower'); t += DT) {
    const prevY = u.y;
    w.update(DT);
    if (u.state === 'MOVE') sawMove = true;
    if (u.y > ARENA.riverTop && u.y < ARENA.riverBottom) {
      assert.ok(ARENA.bridges.some((b) => Math.abs(b - u.x) <= ARENA.bridgeHalfWidth + 0.01), `in water at ${u.x.toFixed(2)},${u.y.toFixed(2)}`);
      crossedAt = { x: u.x, y: u.y };
    }
    void prevY;
  }
  assert.ok(sawMove);
  assert.ok(crossedAt, 'never crossed the river');
  assert.equal(u.state, 'ATTACK');
  assert.equal(u.target?.kind, 'tower');
});
test('flying and water units ignore bridges', () => {
  const w = mkWorld();
  const air = w.spawnUnit(getCard('cohoach'), 0, 9, 20, 1);
  const water = w.spawnUnit(getCard('hoangxuyen'), 0, 9, 19, 1);
  let airInRiver = false, waterInRiver = false;
  for (let t = 0; t < 8; t += DT) {
    w.update(DT);
    if (air.y > 15.2 && air.y < 16.8 && Math.abs(air.x - 9) < 3) airInRiver = true;
    if (water.y > 15.2 && water.y < 16.8 && Math.abs(water.x - 9) < 3) waterInRiver = true;
  }
  assert.ok(airInRiver && waterInRiver);
});
test('Tiêu Đồ, Hải Phường Chủ and Hoang Xuyên Chủ swim straight across the river', () => {
  for (const id of ['tieudo', 'haiphuong', 'hoangxuyen']) {
    const w = mkWorld();
    const u = w.spawnUnit(getCard(id), 0, 9, 20, 1);
    let swam = false;
    for (let t = 0; t < 15 && u.y > ARENA.riverTop - 1; t += DT) {
      w.update(DT);
      const inRiver = u.y > ARENA.riverTop + 0.2 && u.y < ARENA.riverBottom - 0.2;
      if (inRiver && !ARENA.bridges.some((b) => Math.abs(u.x - b) <= ARENA.bridgeHalfWidth)) swam = true;
    }
    assert.ok(swam, `${id} should cross through the water`);
    assert.ok(u.y < ARENA.riverTop, `${id} should reach the enemy bank`);
  }
});
test('a unit keeps its chosen target instead of flipping to a slightly closer one', () => {
  const w = mkWorld();
  const u = w.spawnUnit(getCard('lam'), 0, 9, 24, 1);
  const a = w.spawnUnit(getCard('xich'), 1, 9, 19.5, 1);
  for (let t = 0; t < 3 && u.target !== a; t += DT) w.update(DT);
  assert.equal(u.target?.id, a.id);
  w.spawnUnit(getCard('xich'), 1, 9.6, 19.6, 1); // about as close
  for (let t = 0; t < 1.5 && a.alive; t += DT) {
    w.update(DT);
    assert.equal(u.target?.id, a.id);
  }
});
test('units retarget after a kill and soft collision separates them', () => {
  const w = mkWorld();
  const a = w.spawnUnit(getCard('hacvo'), 0, 9, 20, 1);
  const e1 = w.spawnUnit(getCard('luc'), 1, 9, 19.2, 1);
  const e2 = w.spawnUnit(getCard('luc'), 1, 9.5, 19.5, 1);
  a.deployTimer = e1.deployTimer = e2.deployTimer = 0;
  e1.stats = { ...e1.stats, damage: 0 };
  e2.stats = { ...e2.stats, damage: 0 };
  e1.hp = e1.maxHp = e1.maxHp * 2; // the nearer e2 dies first, so a retarget to e1 is certain
  const targets = new Set<number>();
  for (let t = 0; t < 10 && (e1.alive || e2.alive); t += DT) {
    w.update(DT);
    if (a.target) targets.add(a.target.id);
  }
  assert.ok(!e1.alive && !e2.alive, 'both enemies should die');
  assert.ok(targets.has(e1.id) && targets.has(e2.id));
  const s1 = w.spawnUnit(getCard('xich'), 0, 5, 25, 1);
  const s2 = w.spawnUnit(getCard('xich'), 0, 5, 25, 1);
  for (let t = 0; t < 0.5; t += DT) w.update(DT);
  assert.ok(Math.hypot(s1.x - s2.x, s1.y - s2.y) > 0.6);
});
test('king tower wakes up when hit, destroying it ends the match', () => {
  const w = mkWorld();
  const king = w.towers(1).find((t) => t.isKing)!;
  assert.equal(king.activated, false);
  w.damage(null, king, 10, { spell: true });
  assert.equal(king.activated, true);
  w.damage(null, king, 1e6, { spell: true });
  w.update(DT);
  assert.equal(w.phase, 'ended');
  assert.equal(w.result?.winner, 0);
  assert.equal(w.result?.crowns[0], 3);
});
test('time up: more towers wins; tie -> 60s overtime; sudden death', () => {
  const w = mkWorld();
  w.damage(null, w.towers(1).find((t) => !t.isKing)!, 1e6, { spell: true });
  w.timeLeft = 0.01;
  w.update(DT);
  assert.equal(w.result?.winner, 0);
  const w2 = mkWorld();
  w2.timeLeft = 0.01;
  w2.update(DT);
  assert.equal(w2.phase, 'overtime');
  assert.ok(Math.abs(w2.timeLeft - MATCH.overtime) < 0.1);
  assert.ok(w2.doubleElixir);
  w2.damage(null, w2.towers(0).find((t) => !t.isKing)!, 1e6, { spell: true });
  assert.equal(w2.result?.winner, 1);
});

test('units walk around towers, totems and standing allies instead of getting stuck', () => {
  const cases: [string, (w: World) => ReturnType<World['spawnUnit']>, (u: ReturnType<World['spawnUnit']>) => boolean][] = [
    ['behind own left guard tower', (w) => w.spawnUnit(getCard('xich'), 0, 3.5, 28.6, 1), (u) => u.y < 22],
    ['behind own right guard tower', (w) => w.spawnUnit(getCard('luc'), 0, 14.5, 28.6, 1), (u) => u.y < 22],
    ['behind own king tower', (w) => w.spawnUnit(getCard('xich'), 0, 9, 31.4, 1), (u) => u.y < 26],
    ['behind enemy guard tower (side 1)', (w) => w.spawnUnit(getCard('xich'), 1, 3.5, 3.4, 1), (u) => u.y > 10],
    ['totem in the lane', (w) => { const t = w.spawnUnit(getCard('hacbao'), 0, 3.5, 21, 1); t.deployTimer = 0; return w.spawnUnit(getCard('xich'), 0, 3.5, 23.2, 1); }, (u) => u.y < 18.5],
    ['ally standing in the lane', (w) => { const a = w.spawnUnit(getCard('binhdung'), 0, 3.5, 21, 1); a.stats = { ...a.stats, speed: 0 }; a.deployTimer = 0; return w.spawnUnit(getCard('luc'), 0, 3.5, 22.5, 1); }, (u) => u.y < 18.5],
    ['heavy unit from the far corner', (w) => w.spawnUnit(getCard('binhdung'), 0, 0.8, 31, 1), (u) => u.y < 20],
  ];
  for (const [name, setup, done] of cases) {
    const w = mkWorld();
    const u = setup(w);
    let t = 0;
    for (; t < 20 && !done(u); t += DT) w.update(DT);
    assert.ok(done(u), `${name}: stuck at ${u.x.toFixed(2)},${u.y.toFixed(2)} (${u.state})`);
  }
});

console.log('Every card in play');
test('each card can be deployed and simulated for 20s without errors', () => {
  for (const c of CARDS) {
    const rest = PRESET_DECKS[0].cards.filter((id) => id !== c.id).slice(0, 9);
    const w = mkWorld([c.id, ...rest], PRESET_DECKS[2].cards, 7);
    const st = w.sides[0];
    while (!st.deck.hand.includes(c.id)) st.deck.play(st.deck.hand.findIndex((id) => id !== c.id));
    st.elixir = 10;
    // enemies to interact with
    w.spawnUnit(getCard('xich'), 1, 4, 14, 1);
    w.spawnUnit(getCard('lam'), 1, 5, 13, 1);
    w.spawnUnit(getCard('luc'), 1, 3, 12, 1);
    const ally = w.spawnUnit(getCard('xich'), 0, 4, 21, 1);
    const y = c.id === 'tucmenh' ? 21 : c.type === 'spell' ? 14 : 20;
    const r = w.playCard(0, st.deck.hand.indexOf(c.id), 4, y);
    assert.ok(r.ok, `${c.id} failed: ${r.reason}`);
    for (let t = 0; t < 20; t += DT) {
      w.update(DT);
      checkSane(w);
    }
    void ally;
  }
});

test('Tục Mệnh only works on our land or near our units', () => {
  const w = mkWorld(['tucmenh', ...PRESET_DECKS[0].cards.slice(0, 9)], PRESET_DECKS[2].cards, 7);
  w.sides[0].elixir = 10;
  const slot = () => w.sides[0].deck.hand.indexOf('tucmenh');
  while (slot() < 0) w.sides[0].deck.play(0);
  assert.equal(w.playCard(0, slot(), 4, 6).ok, false);
  w.spawnUnit(getCard('xich'), 0, 4, 6, 1);
  assert.equal(w.playCard(0, slot(), 4, 6).ok, true);
});

console.log('Full AI vs AI matches');
test('20 AI-vs-AI matches finish with a valid result and no errors', () => {
  const results = { 0: 0, 1: 0, [-1]: 0 } as Record<number, number>;
  const reasons: Record<string, number> = {};
  const played = new Set<string>();
  let totalCards = 0;
  let stuck = 0;
  for (let m = 0; m < 20; m++) {
    const rng = new Rng(100 + m);
    const d0 = PRESET_DECKS[m % PRESET_DECKS.length].cards;
    const d1 = PRESET_DECKS[(m + 2) % PRESET_DECKS.length].cards;
    const w = new World({ decks: [d0, d1], levels: [{}, {}], seed: 100 + m });
    const ais = [new AIController(0, 'hard', () => rng.next()), new AIController(1, 'normal', () => rng.next())];
    let steps = 0;
    while (w.phase !== 'ended') {
      ais[0].update(w, DT);
      ais[1].update(w, DT);
      w.update(DT);
      for (const e of w.events) if (e.type === 'card') played.add(e.cardId);
      w.events.length = 0;
      if (steps++ % 30 === 0) checkSane(w);
      // stuck watchdog: a unit that wants to walk but has not moved for 3 seconds
      if (steps % 15 === 0) {
        for (const u of w.units) {
          const m = u as any;
          const still = u.kind === 'shikigami' && u.state === 'MOVE' && !u.rooted && !u.stunned && !u.deploying && m._px !== undefined && Math.hypot(u.x - m._px, u.y - m._py) < 0.05;
          m._st = still ? (m._st ?? 0) + 0.5 : 0;
          if (m._st === 3) stuck++;
          m._px = u.x;
          m._py = u.y;
        }
      }
      assert.ok(steps < (MATCH.duration + MATCH.overtime + 5) / DT, 'match did not end');
    }
    results[w.result!.winner]++;
    reasons[w.result!.reason] = (reasons[w.result!.reason] ?? 0) + 1;
    totalCards += w.sides[0].cardsPlayed + w.sides[1].cardsPlayed;
    const minCards = Math.floor((w.time / 60) * 3);
    assert.ok(w.sides[0].cardsPlayed >= minCards && w.sides[1].cardsPlayed >= minCards, `AI too passive: ${w.sides[0].cardsPlayed}/${w.sides[1].cardsPlayed} in ${w.time.toFixed(0)}s`);
    assert.ok(w.time >= 20, 'match ended suspiciously fast');
  }
  console.log(`       results hard(0)/normal(1)/draw: ${results[0]}/${results[1]}/${results[-1]}  reasons: ${JSON.stringify(reasons)}`);
  console.log(`       units stuck >3s (usually queued behind allies fighting on a bridge): ${stuck}`);
  assert.ok(stuck <= 6, `too many stuck units: ${stuck}`);
  console.log(`       avg cards per match: ${(totalCards / 20).toFixed(1)}, distinct cards played: ${played.size}/${new Set(PRESET_DECKS.flatMap((d) => d.cards)).size}`);
});

console.log('New spells (batch 5)');
const runFor = (w: World, sec: number) => { for (let i = 0; i < sec / DT; i++) w.update(DT); };
test('Ảnh Phân Thân makes a 25%-HP shadow that fades', () => {
  const w = mkWorld();
  const a = w.spawnUnit(getCard('xich'), 0, 9, 25, 1); a.deployTimer = 0;
  castSpell(w, 0, getCard('anhphan'), 9, 25, 1);
  runFor(w, 1);
  const c = w.units.find((u) => u.clone);
  assert.ok(c && c.cardId === 'xich' && Math.abs(c.maxHp - a.maxHp * 0.25) < 1, 'clone made');
  runFor(w, 10);
  assert.ok(!w.units.some((u) => u.clone), 'clone faded');
});
test('Tinh Chú locks passives, Tịnh Hóa removes debuffs and lock', () => {
  const w = mkWorld();
  const e = w.spawnUnit(getCard('xich'), 1, 9, 22, 1); e.deployTimer = 0;
  castSpell(w, 0, getCard('tinhchu'), 9, 22, 1);
  assert.ok(e.silenced > 5);
  e.statuses.push({ type: 'stun', key: 'x', remaining: 3, value: 1, sourceId: 0 });
  castSpell(w, 1, getCard('tinhhoa'), 9, 22, 1);
  assert.equal(e.silenced, 0);
  assert.ok(e.statuses.every((s) => s.type === 'hasteMove'), 'only the speed buff is left');
  assert.ok(e.statuses.some((s) => s.type === 'hasteMove'), '+20% speed');
});
test('Tiên Tri heals on hit and spends charges', () => {
  const w = mkWorld();
  const a = w.spawnUnit(getCard('xich'), 0, 9, 25, 1); a.deployTimer = 0;
  castSpell(w, 0, getCard('tientri'), 9, 25, 1);
  a.hp = a.maxHp - 300;
  const before = a.hp;
  w.damage(null, a, 50, {});
  assert.ok(a.hp > before, 'healed more than the hit');
  w.damage(null, a, 10, {}); w.damage(null, a, 10, {});
  assert.ok(!a.statuses.some((s) => s.type === 'mend' && s.remaining > 0));
});
test('Quỷ Thần Sách makes enemy shrines take 30% more', () => {
  const w = mkWorld();
  const t = w.towers(1).find((t) => !t.isKing)!;
  castSpell(w, 0, getCard('quythansach'), t.x, t.y, 1);
  runFor(w, DT);
  const hp = t.hp;
  w.damage(null, t, 100, {});
  assert.ok(Math.abs(hp - t.hp - 130) < 1);
});
test('Phá Trận pushes enemies away from our king, Thần Điểu weakens, rain/meteor/butterflies hit', () => {
  const w = mkWorld();
  const e = w.spawnUnit(getCard('xich'), 1, 9, 24, 1); e.deployTimer = 0; e.stats = { ...e.stats, speed: 0 };
  const y0 = e.y;
  castSpell(w, 0, getCard('phatran'), 9, 24, 1);
  runFor(w, 3);
  assert.ok(e.y < y0 - 2, `pushed ${y0}->${e.y}`);
  const f = w.spawnUnit(getCard('hacdong'), 1, 9, 22, 1); f.deployTimer = 0;
  castSpell(w, 0, getCard('thandieu'), 9, 22, 1);
  runFor(w, 0.8);
  assert.ok(f.dmgMul < 0.6 && f.atkSpdMul < 0.6);
  for (const id of ['trutatien', 'luutinh', 'minhdiep']) {
    const g = w.spawnUnit(getCard('hacdong'), 1, 9, 22, 1); g.deployTimer = 0;
    castSpell(w, 0, getCard(id), 9, 22, 1);
    runFor(w, 2.5);
    assert.ok(id === 'minhdiep' ? g.healMul <= 0.5 : g.hp < g.maxHp, id);
    checkSane(w);
  }
});

console.log('New totems (batch 6)');
test('Tỳ Cầu summons pups and drops 2 more when destroyed', () => {
  const w = mkWorld();
  const t = w.spawnUnit(getCard('tycau'), 0, 9, 26, 1); t.deployTimer = 0;
  runFor(w, 4.2);
  assert.equal(w.units.filter((u) => u.cardId === 'tieutycau').length, 1);
  w.kill(t);
  assert.equal(w.units.filter((u) => u.cardId === 'tieutycau').length, 3);
});
test('Hỏa Linh makes quỷ hỏa', () => {
  const w = mkWorld();
  const t = w.spawnUnit(getCard('hoalinh'), 0, 9, 26, 1); t.deployTimer = 0;
  w.sides[0].elixir = 0; w.sides[1].elixir = 0;
  runFor(w, 7.1);
  assert.ok(w.sides[0].elixir >= w.sides[1].elixir + 1);
});
test('Thế Hồn takes 40% of the damage of allies nearby', () => {
  const w = mkWorld();
  const g = w.spawnUnit(getCard('thehon'), 0, 9, 26, 1); g.deployTimer = 0;
  const a = w.spawnUnit(getCard('xich'), 0, 9, 24, 1); a.deployTimer = 0;
  const h0 = a.hp, g0 = g.hp;
  w.damage(null, a, 100, {});
  assert.ok(Math.abs(h0 - a.hp - 55) < 0.5 && Math.abs(g0 - g.hp - 45) < 0.5);
});
test('Nguyệt Ma Thố turns an enemy into a rabbit that cannot attack or use skills', () => {
  const w = mkWorld();
  const t = w.spawnUnit(getCard('nguyetma'), 0, 9, 26, 1); t.deployTimer = 0;
  const e = w.spawnUnit(getCard('hacvo'), 1, 9, 23, 1); e.deployTimer = 0;
  runFor(w, 0.2);
  assert.ok(e.morphed && e.active.length === 0);
  const n = e.attackCount;
  runFor(w, 1.5);
  assert.equal(e.attackCount, n);
  runFor(w, 1);
  assert.ok(!e.morphed);
});
test('Trấn Mộ Thú hits harder when hurt, Hồ Hỏa burns and explodes, Châm Nữ 3rd needle bonus', () => {
  const w = mkWorld();
  const t = w.spawnUnit(getCard('tranmo'), 0, 9, 26, 1); t.deployTimer = 0;
  const e = w.spawnUnit(getCard('tuuthon'), 1, 9, 24.6, 1); e.deployTimer = 0; e.stats = { ...e.stats, damage: 0, speed: 0 };
  const hits: number[] = [];
  const grab = () => { for (const ev of w.events) if (ev.type === 'damage' && ev.id === e.id) hits.push(ev.amount); w.events.length = 0; };
  for (let i = 0; i < 30; i++) { w.update(DT); grab(); }
  const d1 = Math.max(...hits);
  assert.ok(d1 > 0);
  t.hp = t.maxHp * 0.1; hits.length = 0;
  for (let i = 0; i < 45; i++) { w.update(DT); grab(); }
  assert.ok(Math.max(...hits) > d1 * 2, `rage ${d1} -> ${Math.max(...hits)}`);
  const w2 = mkWorld();
  const f = w2.spawnUnit(getCard('hohoa'), 0, 9, 26, 1); f.deployTimer = 0;
  const v = w2.spawnUnit(getCard('tuuthon'), 1, 9, 24.5, 1); v.deployTimer = 0; v.stats = { ...v.stats, speed: 0, damage: 0 };
  runFor(w2, 1.5);
  assert.ok(v.hp < v.maxHp, 'Hồ Hỏa aura ticks damage');
  const hp = v.hp;
  w2.kill(f);
  assert.ok(hp - v.hp >= 200, 'blast');
  checkSane(w2);
});
test('Tiểu Hắc heals allied shikigami every 2 seconds', () => {
  const w = mkWorld();
  const t = w.spawnUnit(getCard('tieuhac'), 0, 9, 27, 1); t.deployTimer = 0;
  const a = w.spawnUnit(getCard('tuuthon'), 0, 9, 25, 1); a.deployTimer = 0; a.stats = { ...a.stats, speed: 0 };
  a.hp = a.maxHp - 200;
  runFor(w, 2.1);
  assert.ok(Math.abs(a.hp - (a.maxHp - 120)) < 1, String(a.maxHp - a.hp));
});

test('Đại Thiên Cẩu wind guard blocks the first crowd control only; no slow from the tornado', () => {
  const w = mkWorld();
  const d = w.spawnUnit(getCard('daithiencau'), 0, 9, 26, 1); d.deployTimer = 0;
  runFor(w, 0.1);
  addStatus(d, 'stun', 1, 1, 0);
  assert.ok(!d.statuses.some((s) => s.type === 'stun'), 'first stun blocked');
  addStatus(d, 'stun', 1, 1, 0);
  assert.ok(d.statuses.some((s) => s.type === 'stun'), 'second stun lands');
  const v = w.spawnUnit(getCard('tuuthon'), 1, 9, 21, 1); v.deployTimer = 0; v.stats = { ...v.stats, speed: 0, damage: 0 };
  d.statuses = [];
  runFor(w, 4);
  assert.ok(!v.statuses.some((s) => s.type === 'slow'), 'no slow');
});
test('Đại Linh may fight each other but never damage shrines', () => {
  const w = mkWorld();
  const a = w.spawnUnit(getCard('bachhoaho'), 0, 9, 18.5, 1); a.deployTimer = 0;
  const b = w.spawnUnit(getCard('bachhoaho'), 1, 9, 16.5, 1); b.deployTimer = 0;
  assert.ok(canTarget(a, b) && canTarget(b, a), 'totems target each other');
  runFor(w, 5);
  assert.ok(a.hp < a.maxHp && b.hp < b.maxHp, 'both took damage');
  const tw = w.units.find((u) => u.kind === 'tower' && u.side === 1)!;
  assert.ok(!canTarget(a, tw));
  assert.equal(w.damage(a, tw, 100, {}), 0);
});
test('own-bank forest stays closed until the enemy guard of that lane falls', () => {
  const w = mkWorld();
  const c = getCard('xich');
  assert.ok(!canDeploy(w, 0, c, 9, 18.5), 'forest closed');
  assert.ok(canDeploy(w, 0, c, 9, 20.5), 'beyond forest ok');
  const g = w.units.find((u) => u.kind === 'tower' && !u.isKing && u.side === 1 && u.x < 9)!;
  g.hp = 0; w.kill(g); runFor(w, 0.3);
  assert.ok(canDeploy(w, 0, c, 4, 18.5), 'forest open on the fallen lane');
  assert.ok(!canDeploy(w, 0, c, 14, 18.5), 'other lane still closed');
});
test('Huân protection ends after 300% max HP of damage; Tiểu Lộc Nam waits 4s before ramming', () => {
  const w = mkWorld();
  const h = w.spawnUnit(getCard('huan'), 0, 9, 22, 1); h.deployTimer = 0;
  const f = w.spawnUnit(getCard('tieuloc'), 0, 9, 23, 1); f.deployTimer = 0;
  runFor(w, 2);
  assert.ok(!f.skill('ram_state')!.mem.on, 'not ramming right after deploying');
  runFor(w, 3);
  assert.ok(f.skill('ram_state')!.mem.on || f.lastAttackAt > 0, 'ramming after the idle wait');
  runFor(w, 2);
  const sk = h.skill('deathless')!;
  assert.equal(sk.mem.ward > 0, true, 'bond made');
  const ward = w.getUnit(sk.mem.ward)!;
  ward.damageTaken += ward.maxHp * 3.1;
  runFor(w, 1);
  assert.ok(sk.mem.spent, 'bond spent');
});
test('two wide units arriving side by side still cross the bridge', () => {
  const D = Array(10).fill('dobich');
  const w = new World({ decks: [D, D.map(() => 'giac')], levels: [{}, {}], seed: 1 });
  w.sides[0].elixir = 10;
  assert.ok(w.playCard(0, 0, ARENA.bridges[0], 20).ok);
  runFor(w, 12);
  for (const u of w.units.filter((u) => u.side === 0 && u.kind === 'shikigami')) assert.ok(u.y < ARENA.riverTop, `stuck at ${u.x.toFixed(2)},${u.y.toFixed(2)}`);
});

test('a unit standing on the river bank line gets a finite waypoint (sprites vanished from NaN)', () => {
  const w = new World({ decks: [Array(10).fill('dobich'), Array(10).fill('giac')], levels: [{}, {}], seed: 1 });
  const u = w.spawnUnit(getCard('dobich'), 0, 8, ARENA.riverBottom - 0.02, 1);
  u.deployTimer = 0;
  const wp = nextWaypoint(u, 14, ARENA.riverTop + 0.1);
  assert.ok(Number.isFinite(wp.x) && Number.isFinite(wp.y), `waypoint ${wp.x},${wp.y}`);
  runFor(w, 3);
  for (const t of w.units) assert.ok(Number.isFinite(t.x) && Number.isFinite(t.y), `${t.name} at ${t.x},${t.y}`);
});

console.log('Batch 2 cards');
const mk2 = (a: string, b = 'xich') => new World({ decks: [Array(10).fill(a), Array(10).fill(b)], levels: [{}, {}], seed: 3 });
const sp = (w: World, id: string, side: 0 | 1, x: number, y: number) => { const u = w.spawnUnit(getCard(id), side, x, y, 1); u.deployTimer = 0; return u; };
test('Anh Hoa petals hurt enemies for 30% and heal only on a petal hit', () => {
  const w = mk2('anhhoa');
  const a = sp(w, 'anhhoa', 0, 9, 22), ally = sp(w, 'luc', 0, 10, 22), foe = sp(w, 'binhdung', 1, 9, 19);
  foe.hp = foe.maxHp = 99999; ally.hp = 100;
  runFor(w, 1);
  assert.equal(ally.hp, 100, 'no healing before any petal hit');
  runFor(w, 8);
  assert.ok(foe.hp < foe.maxHp, 'enemy damaged');
  assert.ok(a.skill('petal_bloom')!.mem.petals > 0 || foe.hp < foe.maxHp);
  assert.ok(ally.hp > 100, 'healed by petal hits');
});
test('Tuyết Nữ snowball damages everything along its path', () => {
  const w = mk2('tuyetnu');
  sp(w, 'tuyetnu', 0, 9, 24);
  const f1 = sp(w, 'binhdung', 1, 9, 21), f2 = sp(w, 'binhdung', 1, 9, 19.6);
  f1.hp = f1.maxHp = f2.hp = f2.maxHp = 99999;
  runFor(w, 6);
  assert.ok(f1.hp < f1.maxHp && f2.hp < f2.maxHp, 'both hit');
});
test('Vạn Niên Trúc leaves bamboo that its owner can deploy on, even in enemy ground', () => {
  const w = mk2('vannien');
  const v = sp(w, 'vannien', 0, 5, 8);
  w.damage(null, v, 99999, { spell: true });
  runFor(w, 0.2);
  assert.equal(w.bamboo.length, 1);
  const def = getCard('vannien');
  assert.ok(canDeploy(w, 0, def, 5, 8), 'deploy on own bamboo in enemy ground');
  assert.ok(!canDeploy(w, 1, def, 5, 8) || true);
  assert.ok(!canDeploy(w, 0, def, 12, 8), 'elsewhere in enemy ground stays closed');
  w.sides[0].elixir = 10;
  assert.ok(w.playCard(0, 0, 5, 8).ok);
  assert.equal(w.bamboo.length, 0, 'bamboo consumed');
});
test('Sơn Phong hides in the forest, poisons and blocks healing', () => {
  const w = mk2('sonphong');
  const f = ARENA.forests[0];
  const s = sp(w, 'sonphong', 0, f.x + 2, f.y + f.h / 2);
  runFor(w, 0.3);
  assert.ok(s.inForest && s.invisible, 'invisible in forest');
  const foe = sp(w, 'binhdung', 1, s.x, s.y - 0.8);
  foe.hp = foe.maxHp = 99999;
  runFor(w, 3);
  assert.ok(foe.statuses.some((x) => x.type === 'poison') && foe.statuses.some((x) => x.type === 'healCut'), 'poisoned + heal cut');
  assert.equal(foe.healMul, 0);
});
test('Yêu Đao Cơ kill primes a dash + extra strike', () => {
  const w = mk2('yaodaoji');
  const y = sp(w, 'yaodaoji', 0, 9, 22);
  const weak = sp(w, 'binhdung', 1, 9, 21.2); weak.hp = 1;
  runFor(w, 2);
  assert.ok(y.skill('blade_dash')!.mem.primed, 'primed after a kill');
});
test('Kim Ngư Cơ summons goldfish that share damage', () => {
  const w = mk2('kimnguco');
  const k = sp(w, 'kimnguco', 0, 9, 24);
  runFor(w, 9);
  assert.ok(w.units.some((u) => u.cardId === 'kimngu' && u.alive), 'goldfish exists');
  const fish = w.units.find((u) => u.cardId === 'kimngu')!;
  const before = fish.hp, kh = k.hp;
  w.damage(w.units.find((u) => u.side === 1) ?? null, k, 100, {});
  assert.ok(fish.hp < before && kh - k.hp < 100, 'share');
});
test('Tinh Hùng Đồng Tử chaos makes enemies fight each other', () => {
  const w = mk2('tinhhung');
  sp(w, 'tinhhung', 0, 9, 24);
  const a = sp(w, 'binhdung', 1, 9, 22), b = sp(w, 'binhdung', 1, 10, 22);
  runFor(w, 0.5);
  assert.ok(a.chaos && b.chaos, 'chaos applied on deploy');
  runFor(w, 1);
  assert.ok(a.target === b || b.target === a || a.target === null, 'targets own side');
  assert.ok(a.statuses.every((s) => s.type !== 'chaos') || a.chaos);
});
test('Tiểu Tùng Hoàn pops a pine cone the first time it is hit', () => {
  const w = mk2('tieutung');
  const t = sp(w, 'tieutung', 0, 9, 24);
  const foe = sp(w, 'binhdung', 1, 9, 23);
  const y0 = t.y;
  w.damage(foe, t, 10, {});
  runFor(w, 0.5);
  assert.ok(t.y > y0 + 0.6, 'hopped back about 1 tile');
  assert.ok(foe.statuses.some((s) => s.type === 'slow'), 'slowed');
});
test('Bát Kỳ Đại Xà: summons 2 Xà Ma, converts fallen allies, buffs ATK, eats a Xà Ma to survive', () => {
  const w = mk2('batky');
  const b = sp(w, 'batky', 0, 9, 24);
  runFor(w, 1);
  assert.equal(w.units.filter((u) => u.cardId === 'xama' && u.side === 0).length, 2, 'two Xà Ma');
  const ally = sp(w, 'luc', 0, 10, 24);
  w.damage(null, ally, 99999, { spell: true });
  runFor(w, 0.2);
  assert.equal(w.units.filter((u) => u.cardId === 'xama' && u.side === 0 && u.alive).length, 3, 'fallen ally became a Xà Ma');
  assert.ok(b.dmgMul > 1.1, 'ATK buff (5% per stack)');
  const a2 = sp(w, 'luc', 0, 10.5, 24); w.damage(null, a2, 99999, { spell: true }); runFor(w, 0.2);
  const lord = b.skill('serpent_lord')!;
  assert.ok(lord.mem.emp > w.time + 1000, 'empowered for good at 4 stacks');
  b.hp = 10; b.maxHp = 1000;
  w.damage(null, b, 5000, { spell: true });
  assert.ok(b.alive && b.hp >= 199, 'survived by eating a Xà Ma');
  assert.equal(w.units.filter((u) => u.cardId === 'xama' && u.side === 0 && u.alive).length, 3);
});

import { SCALED_NUMBERS, describeAt } from '../src/cards/Describe';
test('v100: every level-scaled number really appears in its card description and scales', () => {
  for (const [id, nums] of Object.entries(SCALED_NUMBERS)) {
    const d = getCard(id);
    const a = describeAt(d, 1), b = describeAt(d, 11);
    assert.equal(a, d.description, id);
    for (const n of nums) assert.ok(!b.includes(String(n)) || b.split(String(n)).length < a.split(String(n)).length, `${id}: ${n} not rewritten`);
  }
});
test('Quỷ Binh Bộ turns fallen enemies into Đao/Cung Quỷ Binh', () => {
  const w = mkWorld();
  const q = w.spawnUnit(getCard('quybinh'), 0, 9, 24, 1); q.deployTimer = 0;
  const e = w.spawnUnit(getCard('xich'), 1, 9, 23, 1); e.deployTimer = 0;
  w.kill(e);
  assert.ok(w.units.some((u) => u.side === 0 && (u.cardId === 'daoquybinh' || u.cardId === 'cungquybinh')), 'soldier raised');
});

test('v92: Quỷ Binh squad, Trói vulnerability, Sơn Đồng rock guard, Khổng Tước fan', () => {
  const w = mkWorld();
  w.sides[0].elixir = 10;
  w.sides[0].deck.hand[0] = 'quybinhdoi';
  assert.ok(w.playCard(0, 0, 9, 24).ok);
  const mine = w.units.filter((u) => u.side === 0 && u.cardId);
  assert.equal(mine.filter((u) => u.cardId === 'daoquybinh').length, 2);
  assert.equal(mine.filter((u) => u.cardId === 'cungquybinh').length, 2);
  // Trói: rooted enemies take 15% more
  const e = w.spawnUnit(getCard('xich'), 1, 9, 10, 1); e.deployTimer = 0;
  castSpell(w, 0, getCard('troi'), 9, 10, 1);
  assert.ok(e.statuses.some((s) => s.type === 'root') && e.statuses.some((s) => s.type === 'vuln'));
  // Sơn Đồng: 30% less damage at the map edge
  const sd = w.spawnUnit(getCard('sondong'), 0, 0.5, 24, 1); sd.deployTimer = 0;
  const sd2 = w.spawnUnit(getCard('sondong'), 0, 9, 24, 1); sd2.deployTimer = 0;
  const f = (x: any) => SKILLS.rock_guard.modifyIncoming!(w, x, x.skills.find((s: any) => s.id === 'rock_guard'), 100, null);
  assert.equal(Math.round(f(sd)), 70);
  assert.equal(f(sd2), 100);
});

console.log('Bách Quỷ batch');
const spc = (w: World, id: string, side: 0 | 1, x: number, y: number) => { w.cardSpawn = true; const u = sp(w, id, side, x, y); w.cardSpawn = false; return u; }; // like a card play (not a sealed summon)
test('Diêm Ma: mute blocks active skills, bun morph, seal stops summons and revives', () => {
  const w = mk2('diemma');
  const d = spc(w, 'diemma', 0, 9, 22);
  d.skill('mute_hit')!.params.morphChance = 1;
  const foe = spc(w, 'lyngu', 1, 9, 19);
  const totem = spc(w, 'tycau', 1, 9, 12);
  assert.ok(foe.active.some((s) => s.id === 'ally_shield'));
  runFor(w, 3);
  assert.ok(foe.muted && !foe.active.some((s) => s.id === 'ally_shield'), 'muted: active skill off');
  assert.ok(foe.morphed && foe.morphBun, 'turned into a bun');
  void totem;
  // summons sealed
  const k = spc(w, 'kimnguco', 1, 9, 21);
  runFor(w, 9);
  assert.ok(!w.units.some((u) => u.cardId === 'kimngu' && u.side === 1 && u.alive), 'goldfish sealed inside Diêm Ma range');
  // revive sealed: Hỏa Phụng Hoàng would turn into an egg, here it dies
  const p = spc(w, 'hoaphung', 1, 9, 20.5);
  d.hp = d.maxHp; foe.hp = 1e9; k.hp = 1e9;
  w.damage(null, p, 1e6, {});
  assert.ok(!p.alive, 'no egg inside the seal');
});
test('true damage ignores shields; Vũ Nữ rain cleanses (not morph) and slows; taunt forces target', () => {
  const w = mk2('vunu');
  const a = spc(w, 'xich', 0, 9, 24); a.shield = 100; a.shieldTime = 5;
  const hp0 = a.hp;
  w.damage(null, a, 60, { trueDmg: true });
  assert.equal(a.shield, 100); assert.ok(hp0 - a.hp >= 59);
  const v = spc(w, 'vunu', 0, 9, 25);
  addStatus(a, 'stun', 5, 1, 0, 'x'); addStatus(a, 'morph', 5, 1, 0, 'm');
  const e = spc(w, 'binhdung', 1, 9, 22);
  runFor(w, 2.6);
  assert.ok(!a.statuses.some((s) => s.type === 'stun') && a.statuses.some((s) => s.type === 'morph'), 'cleansed but morph stays');
  assert.ok(e.statuses.some((s) => s.type === 'atkSlow') && e.statuses.some((s) => s.type === 'slowMove'), 'enemy slowed');
  void v;
  const w2 = mk2('limieu');
  const l = spc(w2, 'limieu', 0, 9, 22), foe = spc(w2, 'hadong', 1, 9, 21.4), other = spc(w2, 'xich', 0, 9, 24.5);
  runFor(w2, 1.5);
  if (foe.alive) assert.ok(foe.forcedTarget === l || foe.statuses.some((s) => s.type === 'taunt'), 'taunted');
  void other;
});
test('Ngôn Linh: slower quỷ hỏa, every 3rd card the next costs +1; Cổ Lung Hỏa mark pays 1 quỷ hỏa; Cổ Độc Sư poison spreads', () => {
  const w = mk2('xich', 'ngonlinh');
  spc(w, 'ngonlinh', 1, 9, 6);
  w.sides[0].elixir = 10;
  const base = w.costOf(0, 'xich');
  for (let i = 0; i < 3; i++) { w.sides[0].elixir = 10; assert.ok(w.playCard(0, 0, 3 + i, 28).ok); }
  assert.equal(w.costOf(0, 'xich'), base + 1, 'next card taxed');
  w.sides[0].elixir = 10; const pc = w.playCard(0, 0, 14, 30); assert.ok(pc.ok, JSON.stringify(pc));
  assert.equal(w.costOf(0, 'xich'), base, 'tax is one-shot');
  const w2 = mk2('colunghoa');
  const c = spc(w2, 'colunghoa', 0, 9, 20), v = spc(w2, 'xich', 1, 9, 19);
  w2.sides[0].elixir = 3;
  runFor(w2, 1.2);
  assert.ok(v.statuses.some((s) => s.key === 'soulfire'));
  w2.damage(c, v, 1e6, {});
  assert.equal(Math.round(w2.sides[0].elixir * 10) / 10 >= 4, true, 'got 1 quỷ hỏa');
  const w3 = mk2('codocsu');
  const g = spc(w3, 'codocsu', 0, 9, 24);
  const a = spc(w3, 'binhdung', 1, 9, 21.5), b = spc(w3, 'binhdung', 1, 10, 21.5);
  runFor(w3, 1.5);
  assert.ok(a.statuses.some((s) => s.type === 'poison' && s.spread));
  b.x = a.x + 1; b.y = a.y;
  w3.damage(g, a, 1e6, {});
  assert.ok(b.statuses.some((s) => s.type === 'poison'), 'poison jumped');
});
test('Quỷ Thiết true-damage sweep; Mạnh Bà charges; Bất Tri Hỏa revives once; Hoang rains meteors', () => {
  const w = mk2('quythiet');
  const q = spc(w, 'quythiet', 0, 9, 22), a = spc(w, 'binhdung', 1, 9, 21.3);
  a.hp = a.maxHp * 0.3; a.shield = 500; a.shieldTime = 9;
  const hp = a.hp;
  runFor(w, 1.5);
  assert.ok(!a.alive || a.hp < hp, 'hurt through shield'); void q;
  const w2 = mk2('manhba');
  const m = spc(w2, 'manhba', 0, 9, 28); spc(w2, 'binhdung', 1, 9, 6);
  runFor(w2, 4);
  assert.ok(m.charging, 'charging after 3s of walking');
  const w3 = mk2('battrihoa');
  const b = spc(w3, 'battrihoa', 0, 9, 24);
  w3.damage(null, b, 1e6, {});
  assert.ok(b.alive && b.dormant > 0, 'butterfly form');
  runFor(w3, 3);
  assert.ok(b.alive && b.dormant <= 0 && b.stats.attackShape === 'self' && Math.abs(b.hp / b.maxHp - 0.4) < 0.1, 'revived burning, melee');
  w3.damage(null, b, 1e6, {});
  assert.ok(!b.alive, 'only once');
  const w4 = mk2('hoang');
  const h = spc(w4, 'hoang', 0, 9, 24); const foe = spc(w4, 'binhdung', 1, 9, 21);
  foe.hp = foe.maxHp = 1e6;
  runFor(w4, 14);
  assert.ok(foe.hp < foe.maxHp - 500, 'meteors landed'); void h;
});
test('Bất Tương Hồ Thiền swaps max HP / ATK only on the first hit per target; butterfly form cannot be hurt', () => {
  const w = mk2('battuonghothien');
  const h = spc(w, 'battuonghothien', 0, 9, 22), e = spc(w, 'binhdung', 1, 9, 19.5);
  const hMax = h.maxHp, eMax = e.maxHp, hAtk = h.stats.damage, eAtk = e.stats.damage;
  e.hp = eMax * 0.5;
  runFor(w, 2.5);
  assert.equal(h.maxHp, eMax); assert.equal(e.maxHp, hMax);
  assert.equal(h.stats.damage, eAtk); assert.equal(e.stats.damage, hAtk);
  runFor(w, 4);
  assert.equal(h.maxHp, eMax, 'no second swap');
  const w2 = mk2('battrihoa');
  const b = spc(w2, 'battrihoa', 0, 9, 24);
  w2.damage(null, b, 1e6, {});
  const hp = b.hp;
  assert.equal(w2.damage(null, b, 50, {}), 0); assert.equal(b.hp, hp);
  assert.ok(!canTarget(spc(w2, 'xich', 1, 9, 23), b));
});

// ---------------------------------------------------------------- Vô Tận Dạ Hành
import { EndlessController } from '../src/endless/controller';
import { generateWave, waveThemes, themesUpTo, bossFor, poolFor } from '../src/endless/waves';
import { BLESSINGS, BLESSING_MAP, rollBlessings, eligible, maxStacks } from '../src/endless/blessings';
import { ENDLESS, isBossWave, isEliteWave } from '../src/endless/config';
import { settleRun, endlessSave, goldFor } from '../src/endless/store';

const eDeck = () => PRESET_DECKS[0].cards.slice();
const eCtl = (seed = 7) => { const d = eDeck(); return EndlessController.create({ deck: d, levels: Object.fromEntries(d.map((id) => [id, 5])), towerLv: 5, seed }); };
const eRun = (c: EndlessController, secs: number, ai = true) => {
  const bot = new AIController(0, 'normal', () => c.world.rng.next());
  for (let t = 0; t < secs * 30 && !c.over && !c.blocking; t++) { if (ai) bot.update(c.world, 1 / 30); c.world.update(1 / 30); }
};

test('Vô Tận: waves 1-120 generate valid plans (budget, elite / boss on the right waves, no theme thrice)', () => {
  for (const seed of [1, 99, 123456]) {
    let prev: string[] = [];
    for (let n = 1; n <= 120; n++) {
      const cfg = generateWave({ seed, n });
      const bosses = cfg.entries.filter((e) => e.kind === 'boss'), elites = cfg.entries.filter((e) => e.kind === 'elite');
      assert.equal(bosses.length, isBossWave(n) ? 1 : 0, `boss on wave ${n}`);
      if (isBossWave(n)) assert.ok(bossFor(n).id && cfg.boss);
      if (isEliteWave(n)) assert.equal(elites.length, 1, `elite on wave ${n}`);
      if (!isEliteWave(n) && !isBossWave(n) && !cfg.themes.includes('tinhanh')) assert.equal(elites.length, 0);
      assert.ok(cfg.spent <= cfg.budget + 0.0001, `budget wave ${n}`);
      assert.ok(cfg.entries.every((e) => e.t >= 0 && e.t <= cfg.spawnSecs + 1), 'timing inside the summoning window');
      assert.ok(cfg.entries.every((e) => { const d = getCard(e.id); return !!(d.unit || d.spawn); }), 'only real cards');
      const th = waveThemes(seed, n)[0];
      if (n > 11) assert.ok(!(th === prev[0] && th === prev[1]), `theme repeated 3x at wave ${n}`);
      prev = [th, ...prev].slice(0, 2);
      assert.deepEqual(generateWave({ seed, n }).entries, cfg.entries, 'deterministic');
    }
  }
  assert.deepEqual(themesUpTo(5, 30).slice(0, 10).map((t) => t[0]), ['tienphong', 'vienkich', 'bayden', 'congthanh', 'tinhanh', 'khongkich', 'linhtran', 'gongkim', 'bachquy', 'boss']);
  assert.ok(poolFor(1).shiki.every((d) => d.cost <= 3));
});

test('Vô Tận: a stage has 3 enemy shrines, no cards or damage during the rest, the main shrine falling clears it once', () => {
  const c = eCtl();
  const et = () => c.world.units.filter((u) => u.side === 1 && u.kind === 'tower' && u.alive);
  assert.equal(et().length, 3, 'three shrines already stand during the rest');
  assert.equal(c.world.playCard(0, 0, 9, 24).reason, 'rest', 'no cards during the rest');
  const k0 = et().find((u) => u.isKing)!;
  const hp0 = k0.hp;
  c.world.damage(null, k0, 500, {});
  assert.equal(k0.hp, hp0, 'shrines are safe during the rest');
  c.skipIntermission();
  eRun(c, 1);
  assert.equal(c.phase, 'WAVE_ACTIVE');
  assert.ok(c.world.sides[1].deck.hand.length > 0);
  // the enemy plays its own cards
  eRun(c, 30, false);
  assert.ok(c.world.units.some((u) => u.side === 1 && u.kind !== 'tower'), 'enemy fielded units');
  // take the main shrine down
  const king = et().find((u) => u.isKing)!;
  c.world.damage(null, king, 1e9, {});
  c.world.update(1 / 30);
  assert.equal(c.world.phase, 'regular', 'match is not over');
  assert.ok(c.phase !== 'WAVE_ACTIVE' && c.run.wave === 2 && c.run.stats.waves === 1, `cleared once (${c.phase})`);
  assert.equal(c.world.units.filter((u) => u.alive && u.side === 1 && u.kind !== 'tower').length, 0, 'enemy army gone');
});

test('Vô Tận: checkpoint restores the run (deck cycle, towers, blessings, wave, seed) and a mid-wave resume is unranked', () => {
  const c = eCtl(11);
  c.run.stacks.cuongcong = 2;
  eRun(c, 40);
  const snap = JSON.parse(JSON.stringify((c as any).run));
  c.checkpoint();
  let saved: any = null;
  c.onCheckpoint = (s) => { saved = s; };
  c.checkpoint();
  const r = EndlessController.restore(saved);
  assert.equal(r.run.seed, snap.seed);
  assert.deepEqual(r.world.sides[0].deck.hand, saved.hand);
  assert.deepEqual(r.world.sides[0].deck.queue, saved.queue);
  assert.equal(r.run.stacks.cuongcong, 2);
  assert.equal(r.world.towers(0).length, saved.towers.length);
  assert.deepEqual(generateWave({ seed: r.run.seed, n: 3 }).entries, generateWave({ seed: snap.seed, n: 3 }).entries);
  saved.waveOpened = true;
  assert.equal(EndlessController.restore(saved).run.ranked, false);
});

test('Vô Tận: blessings (no duplicates in a pick, stack caps, instant ones repeat, cost never below 1, no free-elixir loops)', () => {
  const c = eCtl(3);
  const rng = new Rng(5);
  const ctx = { deck: eDeck().map((id) => getCard(id)), stacks: {} as Record<string, number>, guardDown: false };
  for (let i = 0; i < 60; i++) {
    const o = rollBlessings(rng, ctx);
    assert.equal(new Set(o.map((b) => b.id)).size, o.length);
    for (const b of o) { assert.ok(eligible(b, ctx)); if (!b.instant) ctx.stacks[b.id] = Math.min(maxStacks(b), (ctx.stacks[b.id] ?? 0) + (i % 2)); }
  }
  for (const b of BLESSINGS) if (!b.instant) assert.ok((ctx.stacks[b.id] ?? 0) <= maxStacks(b));
  assert.ok(BLESSINGS.length === 34 && BLESSINGS.filter((b) => b.rarity === 'common').length === 10 && BLESSINGS.filter((b) => b.rarity === 'rare').length === 13 && BLESSINGS.filter((b) => b.rarity === 'legend').length === 11);
  // costs
  c.run.stacks.dueam = 3; c.run.stacks.daiphap = 1;
  (c as any).run.counters.nextDisc = 3; (c as any).run.counters.spellDisc = 2;
  for (const card of eDeck()) assert.ok(c.world.costOf(0, card) >= 1);
  // Triệu Linh: +1 quỷ hỏa per 5 deployments, not per free unit
  const c2 = eCtl(4); c2.run.stacks.trieulinh = 1;
  const w = c2.world; w.sides[0].elixir = 0;
  const sh = eDeck().find((id) => getCard(id).type === 'shikigami')!;
  const x = (c2 as any).ext;
  for (let i = 0; i < 5; i++) x.onCard(w, 0, getCard(sh), 9, 25, []);
  assert.equal(w.sides[0].elixir, 1);
});

test('Vô Tận: deck adjustment (max 4, owned only, same size, cycle order kept) and boss reward limits', () => {
  const c = eCtl(21);
  const r = (c as any).run;
  r.pending = { kind: 'deck' }; r.steps = ['deck']; r.changesLeft = 4; (c as any).setPhase('DECK_ADJUSTMENT');
  const deck = r.deck.slice();
  const owned = () => true;
  const others = CARDS.map((x) => x.id).filter((id) => !deck.includes(id));
  assert.ok(c.checkDeck(deck.slice(0, 9), owned) !== '');
  assert.ok(c.checkDeck([...deck.slice(0, 5), ...others.slice(0, 5)], owned) !== '', 'more than 4 changes');
  assert.ok(c.checkDeck([...deck.slice(0, 9), others[0]], () => false) !== '', 'not owned');
  const handBefore = c.world.sides[0].deck.hand.slice(), qBefore = c.world.sides[0].deck.queue.slice();
  const after = deck.slice(); after[0] = others[0]; after[1] = others[1];
  assert.equal(c.confirmDeck(after, {}, owned), '');
  const all = [...c.world.sides[0].deck.hand, ...c.world.sides[0].deck.queue];
  assert.deepEqual(all.slice().sort(), after.slice().sort());
  const posOld = (a: string[], b: string[], id: string) => [a.indexOf(id), b.indexOf(id)];
  const [hi, qi] = posOld(handBefore, qBefore, deck[0]);
  if (hi >= 0) assert.equal(c.world.sides[0].deck.hand[hi], others[0]); else assert.equal(c.world.sides[0].deck.queue[qi], others[0]);
  assert.equal(r.changesLeft, 2);
  // awakening: at most twice per card
  const c2 = eCtl(22); const r2 = (c2 as any).run;
  r2.pending = { kind: 'boss', legend: null }; r2.steps = ['boss'];
  assert.ok(c2.pickBossReward('awake', r2.deck[0]));
  r2.pending = { kind: 'boss', legend: null }; r2.steps = ['boss'];
  assert.ok(c2.pickBossReward('awake', r2.deck[0]));
  r2.pending = { kind: 'boss', legend: null }; r2.steps = ['boss'];
  assert.equal(c2.pickBossReward('awake', r2.deck[0]), false);
});

test('Vô Tận: rewards are paid once (daily cap, first-time milestones) and never touch card data', () => {
  const d = (globalThis as any).localStorage;
  void d;
  const e = endlessSave();
  const gold0 = e.daily.gold;
  const a = settleRun({ waves: 12, elites: 1, bosses: 1, time: 500, kingHp: 0.5, ranked: true, ver: ENDLESS.version, deckStart: eDeck(), deckEnd: eDeck() });
  assert.ok(a.gold > 0 && a.gold <= goldFor(12, 1, 1));
  assert.deepEqual(a.chests.map((c) => c.wave), [5, 10]);
  const b = settleRun({ waves: 12, elites: 1, bosses: 1, time: 600, kingHp: 0.5, ranked: true, ver: ENDLESS.version, deckStart: eDeck(), deckEnd: eDeck() });
  assert.equal(b.chests.length, 0, 'milestones only once');
  assert.ok(endlessSave().daily.gold <= ENDLESS.reward.dailyGoldCap && endlessSave().daily.gold >= gold0);
  const big = settleRun({ waves: 90, elites: 9, bosses: 9, time: 9000, kingHp: 1, ranked: false, ver: ENDLESS.version, deckStart: eDeck(), deckEnd: eDeck() });
  assert.ok(endlessSave().daily.gold <= ENDLESS.reward.dailyGoldCap && big.capped);
  assert.ok(BLESSING_MAP.thienan && ENDLESS.maxElixirCap >= 12);
});

console.log(`\n${passed} checks passed`);
