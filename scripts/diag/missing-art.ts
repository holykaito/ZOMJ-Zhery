import { CARDS } from '../../src/data/cards';
import * as fs from 'fs';
const P = new Set(fs.readdirSync('src/assets/portraits').map((f) => f.replace('.webp', '')));
const man = fs.readFileSync('src/assets/spriteManifest.ts', 'utf8');
const S = new Set([...man.matchAll(/import (\w+) from '\.\/sprites\//g)].map((m) => m[1]));
for (const c of CARDS) {
  const needSprite = c.type !== 'spell' && !c.spawn;
  const miss = [!P.has(c.id) ? 'avatar' : '', needSprite && !S.has(c.id) ? 'sprite' : ''].filter(Boolean);
  if (miss.length) console.log(c.type, c.rarity, c.name, '-', miss.join(', '));
}
