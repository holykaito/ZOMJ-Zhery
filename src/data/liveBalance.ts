// Balance edited live by admins (Supabase table card_balance) on top of the shipped defaults.
// Defaults (cards.ts + balance.json) are snapshotted once, so overrides can be re-applied or removed at any time.
import { CARDS } from './cards';
import { applyCardBalance, type CardOverride } from './balance';

const CACHE = 'zomj-live-balance-v1';
type Snap = { cost: number; unit?: Record<string, number>; spell?: Record<string, any>; skills: Record<string, Record<string, number>> };
const base = new Map<string, Snap>();
let live: Record<string, CardOverride> = {};
let stamp = '';

function snapshot() {
  if (base.size) return;
  for (const c of CARDS) base.set(c.id, { cost: c.cost, unit: c.unit ? { ...(c.unit as any) } : undefined, spell: c.spell ? { ...(c.spell as any), params: { ...c.spell.params } } : undefined, skills: Object.fromEntries(c.skills.map((s) => [s.id, { ...s.params }])) });
}
export const defaultsOf = (id: string) => { snapshot(); return base.get(id)!; };
export const liveOverrides = () => live;
export const liveStamp = () => stamp;

/** Put every card back to its defaults, then lay `cards` on top. */
export function applyLive(cards: Record<string, CardOverride>, at = '') {
  snapshot();
  for (const c of CARDS) {
    const b = base.get(c.id)!;
    c.cost = b.cost;
    if (c.unit && b.unit) Object.assign(c.unit, b.unit);
    if (c.spell && b.spell) { const { params, ...rest } = b.spell; Object.assign(c.spell, rest); Object.assign(c.spell.params, params); }
    for (const s of c.skills) Object.assign(s.params, b.skills[s.id]);
  }
  live = cards ?? {};
  stamp = at;
  applyCardBalance(CARDS, { cards: live });
}

export function loadCachedBalance() {
  try { const r = JSON.parse(localStorage.getItem(CACHE) ?? 'null'); if (r?.cards) applyLive(r.cards, r.at ?? ''); } catch { /* ignore */ }
}
export function storeBalance(cards: Record<string, CardOverride>, at: string) {
  try { localStorage.setItem(CACHE, JSON.stringify({ cards, at })); } catch { /* ignore */ }
}
