import { MATCH } from '../data/config';
import type { Rng } from '../core/rng';

/**
 * Card cycle: 4 cards in hand + a queue. Playing a card sends it to the back of the queue
 * and the front of the queue ("next") fills the empty slot.
 */
export class DeckCycle {
  hand: string[];
  queue: string[];

  constructor(cards: string[], rng: Rng) {
    if (cards.length !== MATCH.deckSize) throw new Error(`Deck must have ${MATCH.deckSize} cards`);
    const shuffled = rng.shuffle(cards);
    this.hand = shuffled.slice(0, MATCH.handSize);
    this.queue = shuffled.slice(MATCH.handSize);
  }

  get next(): string {
    return this.queue[0];
  }

  /** Returns the played card id. */
  play(slot: number): string {
    const card = this.hand[slot];
    if (card === undefined) throw new Error('Empty slot');
    this.queue.push(card);
    this.hand[slot] = this.queue.shift()!;
    return card;
  }
}
