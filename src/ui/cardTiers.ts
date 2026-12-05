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

const cutoffs = [['S', 58], ['A', 54], ['B', 50], ['C', 46], ['D', 42], ['E', -Infinity]] as const;
export const CARD_TIERS = cutoffs.map(([tier]) => tier);

export function rankCards(stats: TierStats, type: TierCardFilter, mode: TierModeFilter) {
  const statsByCard = new Map<string, TierCardStats[]>();
  for (const row of stats.cards) {
    if (mode !== 'all' && row.mode !== mode) continue;
    const rows = statsByCard.get(row.card_id) ?? [];
    rows.push(row);
    statsByCard.set(row.card_id, rows);
  }
  return CARDS.filter((card) => type === 'all' || card.type === type).map((card) => {
    const estimates = (statsByCard.get(card.id) ?? []).flatMap((r) => {
      const games = r.wins + r.draws + r.losses;
      // Shrink estimates toward 50, with extra weight for the baseline if few players used the card.
      return games ? [r.delta / (games + 20 + 3 * Math.max(0, 10 - r.players))] : [];
    });
    const score = estimates.length ? 50 + 100 * estimates.reduce((sum, delta) => sum + delta, 0) / estimates.length : 50;
    const tier = cutoffs.find(([, min]) => score >= min)![0];
    return { card, tier, score };
  }).sort((a, b) => b.score - a.score || a.card.name.localeCompare(b.card.name, 'vi'));
}
