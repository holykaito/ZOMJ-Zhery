import { CHAPTERS } from '../../src/data/explore';
import { getCard } from '../../src/data/cards';
for (const c of CHAPTERS) for (const s of c.stages) if (s.difficulty === 'hard') {
  const d = s.aiDeck.map(getCard);
  console.log(s.id, s.name, 'avg', (d.reduce((a, x) => a + x.cost, 0) / d.length).toFixed(1), d.map((x) => x.name + '(' + x.cost + ')').join(', '));
}
