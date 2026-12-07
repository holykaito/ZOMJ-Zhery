import type { World } from '../combat/World';
import type { Unit } from '../entities/Unit';
import type { CardDef } from '../data/types';
import { getCard } from '../data/cards';
import { ARENA, AI_DIFFICULTY, MATCH, type Difficulty } from '../data/config';
import { canDeploy } from '../cards/Deploy';
import { dist } from '../core/math';
import { Rng } from '../core/rng';
import type { PvpBotStyle } from './PvpBot';

interface Plan {
  slot: number;
  cardId: string;
  x: number;
  y: number;
  at: number;
  why: string;
}

/**
 * Opponent AI. It plays by the same rules as the player: it only sees its own hand,
 * pays quỷ hỏa, and goes through World.playCard. It thinks in "local" coordinates
 * where its own base is at the bottom (y = 32) so the logic works for either side.
 */
export class AIController {
  private thinkIn = 1.2;
  private lastPlayAt = -99;
  private plan: Plan | null = null;
  private followUp: { role: 'support'; lane: number; at: number } | null = null;
  private pushThreshold: number;
  private cfg: (typeof AI_DIFFICULTY)[Difficulty];
  private seedRand: () => number;
  lastReason = '';

  constructor(public side: 0 | 1, public difficulty: Difficulty = 'normal', seedRand?: () => number, private style?: PvpBotStyle, skill?: number) {
    this.cfg = AI_DIFFICULTY[difficulty];
    if (skill !== undefined) {
      const k = skill, m = (a: number, b: number) => a + (b - a) * k;
      this.cfg = { reactMin: m(1.3, 0.4), reactMax: m(2.2, 0.7), minGap: m(2.2, 0.85), smart: m(0.5, 1) };
    }
    const fallback = new Rng(1);
    this.seedRand = seedRand ?? (() => fallback.next());
    this.pushThreshold = 7.5 + this.seedRand() * 2;
  }

  // ---------------------------------------------------------------- coordinate helpers
  private ly(y: number) {
    return this.side === 0 ? y : ARENA.height - y;
  }
  private toWorld(x: number, localY: number) {
    return { x, y: this.side === 0 ? localY : ARENA.height - localY };
  }
  private laneOf(x: number) {
    return x < ARENA.width / 2 ? 0 : 1;
  }
  private laneX(lane: number) {
    return ARENA.bridges[lane];
  }

  update(w: World, dt: number) {
    if (w.phase === 'ended') return;
    // Execute a decided plan after the "reaction time".
    if (this.plan && w.time >= this.plan.at) {
      const p = this.plan;
      this.plan = null;
      const slot = w.sides[this.side].deck.hand.indexOf(p.cardId);
      if (slot >= 0 && w.sides[this.side].elixir >= w.costOf(this.side, p.cardId)) {
        const res = w.playCard(this.side, slot, p.x, p.y);
        if (res.ok) {
          this.lastPlayAt = w.time;
          this.lastReason = p.why;
        }
      }
      this.thinkIn = 0.3;
    }
    this.thinkIn -= dt;
    if (this.thinkIn > 0 || this.plan) return;
    this.thinkIn = 0.35;
    const rush = !!w.rules.mods?.aiRush && w.timeLeft <= w.rules.mods.aiRush;
    const gap = this.style === 'rush' || this.style === 'swarm' ? this.cfg.minGap * 0.7 : this.cfg.minGap;
    if (w.time - this.lastPlayAt < (rush ? 0.45 : gap)) return;
    const decision = this.decide(w);
    if (decision) {
      const react = (this.cfg.reactMin + this.seedRand() * (this.cfg.reactMax - this.cfg.reactMin)) * (rush ? 0.3 : 1);
      this.plan = { ...decision, at: w.time + react };
    }
  }

  private hand(w: World) {
    const st = w.sides[this.side];
    return st.deck.hand.map((id, slot) => ({ slot, def: getCard(id) }));
  }

  private affordable(w: World) {
    const el = w.sides[this.side].elixir;
    return this.hand(w).filter((c) => w.costOf(this.side, c.def.id) <= el);
  }

  private decide(w: World): Omit<Plan, 'at'> | null {
    const me = this.side;
    const el = w.sides[me].elixir;
    const enemies = w.units.filter((u) => u.side !== me && u.kind === 'shikigami' && u.alive && !u.deploying);
    const mine = w.units.filter((u) => u.side === me && u.kind === 'shikigami' && u.alive);
    // Visible threats approaching or inside our half.
    const threats = enemies.filter((u) => this.ly(u.y) >= ARENA.riverTop - 2 && !u.burrowed && (!u.invisible || this.seedRand() < 0.3));
    const burrowers = enemies.filter((u) => u.burrowed && this.ly(u.y) >= ARENA.riverTop);

    // 1) Shield a tower under heavy fire.
    const shieldCard = this.affordable(w).find((c) => c.def.spell?.effect === 'tower_shield');
    if (shieldCard) {
      for (const t of w.towers(me)) {
        const attackers = enemies.filter((e) => e.target === t && e.state === 'ATTACK');
        if (t.hp / t.maxHp < 0.6 && attackers.length >= 2 && t.shield <= 0) return { slot: shieldCard.slot, cardId: shieldCard.def.id, x: t.x, y: t.y, why: 'shield tower' };
      }
    }

    // 2) Defend.
    const threatValue = threats.reduce((s, u) => s + this.value(u), 0) + burrowers.length * 2;
    // Weaker difficulties sometimes react late or not at all.
    if (threatValue > 0 && this.seedRand() > (1 - this.cfg.smart) * 0.6) {
      const d = this.defend(w, threats.length ? threats : burrowers, el);
      if (d) return d;
    }

    // 3) Buff / control spells for a fight in progress.
    const spellPlay = this.supportSpells(w, mine, enemies);
    if (spellPlay) return spellPlay;

    // 4) Counter-attack: back up surviving defenders that are heading forward.
    const pushers = mine.filter((u) => this.ly(u.y) < 24 && u.state !== 'IDLE');
    const pushValue = pushers.reduce((s, u) => s + this.value(u), 0);
    if (!threatValue && pushers.length && pushValue >= 2 && el >= 4 && (this.style === 'counter' || this.seedRand() < this.cfg.smart)) {
      const lane = this.laneOf(this.avg(pushers).x);
      const card = this.pickAttacker(w, ['dps', 'ranged', 'siege', 'aoe', 'air']);
      if (card) {
        const gy = Math.max(ARENA.riverBottom + 0.6, Math.min(30, this.ly(this.avg(pushers).y) + 2.5));
        return this.place(w, card, this.laneX(lane), gy, 'counter-attack');
      }
    }

    // 4b) Utility totems (no attack): elixir pump when calm, Thế Hồn behind a fight, Tỳ Cầu / Hồ Hỏa in a lane.
    const util = this.utilityTotem(w, mine, threats, el, threatValue);
    if (util) return util;

    // 5) Follow-up support behind our tank.
    if (this.followUp && w.time >= this.followUp.at) {
      const lane = this.followUp.lane;
      this.followUp = null;
      const card = this.pickAttacker(w, ['dps', 'ranged', 'support', 'aoe']);
      if (card) return this.place(w, card, this.laneX(lane) + (lane ? -1 : 1), 21, 'support push');
    }

    // 6) Start a push when we have enough quỷ hỏa (or would waste it).
    if (!threatValue && this.style && el >= 4 && mine.length < 7) {
      const lane = this.weakerLane(w);
      if (this.style === 'rush' || this.style === 'swarm') {
        const card = this.affordable(w).filter(({ def }) => def.type === 'shikigami' && def.cost <= 4)
          .sort((a, b) => this.style === 'swarm'
            ? Number(b.def.role.includes('swarm') || !!b.def.spawn) - Number(a.def.role.includes('swarm') || !!a.def.spawn)
            : b.def.cost - a.def.cost)[0];
        if (card) return this.place(w, card, this.laneX(lane), 19.5, this.style);
      }
      if (this.style === 'control' && el >= 6 && !w.units.some((u) => u.side === me && u.kind === 'totem' && u.alive)) {
        const card = this.affordable(w).find(({ def }) => def.type === 'totem');
        if (card) return this.place(w, card, 6.5 + 5 * lane, 22.5, 'control lane');
      }
    }
    const threshold = this.style === 'reserve' || this.style === 'counter' ? 9.4
      : w.doubleElixir ? this.pushThreshold - 1.5 : this.pushThreshold;
    if (!threatValue && (el >= threshold || el >= MATCH.maxElixir - 0.2)) {
      const lane = this.weakerLane(w);
      const tank = this.style === 'reserve'
        ? this.affordable(w).filter(({ def }) => def.type === 'shikigami').sort((a, b) => b.def.cost - a.def.cost)[0]
        : this.pickAttacker(w, ['tank', 'siege']);
      if (tank && el >= tank.def.cost + (el >= 9.5 ? 0 : 2)) {
        this.followUp = { role: 'support', lane, at: w.time + 1.5 + this.seedRand() * 1.5 };
        this.pushThreshold = 7 + this.seedRand() * 2.5;
        // Heavy tanks start from the back to build a bigger push; light ones at the bridge.
        const backY = tank.def.cost >= 5 && w.timeLeft > 30 && !w.doubleElixir ? 28.5 : 19.5;
        return this.place(w, tank, this.laneX(lane), backY, 'push tank');
      }
      if (el >= MATCH.maxElixir - 0.2) {
        // Don't sit on full quỷ hỏa: play the cheapest useful unit.
        const cheap = this.affordable(w).filter((c) => c.def.type !== 'spell').sort((a, b) => a.def.cost - b.def.cost)[0];
        if (cheap) return this.place(w, cheap, this.laneX(lane), cheap.def.type === 'totem' ? 22 : 20, 'avoid overflow');
      }
    }
    return null;
  }

  private utilityTotem(w: World, mine: Unit[], threats: Unit[], el: number, threatValue: number): Omit<Plan, 'at'> | null {
    for (const c of this.affordable(w)) {
      const d = c.def;
      if (d.type !== 'totem' || d.unit!.attackShape !== 'none') continue;
      const sk = d.skills[0]?.id;
      if (sk === 'elixir_gen' && !threatValue && el >= d.cost + 1 && this.seedRand() < 0.5)
        return this.place(w, c, this.seedRand() < 0.5 ? 7 : 11, 28.5, 'elixir totem');
      if (sk === 'soul_share' || sk === 'heal_wave') {
        const fighting = mine.filter((u) => u.state === 'ATTACK' && this.ly(u.y) >= ARENA.riverBottom - 1);
        const best = this.bestCluster(fighting, 4);
        if (best.count >= 2 || (best.count >= 1 && best.value >= 5)) return this.place(w, c, best.x, Math.min(29, this.ly(best.y) + 2.5), 'soul share');
      }
      if ((sk === 'summon_pups' || sk === 'fire_aura') && threats.length) {
        const center = this.avg(threats);
        if (this.ly(center.y) >= ARENA.riverBottom - 1) return this.place(w, c, this.laneOf(center.x) === 0 ? 6.5 : 11.5, sk === 'fire_aura' ? Math.min(26, this.ly(center.y) + 3) : 23, 'utility defend');
      }
      if (sk === 'summon_pups' && !threatValue && el >= 8) return this.place(w, c, this.laneX(this.weakerLane(w)), 22, 'pup totem push');
    }
    return null;
  }

  /** Respond to enemies pushing into our half. */
  private defend(w: World, threats: Unit[], el: number): Omit<Plan, 'at'> | null {
    const cards = this.affordable(w);
    if (!cards.length) return null;
    const center = this.avg(threats);
    const lane = this.laneOf(center.x);
    const hasAir = threats.some((t) => t.flying);
    const onlyAir = threats.every((t) => t.flying);
    const swarm = threats.length >= 3;
    const tankThreat = threats.some((t) => t.maxHp >= 1500);
    const hasInvisible = threats.some((t) => t.invisible || t.burrowed);

    // Area spells on clustered enemies.
    for (const c of cards) {
      const eff = c.def.spell?.effect;
      if (!eff) continue;
      if (eff === 'purgatory' || eff === 'root' || eff === 'thunder' || eff === 'arrow_rain' || eff === 'butterfly' || eff === 'star_seal') {
        const best = this.bestCluster(threats, c.def.spell!.radius);
        if (best.count >= 3 || (best.count >= 2 && best.value >= 6)) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: `${eff} cluster` };
      }
      if (eff === 'meteor') {
        const best = this.bestCluster(threats, c.def.spell!.radius);
        if (best.count >= 3 || best.value >= 7) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: 'meteor cluster' };
      }
      if (eff === 'bird_rays') {
        const best = this.bestCluster(threats, c.def.spell!.radius);
        if (best.count >= 3 || best.value >= 7) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: 'bird rays' };
      }
      if (eff === 'war_song') {
        // push back attackers that reached our side
        const close = threats.filter((t) => this.ly(t.y) >= 23);
        const best = this.bestCluster(close, c.def.spell!.radius);
        if (best.count >= 2 || best.value >= 5) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: 'war song' };
      }
      if (eff === 'ofuda_shot') {
        const weak = threats.find((t) => t.hp <= (c.def.spell!.damage * 1.1) && t.maxHp >= 250);
        if (weak && this.seedRand() < this.cfg.smart) return { slot: c.slot, cardId: c.def.id, x: weak.x, y: weak.y, why: 'finish weak' };
      }
    }

    let best: { slot: number; def: CardDef; score: number } | null = null;
    for (const c of cards) {
      const d = c.def;
      if (d.type === 'spell') continue;
      const u = d.unit ?? (d.spawn ? getCard(d.spawn[0].unit).unit : undefined);
      if (!u) continue;
      if (!u.targets.includes('shikigami')) continue; // building-only units can't defend
      const hitsAir = d.spawn ? true : u.targetLayers.includes('air');
      if (onlyAir && !hitsAir) continue;
      let score = 1 + this.seedRand() * (0.8 + (1 - this.cfg.smart) * 4);
      if (hasAir && hitsAir) score += 1.5;
      if (swarm && (d.role.includes('aoe') || d.role.includes('swarm'))) score += 2;
      if (tankThreat && (d.role.includes('dps') || d.id === 'thuvo')) score += 2;
      if (d.type === 'totem') score += 1.2;
      if (hasInvisible && d.id === 'hacbao') score += 4;
      const threatCost = threats.reduce((s, t) => s + this.value(t), 0);
      if (d.cost > threatCost + 2) score -= 1.5;
      if (d.role.includes('tank') && !tankThreat) score -= 0.5;
      score -= d.cost * 0.15;
      if (!best || score > best.score) best = { slot: c.slot, def: d, score };
    }
    if (!best) return null;
    // Keep some reserve against small threats unless we are flush.
    const threatCost = threats.reduce((s, t) => s + this.value(t), 0);
    if (threatCost < 2 && el < 6 && this.ly(center.y) < 22) return null;

    const d = best.def;
    const cy = this.ly(center.y);
    if (d.type === 'totem') {
      // Totems go between the lane and the king tower so they pull attackers to the center.
      return this.place(w, best, lane === 0 ? 6.5 : 11.5, 22.5, 'defend totem');
    }
    const ranged = (d.unit?.range ?? 0) >= 3;
    const y = ranged ? Math.min(28, Math.max(cy + 4.5, 23)) : Math.min(27, Math.max(cy + 2, ARENA.riverBottom + 1.2));
    const x = Math.max(1, Math.min(17, center.x + (lane === 0 ? 1 : -1)));
    return this.place(w, best, x, y, 'defend');
  }

  private supportSpells(w: World, mine: Unit[], enemies: Unit[]): Omit<Plan, 'at'> | null {
    const cards = this.affordable(w).filter((c) => c.def.type === 'spell');
    for (const c of cards) {
      const sp = c.def.spell!;
      if (sp.effect === 'purify') {
        const bad = mine.filter((u) => u.silenced > 0 || u.statuses.some((st) => ['stun', 'sleep', 'root', 'slow', 'atkSlow', 'weaken'].includes(st.type)));
        const best = this.bestCluster(bad, sp.radius);
        if (best.count >= 2 || best.value >= 5) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: 'purify' };
      }
      if (sp.effect === 'doom_book') {
        const sieging = mine.filter((u) => u.target && u.target.kind !== 'shikigami' && u.state === 'ATTACK');
        if (sieging.length >= 2 || (sieging.length >= 1 && this.value(sieging[0]) >= 4)) {
          const t = sieging[0].target!;
          return { slot: c.slot, cardId: c.def.id, x: t.x, y: t.y, why: 'doom book' };
        }
      }
      if (['buff_atk', 'buff_def', 'gale', 'rebirth', 'shadow_clone', 'blessing'].includes(sp.effect)) {
        const fighting = mine.filter((u) => u.state === 'ATTACK' || (u.target && dist(u.x, u.y, u.target.x, u.target.y) < 4));
        const best = this.bestCluster(fighting, sp.radius);
        const nearEnemies = enemies.filter((e) => dist(e.x, e.y, best.x, best.y) < 5).length;
        const atTower = fighting.some((u) => u.target?.kind === 'tower');
        if (best.count >= 3 || (best.count >= 2 && (atTower || best.value >= 8))) {
          if ((sp.effect === 'buff_def' || sp.effect === 'blessing') && nearEnemies === 0 && !atTower) continue;
          if (sp.effect === 'rebirth' && nearEnemies < 2) continue;
          return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: `${sp.effect} fight` };
        }
      }
      if (sp.effect === 'hawkeye') {
        // extra range for ranged allies already in a fight, or to uncover hidden enemies
        const ranged = mine.filter((u) => u.stats.range >= 2 && (u.state === 'ATTACK' || u.target));
        const best = this.bestCluster(ranged, sp.radius);
        const hidden = enemies.filter((e) => (e.invisible || e.inForest) && dist(e.x, e.y, best.x, best.y) < sp.radius).length;
        if (best.count >= 3 || (best.count >= 2 && hidden >= 1)) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: 'hawkeye' };
      }
      if (sp.effect === 'purgatory' || sp.effect === 'root' || sp.effect === 'arrow_rain' || sp.effect === 'star_seal' || sp.effect === 'butterfly') {
        const best = this.bestCluster(enemies, sp.radius);
        if (best.count >= 4) return { slot: c.slot, cardId: c.def.id, x: best.x, y: best.y, why: `${sp.effect} big cluster` };
      }
      if (sp.effect === 'ofuda_shot' && w.timeLeft < 10 && w.phase === 'overtime') {
        const t = w.towers(1 - this.side).sort((a, b) => a.hp - b.hp)[0];
        if (t && t.hp < (sp.towerDamage + 10)) return { slot: c.slot, cardId: c.def.id, x: t.x, y: t.y, why: 'snipe tower' };
      }
    }
    return null;
  }

  private pickAttacker(w: World, roles: CardDef['role']) {
    const cards = this.affordable(w).filter((c) => c.def.type === 'shikigami' && c.def.role.some((r) => roles.includes(r)));
    if (!cards.length) return null;
    const firstRole = roles.find((r) => cards.some(({ def }) => def.role.includes(r)))!;
    const best = cards.filter(({ def }) => def.role.includes(firstRole));
    return best[Math.floor(this.seedRand() * best.length)];
  }

  /** Lane whose enemy guard tower is weaker (attack where it hurts). */
  private weakerLane(w: World) {
    const foe = 1 - this.side;
    const hp = [0, 1].map((lane) => {
      const g = w.towers(foe).find((t) => !t.isKing && this.laneOf(t.x) === lane);
      return g ? g.hp / g.maxHp : 0;
    });
    // Also avoid the lane where the enemy has a lot of defenders.
    const foes = w.units.filter((u) => u.side === foe && u.kind !== 'tower');
    const crowd = [0, 1].map((lane) => foes.filter((u) => this.laneOf(u.x) === lane).reduce((s, u) => s + this.value(u), 0));
    const score = [0, 1].map((l) => hp[l] * 10 + crowd[l] + this.seedRand() * 1.5);
    return score[0] <= score[1] ? 0 : 1;
  }

  /** Place a card at local coords, nudging until the position is legal. */
  private place(w: World, c: { slot: number; def: CardDef }, lx: number, localY: number, why: string): Omit<Plan, 'at'> | null {
    const tries = [[0, 0], [0.8, 0], [-0.8, 0], [0, 1], [0, -1], [1.5, 1], [-1.5, 1], [0, 2]];
    for (const [dx, dy] of tries) {
      const x = Math.max(0.6, Math.min(ARENA.width - 0.6, lx + dx));
      const ly = Math.max(ARENA.riverBottom + 0.5, Math.min(ARENA.height - 0.6, localY + dy));
      const p = this.toWorld(x, ly);
      if (canDeploy(w, this.side, c.def, p.x, p.y)) return { slot: c.slot, cardId: c.def.id, x: p.x, y: p.y, why };
    }
    return null;
  }

  private value(u: Unit) {
    const def = u.def;
    if (!def) return 1;
    const n = def.unit?.count ?? 1;
    return (def.cost / n) * (u.hp / u.maxHp);
  }

  private avg(us: Unit[]) {
    const n = us.length || 1;
    return { x: us.reduce((s, u) => s + u.x, 0) / n, y: us.reduce((s, u) => s + u.y, 0) / n };
  }

  /** Point covering the most units within radius r (tested at each unit position). */
  private bestCluster(us: Unit[], r: number) {
    let best = { x: 0, y: 0, count: 0, value: 0 };
    for (const c of us) {
      const inside = us.filter((u) => dist(u.x, u.y, c.x, c.y) <= r * 0.9);
      const value = inside.reduce((s, u) => s + this.value(u), 0);
      if (inside.length > best.count || (inside.length === best.count && value > best.value)) {
        const a = this.avg(inside);
        best = { x: a.x, y: a.y, count: inside.length, value };
      }
    }
    return best;
  }
}
