// Xếp hạng + Hội chợ on top of cloud.ts (Supabase tables from supabase/phase2-rank-market.sql).
import * as cloud from './cloud';
import { load, save } from './storage';
import { prog } from './progress';
import { playerInfo } from './player';
import { CARDS } from '../data/cards';
import { LEVELS, startLevel } from '../data/config';

// ------------------------------------------------------------------ Xếp hạng
export type RankKind = 'level' | 'barrier' | 'wins' | 'cards' | 'pvp';
export interface RankRow { rank: number; user_id: string; name: string; level: number; val: number; avatar: string | null; extra?: number }
export interface PlayerCard { name: string; level: number; xp: number; wins: number; barrier: number; cards: number; pvp_rating: number; pvp_games: number; avatar: string | null; favs: string[]; top_cards: string[] }
let lastPush = 0;

/** All copies the player ever got: each owned card, spare copies, and the copies spent on upgrades. */
export function totalCards(): number {
  const d = load();
  return CARDS.reduce((n, c) => {
    const p = d.collection[c.id];
    if (!p?.owned) return n;
    let spent = 0;
    for (let l = startLevel(c.rarity); l < p.level; l++) spent += LEVELS.copies[l - startLevel(c.rarity)] ?? 0;
    return n + 1 + p.copies + spent;
  }, 0);
}
/** Upload my public numbers (level, wins, barrier points, cards owned, avatar, favourites, most-used cards). Throttled. */
export async function pushRank(force = false) {
  if (!cloud.isUser() || (!force && Date.now() - lastPush < 30000)) return;
  lastPush = Date.now();
  const d = load();
  const top = Object.entries(d.stats.cardUses ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3).map((e) => e[0]).filter((id) => CARDS.some((c) => c.id === id));
  const body = {
    p_xp: Math.round(playerInfo().xp), p_level: playerInfo().level, p_wins: d.stats.wins, p_barrier: prog().barrier.points,
    p_cards: CARDS.filter((c) => d.collection[c.id].owned).length, p_cards_total: totalCards(), p_avatar: d.profile?.avatar ?? null, p_favs: d.profile?.favs ?? [], p_top: top,
  };
  try { await cloud.api('/rest/v1/rpc/leaderboard_push', { method: 'POST', body: JSON.stringify(body) }); } catch { lastPush = 0; }
}
export const fetchBoard = (kind: RankKind): Promise<RankRow[]> =>
  cloud.api('/rest/v1/rpc/leaderboard_board', { method: 'POST', body: JSON.stringify({ kind, n: 50 }) });
export const fetchPlayer = async (uid: string): Promise<PlayerCard | null> =>
  (await cloud.api('/rest/v1/rpc/leaderboard_player', { method: 'POST', body: JSON.stringify({ p_uid: uid }) }))?.[0] ?? null;

// ------------------------------------------------------------------ Hội chợ: xin / cho thẻ
/** most copies a player may ask for in one request, and the gold a donor gets per copy */
export const ASK_MAX: Record<string, number> = { N: 20, R: 10, SR: 5, SSR: 3, SP: 3 };
export const GIVE_GOLD: Record<string, number> = { N: 5, R: 15, SR: 40, SSR: 100, SP: 100 };
export const ASK_PER_DAY = 3;
export interface Ask { id: number; card: string; rarity: string; qty: number; got: number }
export interface OpenAsk extends Ask { requester: string; name: string; avatar: string | null; gold: number; mine: boolean }

export const openAsks = (): Promise<OpenAsk[]> => cloud.api('/rest/v1/rpc/market_open_requests', { method: 'POST', body: '{}' });
export const myAsks = (): Promise<Ask[]> => cloud.api('/rest/v1/rpc/market_my_requests', { method: 'POST', body: '{}' });

export async function ask(card: string, qty: number): Promise<string> {
  const c = CARDS.find((x) => x.id === card);
  if (!c || !load().collection[card]?.owned) return 'Chỉ xin được thẻ bạn đã có.';
  if (qty < 1 || qty > ASK_MAX[c.rarity]) return `Thẻ ${c.rarity} xin tối đa ${ASK_MAX[c.rarity]} bản.`;
  try { await cloud.api('/rest/v1/rpc/market_request', { method: 'POST', body: JSON.stringify({ p_card: card, p_rarity: c.rarity, p_qty: qty }) }); return ''; }
  catch (e) {
    const m = String((e as Error).message);
    return /3 loai/.test(m) ? `Mỗi ngày chỉ xin được ${ASK_PER_DAY} loại thẻ.` : /da xin/.test(m) ? 'Hôm nay bạn đã xin thẻ này rồi.' : 'Không đăng được, thử lại sau.';
  }
}

/** Give copies to a request. Copies leave the bag first; unaccepted ones come back. Returns a message. */
export async function give(a: OpenAsk, qty: number): Promise<string> {
  const p = load().collection[a.card];
  qty = Math.min(qty, a.qty - a.got);
  if (!p || qty < 1 || p.copies < qty) return 'Bạn không đủ bản thẻ để cho.';
  p.copies -= qty; save();
  try {
    const r = await cloud.api('/rest/v1/rpc/market_give', { method: 'POST', body: JSON.stringify({ p_id: a.id, p_qty: qty }) });
    p.copies += qty - r.accepted; load().gold += r.gold; save();
    return r.accepted ? `Đã cho ${r.accepted} bản, nhận ${r.gold} vàng.` : 'Kèo này đã đủ thẻ.';
  } catch { p.copies += qty; save(); return 'Không cho được, thử lại sau.'; }
}

let lastClaim = 0;
/** Receive cards other players gave me, and rewards for defending my barrier. Returns short notices. */
export async function claim(throttleMs = 0): Promise<string[]> {
  if (!cloud.isUser() || Date.now() - lastClaim < throttleMs) return [];
  lastClaim = Date.now();
  const d = load(), out: string[] = [];
  try {
    const gifts: { card: string; qty: number; donor_name: string }[] = (await cloud.api('/rest/v1/rpc/market_receive', { method: 'POST', body: '{}' })) ?? [];
    for (const g of gifts) {
      const c = CARDS.find((x) => x.id === g.card);
      if (c) d.collection[c.id].copies += g.qty;
      out.push(`${g.donor_name} cho bạn ${g.qty} ${c?.name ?? g.card}`);
    }
  } catch { /* phase4.sql not run yet */ }
  try {
    const hits: { attacker_name: string }[] = (await cloud.api('/rest/v1/rpc/defense_claim', { method: 'POST', body: '{}' })) ?? [];
    for (const h of hits) {
      const roll = Math.random(), rar = roll < 0.6 ? 'N' : roll < 0.9 ? 'R' : roll < 0.98 ? 'SR' : 'SSR';
      const pool = CARDS.filter((c) => c.rarity === rar);
      const c = pool[Math.floor(Math.random() * pool.length)] ?? CARDS[0];
      d.gold += 120; d.collection[c.id].copies += 1;
      out.push(`Kết giới của bạn chặn được ${h.attacker_name}: +120 vàng, +1 ${c.name}`);
    }
  } catch { /* ignore */ }
  if (out.length) { save(); out.forEach((m) => cloud.pushNotice(m)); }
  return out;
}

/** I lost against a real player's barrier: that player earns a reward. */
export const reportDefended = (uid: string) => { void cloud.api('/rest/v1/rpc/barrier_defended', { method: 'POST', body: JSON.stringify({ p_defender: uid }) }).catch(() => {}); };
