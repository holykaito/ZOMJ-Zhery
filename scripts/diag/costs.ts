import { CARDS } from '../../src/data/cards';
const rows = CARDS.map(c => ({ id: c.id, n: c.name, r: c.rarity, t: c.type, c: c.cost, u: (c as any).unit })).sort((a,b)=>b.c-a.c);
for (const r of rows) console.log(r.c, r.r, r.t, r.id, r.n, r.u ? `hp${r.u.hp} dmg${r.u.damage} hs${r.u.hitSpeed} n${r.u.count ?? 1}` : '');
const h: Record<number, number> = {}; rows.forEach(r => h[r.c] = (h[r.c] ?? 0) + 1); console.log(h, 'avg', (rows.reduce((s,r)=>s+r.c,0)/rows.length).toFixed(2));
