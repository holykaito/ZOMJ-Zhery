import { CARDS } from '../data/cards';
import type { CardType } from '../data/types';

export type TierMode = 'explore' | 'barrier' | 'pvp';
export type TierCardFilter = CardType | 'all';
export type TierModeFilter = TierMode | 'all';
export const MIN_TIER_GAMES = 30;
export const MIN_TIER_PLAYERS = 10;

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

const cutoffs = [['S', 56], ['A', 53], ['B', 47], ['C', 44], ['D', -Infinity]] as const;
export const UNRANKED = 'Chưa đủ dữ liệu';
export const CARD_TIERS = [...cutoffs.map(([tier]) => tier), UNRANKED];

export function rankCards(stats: TierStats, type: TierCardFilter, mode: TierModeFilter) {
  const statsByCard = new Map<string, TierCardStats[]>();
  for (const row of stats.cards) {
    if (mode !== 'all' && row.mode !== mode) continue;
    const rows = statsByCard.get(row.card_id) ?? [];
    rows.push(row);
    statsByCard.set(row.card_id, rows);
  }
  const decks = mode === 'all' ? Object.values(stats.decks).reduce((a, b) => a + b, 0) : stats.decks[mode] ?? 0;
  return CARDS.filter((card) => type === 'all' || card.type === type).map((card) => {
    const rows = statsByCard.get(card.id) ?? [];
    const qualified = rows.filter((r) => r.wins + r.draws + r.losses >= MIN_TIER_GAMES && r.players >= MIN_TIER_PLAYERS);
    // Each qualified mode gets the same weight. Twenty neutral results shrink each estimate toward 50.
    const score = qualified.length
      ? 50 + 100 * qualified.reduce((sum, r) => sum + r.delta / (r.wins + r.draws + r.losses + 20), 0) / qualified.length
      : null;
    const tier = score === null ? UNRANKED : cutoffs.find(([, min]) => score >= min)![0];
    return { card, tier, score, decks, rows, qualified };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.card.name.localeCompare(b.card.name, 'vi'));
}
