import { CARDS } from '../data/cards';
import type { CardType } from '../data/types';

export type TierMode = 'explore' | 'barrier' | 'pvp';
export type TierCardFilter = CardType | 'all';
export type TierModeFilter = TierMode | 'all';

export interface TierCardStats {
  card_id: string;
  mode: TierMode;
  appearances: number;
  wins: number;
  draws: number;
  losses: number;
  players: number;
  delta: number;
}

export interface TierStats {
  since: string;
  decks: Partial<Record<TierMode, number>>;
  cards: TierCardStats[];
}

// Tier = share of cards ranked above: top 10% S, next 20% A, 30% B, 20% C, 12% D, rest E.
const cutoffs = [['S', 0.1], ['A', 0.3], ['B', 0.6], ['C', 0.8], ['D', 0.92], ['E', Infinity]] as const;
export const CARD_TIERS = cutoffs.map(([tier]) => tier);
export const TIER_EFFECT_WEIGHT = 0.5;

/** Fraction of values strictly below v plus half the ties (0..1). */
const percentile = (values: number[], v: number) => {
  if (values.length < 2) return 0.5;
  const below = values.filter((x) => x < v).length, same = values.filter((x) => x === v).length - 1;
  return (below + same / 2) / (values.length - 1);
};

export function rankCards(stats: TierStats, type: TierCardFilter, mode: TierModeFilter) {
  const statsByCard = new Map<string, TierCardStats[]>();
  for (const row of stats.cards) {
    if (mode !== 'all' && row.mode !== mode) continue;
    const rows = statsByCard.get(row.card_id) ?? [];
    rows.push(row);
    statsByCard.set(row.card_id, rows);
  }
  const raw = CARDS.filter((card) => type === 'all' || card.type === type).map((card) => {
    let weight = 0, effect = 0, used = 0, total = 0;
    for (const r of statsByCard.get(card.id) ?? []) {
      const n = r.wins + r.draws + r.losses;
      const decks = stats.decks[r.mode] ?? 0;
      used += r.appearances;
      total += decks;
      if (!n) continue;
      // delta is centred on the mode average, so decks without the card average -delta/(decks-n):
      // lift = (with) - (without), which stays meaningful for cards almost everyone plays.
      const lift = decks > n ? r.delta * decks / (n * (decks - n)) : r.delta / n;
      // Shrink small samples toward zero, extra when few players used the card.
      const trust = n / (n + 20 + 3 * Math.max(0, 10 - r.players));
      effect += lift * trust * n;
      weight += n;
    }
    return { card, effect: weight ? effect / weight : 0, pick: total ? used / total : 0 };
  });
  const effects = raw.map((r) => r.effect), picks = raw.map((r) => r.pick);
  const scored = raw.map((r) => ({
    card: r.card,
    score: Math.round(1000 * (TIER_EFFECT_WEIGHT * percentile(effects, r.effect) + (1 - TIER_EFFECT_WEIGHT) * percentile(picks, r.pick))) / 10,
  })).sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name, 'vi'));
  return scored.map((row, i) => ({ ...row, tier: cutoffs.find(([, top]) => (i + 0.5) / scored.length < top)![0] }));
}
