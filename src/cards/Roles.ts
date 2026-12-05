// Card roles (vai trò): derived from stats, skills and AI role hints, so they never go stale when balance changes.
// Shown as small icons on card tiles, as chips in Card Detail, as a filter in Bộ bài, and explained in the tutorial.
import { CARDS } from '../data/cards';
import { ROLE_OVERRIDES } from '../data/roleOverrides';
import type { CardDef } from '../data/types';

export type RoleId = 'melee' | 'ranged' | 'tank' | 'heal' | 'shield' | 'aoe' | 'air' | 'water' | 'siege' | 'buff' | 'control' | 'summon';

export interface RoleInfo { id: RoleId; label: string; desc: string }


export const ROLES: RoleInfo[] = [
  { id: 'melee', label: 'Cận chiến', desc: 'Đánh sát, phải áp sát mới tấn công được.' },
  { id: 'ranged', label: 'Tầm xa', desc: 'Đứng xa bắn, mỏng máu nên cần người đỡ phía trước.' },
  { id: 'tank', label: 'Chống chịu', desc: 'Nhiều máu, đứng đầu để hứng sát thương.' },
  { id: 'heal', label: 'Hồi phục', desc: 'Hồi máu cho đồng đội hoặc cho bản thân.' },
  { id: 'shield', label: 'Tạo khiên', desc: 'Tạo lá chắn che sát thương cho đồng đội.' },
  { id: 'aoe', label: 'Nổ vùng', desc: 'Một đòn trúng nhiều kẻ địch cùng lúc, hợp để đánh bầy.' },
  { id: 'air', label: 'Trên không', desc: 'Bay qua sông, nhiều đơn vị mặt đất không đánh trúng được.' },
  { id: 'water', label: 'Dưới nước', desc: 'Bơi qua sông, đi lại dễ dàng ở vùng nước.' },
  { id: 'siege', label: 'Công phá', desc: 'Gây sát thương rất mạnh lên đền và Đại linh.' },
  { id: 'buff', label: 'Hỗ trợ', desc: 'Tăng sức mạnh hoặc tăng tốc cho phe mình.' },
  { id: 'control', label: 'Khống chế', desc: 'Làm chậm, trói, câm lặng hoặc đẩy lùi kẻ địch.' },
  { id: 'summon', label: 'Triệu hồi', desc: 'Gọi thêm quân, đàn con hoặc linh hồn ra chiến đấu.' },
];
export const ROLE_BY_ID = Object.fromEntries(ROLES.map((r) => [r.id, r])) as Record<RoleId, RoleInfo>;

const HEAL = new Set(['heal_on_attack', 'heal_share', 'heal_pulse', 'blood_heal', 'bird_heal', 'note_heal', 'heal_wave', 'lifesteal', 'flower_field', 'bamboo_grove', 'quick_cleanse', 'blessing', 'purify', 'rebirth']);
const SHIELD = new Set(['ally_shield', 'death_shield', 'peacock_barrier', 'wind_shield', 'wind_guard', 'tower_shield']);
const CONTROL = new Set(['slow_on_hit', 'cc_chance', 'knockback', 'silence_on_hit', 'petrify_pulse', 'stun_buildings', 'root', 'star_seal', 'gale', 'sleepwave']);
const SUMMON = new Set(['summon_pups', 'raise_soldiers', 'puppet', 'shadow_clone']);
const BUFF = new Set(['aura_buff', 'buff_atk', 'buff_def', 'war_song', 'hawkeye', 'elixir_boost', 'elixir_gen', 'cleanse_aura']);

const cache = new Map<string, RoleId[]>();
/** Roles of a card, most defining first. */
export function cardRoles(d: CardDef): RoleId[] {
  const hit = cache.get(d.id);
  if (hit) return hit;
  if (ROLE_OVERRIDES[d.id]) { cache.set(d.id, ROLE_OVERRIDES[d.id]); return ROLE_OVERRIDES[d.id]; }
  const out: RoleId[] = [];
  const ids = new Set<string>([...d.skills.map((s) => s.id), d.spell?.effect ?? '']);
  const hint = new Set<string>(d.role);
  const u = d.unit;
  const anyHas = (set: Set<string>) => [...ids].some((i) => set.has(i));
  const main = u ?? d.spawn?.map((s) => CARDS.find((c) => c.id === s.unit)?.unit).find(Boolean);
  if (d.type !== 'spell' && main) {
    if (main.range >= 3) out.push('ranged'); else if (main.range > 0) out.push('melee');
    if (hint.has('tank') || main.hp >= 1000) out.push('tank');
    if (main.movement === 'air') out.push('air');
    if (main.movement === 'water') out.push('water');
  }
  if (anyHas(HEAL)) out.push('heal');
  if (anyHas(SHIELD) || hint.has('shieldSpell')) out.push('shield');
  if ((main && main.aoeRadius >= 1.5) || hint.has('aoe') || (d.type === 'spell' && hint.has('damageSpell') && (d.spell?.radius ?? 0) >= 2)) out.push('aoe');
  if ((main && (main.buildingMul ?? 1) >= 2) || hint.has('siege')) out.push('siege');
  if (anyHas(CONTROL) || hint.has('controlSpell')) out.push('control');
  if (d.spawn || anyHas(SUMMON)) out.push('summon');
  if (anyHas(BUFF) || hint.has('buffSpell')) out.push('buff');
  if (!out.length) out.push(d.type === 'spell' ? ((d.spell?.damage ?? 0) > 0 ? 'aoe' : 'buff') : d.spawn ? 'melee' : 'buff');
  const r = [...new Set(out)];
  cache.set(d.id, r);
  return r;
}

/** Example cards for a role, cheapest first (used by the tutorial). */
export function roleExamples(role: RoleId, n = 2, prefer: string[] = []): CardDef[] {
  const list = CARDS.filter((c) => cardRoles(c).includes(role));
  const pref = list.filter((c) => prefer.includes(c.id));
  return [...pref, ...list.filter((c) => !prefer.includes(c.id)).sort((a, b) => a.cost - b.cost)].slice(0, n);
}
