// Deck suggestion + gentle deck check. Random each call; only uses cards the player owns.
import { getCard } from '../data/cards';
import type { CardDef } from '../data/types';
import { cardRoles, type RoleId } from './Roles';

const has = (d: CardDef, r: RoleId) => cardRoles(d).includes(r);

/** Slots a balanced deck tries to fill, in order (each is a predicate over the remaining pool). */
const WANT: ((d: CardDef) => boolean)[] = [
  (d) => d.type === 'shikigami' && has(d, 'tank'),
  (d) => d.type !== 'spell' && has(d, 'ranged'),
  (d) => d.type !== 'spell' && has(d, 'ranged'),
  (d) => d.type === 'shikigami' && has(d, 'melee') && d.cost <= 3,
  (d) => d.type !== 'spell' && has(d, 'siege'),
  (d) => d.type === 'spell',
  (d) => d.type === 'totem',
  (d) => has(d, 'heal') || has(d, 'shield') || has(d, 'aoe'),
  (d) => d.cost <= 2,
];

const shuffle = <T,>(a: T[], rnd: () => number) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const avg = (ids: string[]) => ids.reduce((s, id) => s + getCard(id).cost, 0) / ids.length;

export function suggestDeck(ownedIds: string[], rnd: () => number = Math.random): string[] {
  const pool = ownedIds.map(getCard);
  if (pool.length <= 10) return ownedIds.slice(0, 10);
  let best: string[] = [], bestScore = Infinity;
  for (let t = 0; t < 25; t++) {
    const deck: CardDef[] = [];
    const left = shuffle(pool, rnd);
    const take = (f: (d: CardDef) => boolean) => {
      const i = left.findIndex((d) => f(d) && (d.type !== 'spell' || deck.filter((x) => x.type === 'spell').length < 2) && (d.type !== 'totem' || deck.filter((x) => x.type === 'totem').length < 2));
      if (i >= 0) deck.push(left.splice(i, 1)[0]);
    };
    // type balance first (Toàn): at least 1 Đại linh and 1 phép when owned, then the role slots in random order
    take((d) => d.type === 'totem');
    take((d) => d.type === 'spell');
    for (const w of shuffle(WANT, rnd).slice(0, 8)) if (deck.length < 10) take(w);
    while (deck.length < 10 && left.length) take(() => true);
    const ids = deck.map((d) => d.id);
    const miss = deckHints(ids).length;
    const score = miss * 2 + Math.abs(avg(ids) - 3.4);
    if (score < bestScore) { best = ids; bestScore = score; }
    if (miss === 0 && Math.abs(avg(ids) - 3.4) < 0.5) break;
  }
  return shuffle(best, rnd);
}

/** What the deck lacks, as short Vietnamese phrases. Empty = balanced. */
export function deckHints(ids: string[]): string[] {
  const ds = ids.map(getCard);
  const out: string[] = [];
  if (!ds.some((d) => d.type !== 'spell' && has(d, 'ranged'))) out.push('đánh xa');
  if (!ds.some((d) => d.type === 'shikigami' && (has(d, 'tank') || has(d, 'shield')))) out.push('đỡ đòn');
  if (!ds.some((d) => has(d, 'siege'))) out.push('phá đền');
  if (!ds.some((d) => d.type === 'totem')) out.push('Đại linh');
  if (!ds.some((d) => d.type === 'spell')) out.push('phép');
  const a = avg(ids);
  if (a > 4.3) out.push('thẻ rẻ (bộ bài hơi nặng quỷ hỏa)');
  else if (a < 2.4) out.push('thẻ mạnh (bộ bài hơi nhẹ)');
  return out;
}
