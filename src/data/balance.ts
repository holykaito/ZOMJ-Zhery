// Balance overrides edited through the Excel sheet (data/ZOMJ_Cards.xlsx -> npm run import-cards -> balance.json).
// The code in cards.ts / config.ts holds the defaults; anything in balance.json wins.
import type { CardDef } from './types';
import raw from './balance.json';

export interface CardOverride {
  cost?: number;
  short?: string;
  description?: string;
  unit?: Record<string, any>;
  spell?: Record<string, number>;
  spellParams?: Record<string, number>;
  skills?: Record<string, Record<string, number>>;
}
export interface Balance {
  cards?: Record<string, CardOverride>;
  towers?: Record<'guard' | 'king', Record<string, number>>;
  levels?: { copies?: number[]; gold?: number[]; perLevel?: number; max?: number; start?: Record<string, number> };
  match?: Record<string, number>;
  rewards?: Record<string, number>;
  chests?: Record<string, { cards?: number; gold?: number; odds?: Record<string, number> }>;
  /** ids of the cards a new player owns */
  starter?: string[];
}

export const BALANCE = raw as Balance;

export function applyCardBalance(cards: CardDef[], b: Balance = BALANCE) {
  for (const c of cards) {
    const o = b.cards?.[c.id];
    if (!o) continue;
    if (o.cost !== undefined) c.cost = o.cost;
    if (o.short !== undefined) c.short = o.short;
    if (o.description !== undefined) c.description = o.description;
    if (o.unit && c.unit) Object.assign(c.unit, o.unit);
    if (o.spell && c.spell) Object.assign(c.spell, o.spell);
    if (o.spellParams && c.spell) Object.assign(c.spell.params, o.spellParams);
    if (o.skills) for (const s of c.skills) if (o.skills[s.id]) Object.assign(s.params, o.skills[s.id]);
  }
}
