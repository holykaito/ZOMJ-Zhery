import { spawnList, spellDamageAt, spellDurationAt, unitStatsAt } from '../cards/CardStats';
import { cardRoles } from '../cards/Roles';
import { CARDS } from '../data/cards';
import type { CardDef, SkillDef } from '../data/types';
import { SKILLS } from '../skills/SkillRegistry';
import type { TierCardFilter } from './cardTiers';

export const THEORY_LEVEL = 1;
export const THEORY_CRITERIA = [
  ['Hiệu quả trên mỗi quỷ hỏa', 30],
  ['Độ ổn định', 25],
  ['Tác động lên trận', 20],
  ['Độ linh hoạt', 15],
  ['Khả năng chống khắc chế', 10],
] as const;
const cutoffs = [['S', 85], ['A', 75], ['B', 65], ['C', 55], ['D', 45], ['E', 0]] as const;
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ratio = (value: number, reference: number) => clamp(value / reference);

// Approximate the exchange on a typical group using the spell's actual targets and mechanics.
// Values are HP-equivalent estimates, before reliability and dependence on teammates are scored.
function spellProfile(card: CardDef, level: number) {
  const { effect, params: p, radius, projectileSpeed } = card.spell!;
  const { damage, towerDamage } = spellDamageAt(card, level);
  const duration = spellDurationAt(card, level);
  const area = ratio(radius, 4);
  const targets = 1 + area;
  const quick = projectileSpeed > 0 ? ratio(projectileSpeed, 24) : 1;
  let value = damage * (effect === 'ofuda_shot' ? 1 : targets);
  let coverage = 0.9;
  let defense = 0;
  let delay = 1;
  switch (effect) {
    case 'purgatory':
      value *= (duration / Math.max(0.2, p.tick ?? 0.5)) * 0.55;
      coverage = 0.55;
      delay = 0.65;
      break;
    case 'thunder':
      value = damage * Math.min(p.max ?? 4, targets) + (p.stun ?? 0) * 65;
      defense = 0.55;
      break;
    case 'arrow_rain': delay = 1 / (1 + Math.max(0, (p.volleys ?? 1) - 1) * (p.gap ?? 0)); break;
    case 'meteor': defense = 0.35; break;
    case 'buff_atk':
    case 'buff_def':
    case 'gale':
      value = 100 * duration * (p.value ?? 0) * targets;
      coverage = 0.65;
      defense = effect === 'buff_def' ? 0.6 : 0.15;
      break;
    case 'tower_shield': value = (p.shield ?? 0) * ratio(duration, 6); coverage = 0.45; defense = 1; break;
    case 'root': value = duration * 70 * targets; coverage = 0.8; defense = 0.9; break;
    case 'hawkeye': value = (p.range ?? 0) * duration * 23; coverage = 0.35; break;
    case 'rebirth': value = (p.spiritTime ?? 0) * 65 * ratio(duration, 4); coverage = 0.35; break;
    case 'butterfly':
      value = (duration / Math.max(0.3, p.tick ?? 1.5)) * (p.chance ?? 0) * (p.sleep ?? 0) * 65 + (p.healCut ?? 0) * duration * 30;
      coverage = 0.6;
      defense = 0.65;
      break;
    case 'shadow_clone':
      value = ((p.hp ?? 0) * 360 + (p.life ?? duration) * 27) * targets;
      coverage = 0.5;
      delay = 1 / (1 + (p.delay ?? 0));
      break;
    case 'star_seal': value = duration * 45 * targets; coverage = 0.55; defense = 0.55; break;
    case 'blessing': value = (p.heal ?? 0) * (p.charges ?? 0) * targets * 0.7; coverage = 0.65; defense = 0.65; break;
    case 'purify': value = 95 * targets; coverage = 0.45; defense = 0.6; break;
    case 'doom_book': value = (p.value ?? 0) * duration * 100; coverage = 0.35; break;
    case 'war_song':
      value = ((p.push1 ?? 0) * 2 + (p.push3 ?? 0)) * 72 + (p.stun ?? 0) * 70;
      coverage = 0.65;
      defense = 0.85;
      delay = 1 / (1 + (p.gap ?? 0));
      break;
    case 'bird_rays':
      value = damage * Math.min(p.rays ?? 3, targets) + duration * ((p.atkSlow ?? 0) + (p.weaken ?? 0)) * 62;
      coverage = 0.75;
      defense = 0.75;
      break;
  }
  return { value, defense, area, coverage, speed: quick * delay, towerDamage };
}

function abilityValue({ id, params: p }: SkillDef) {
  const duration = p.duration ?? 1;
  const interval = Math.max(0.3, p.interval ?? 3);
  switch (id) {
    case 'heal_pulse': case 'heal_wave': case 'heal_stream':
      return 0.65 * (p.amount ?? p.heal ?? 90) / interval;
    case 'elixir_gen': return 140 / interval;
    case 'summon_pups': return 120 / interval + (p.onDeath ?? 0) * 9;
    case 'fire_aura': return 0.7 * (p.dmg ?? 0) / Math.max(0.2, p.tick ?? 1);
    case 'burn_on_hit': return 0.5 * (p.dps ?? 0) * duration;
    case 'pct_strike': return 1000 * (p.pct ?? 0) / Math.max(1, p.every ?? 3);
    case 'morph_shot': case 'petrify_pulse': return 75 * duration / interval;
    case 'cc_chance': return 85 * (p.chance ?? 0) * duration;
    case 'ally_shield': case 'wind_shield': case 'death_shield': return 30 + (p.shield ?? p.amount ?? 0) / 12;
    case 'soul_share': return 140 * (p.pct ?? 0);
    case 'lifesteal': return 160 * (p.pct ?? p.frac ?? 0.15);
    default: return 0;
  }
}

function unitCriteria(card: CardDef, level: number, cost: number) {
  const spawns = spawnList(card);
  const units = spawns.map(({ def, scale }) => {
    const stats = unitStatsAt(def, level, scale);
    const burst = def.skills.find((s) => s.id === 'kamikaze');
    return { ...stats, aoeRadius: burst?.params.radius ?? stats.aoeRadius, singleAttack: Boolean(burst) };
  });
  if (!units.length) return [0, 0, 0, 0, 0];
  const mean = (value: (u: (typeof units)[number]) => number) => units.reduce((sum, u) => sum + value(u), 0) / units.length;
  const attack = (u: (typeof units)[number]) => u.attackShape === 'none' ? 0 : u.damage / Math.max(u.singleAttack ? 3 : 0.25, u.hitSpeed);
  const hp = ratio(mean((u) => u.hp) * units.length / cost, 480);
  const dps = ratio(mean((u) => attack(u) * (1 + 0.4 * ratio(u.aoeRadius, 3))) * units.length / cost, 55);
  const reach = mean((u) => ratio(u.range, 5));
  const mobility = mean((u) => ratio(u.speed, 1.8));
  const readiness = mean((u) => clamp(1 - 0.24 * (u.deployTime + u.firstHitDelay)));
  const air = Number(units.some((u) => attack(u) > 0 && u.targetLayers.includes('air')));
  const canDefend = units.some((u) => attack(u) > 0 && u.targets.includes('shikigami'));
  const aoe = mean((u) => ratio(u.aoeRadius, 3));
  const skills = [...new Map(spawns.flatMap(({ def }) => def.skills).map((s) => [s.id, s])).values()]
    .filter((s) => !s.id.startsWith('fx_'));
  const roles = cardRoles(card);
  const utilityRoles = roles.filter((r) => ['heal', 'shield', 'buff', 'control', 'summon'].includes(r)).length;
  const sustained = skills.filter(({ id }) => SKILLS[id]?.onUpdate || SKILLS[id]?.onSpawn).length;
  const utility = ratio((skills.reduce((sum, s) => sum + abilityValue(s), 0) + 19 * utilityRoles + 16 * skills.length) / cost, 30);
  const tower = ratio(mean((u) => u.targets.includes('tower') ? attack(u) * (u.buildingMul ?? 1) : 0) * units.length / cost, 75);
  const totem = card.type === 'totem';
  const lifetime = totem ? mean((u) => ratio(u.lifetime ?? 0, 34)) : 1;
  const support = utility > 0 && (card.role.includes('support') || utilityRoles >= 2 || !dps);
  const tank = roles.includes('tank');
  const defense = Math.max(utility * 0.9, 0.5 * hp + 0.32 * dps + (canDefend ? 0.18 : 0)) * lifetime;
  const offense = 0.52 * tower + 0.25 * mobility + 0.23 * dps;
  const efficiency = support ? 0.58 * utility + 0.22 * hp + 0.20 * dps
    : totem ? (0.46 * hp + 0.33 * dps + 0.21 * utility) * lifetime
    : tank ? 0.65 * hp + 0.25 * dps + 0.10 * utility : 0.57 * dps + 0.27 * hp + 0.16 * utility;
  const cheap = ratio(5 - cost, 4);
  const evasive = mean((u) => ['air', 'water', 'burrow'].includes(u.movement) ? 1 : 0);
  const resistance = skills.some(({ id }) => ['projectile_immune', 'unrootable', 'wind_guard', 'evade'].includes(id));
  return [
    0.25 + 0.75 * efficiency,
    0.31 + 0.18 * readiness + 0.17 * reach + 0.12 * (totem ? lifetime : mobility) + 0.10 * air
      + 0.12 * (skills.length ? sustained / skills.length : 1),
    0.18 + 0.64 * Math.max(defense, offense) + 0.18 * utility,
    0.20 + 0.20 * cheap + 0.22 * Math.min(defense, offense) + 0.16 * air + 0.22 * Math.max(aoe, utility),
    0.22 + 0.22 * ratio(mean((u) => u.hp), 1100) + 0.16 * reach + 0.14 * evasive
      + 0.12 * Math.max(mobility, cheap) + 0.14 * (resistance ? 1 : air),
  ];
}

export function scoreTheoryCard(card: CardDef, level = THEORY_LEVEL) {
  const cost = Math.max(1, card.cost);
  let normalized: number[];
  if (card.spell) {
    const { value, area, coverage, defense, speed, towerDamage } = spellProfile(card, level);
    normalized = [
      0.20 + 0.80 * ratio(value * (0.67 + 0.33 * coverage) / cost, 215),
      0.25 + 0.29 * area + 0.27 * speed + 0.19 * coverage,
      0.18 + 0.52 * ratio(value, 740) + 0.30 * Math.max(defense, ratio(towerDamage, 230)),
      0.18 + 0.48 * coverage + 0.21 * ratio(5 - cost, 4) + 0.13 * area,
      0.22 + 0.32 * speed + 0.25 * area + 0.21 * coverage,
    ];
  } else {
    normalized = unitCriteria(card, level, cost);
  }
  const points = THEORY_CRITERIA.map(([, max], i) => Math.round(clamp(normalized[i]) * max));
  const score = points.reduce((sum, n) => sum + n, 0);
  const tier = cutoffs.find(([, min]) => score >= min)![0];
  return { card, tier, score, points };
}

export function rankTheoryCards(type: TierCardFilter) {
  return CARDS.filter((card) => type === 'all' || card.type === type).map((card) => scoreTheoryCard(card))
    .sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name, 'vi'));
}
