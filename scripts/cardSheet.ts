// Shared definition of the balance workbook (data/ZOMJ_Cards.xlsx): which columns exist, which are
// editable, how they read from the game data and how an edited value maps back to balance.json.
import { CARDS, getCard } from '../src/data/cards';
import { TOWERS, LEVELS, MATCH, REWARDS, ARENA, CHESTS, CHEST_KINDS, STARTER, startLevel, type ChestKind } from '../src/data/config';
import { describeAt } from '../src/cards/Describe';
import { unitStatsAt, spellDamageAt } from '../src/cards/CardStats';
import type { CardDef, UnitStats } from '../src/data/types';

export type Kind = 'key' | 'edit' | 'calc';
export type Val = string | number;
export interface Col<R> {
  header: string;
  width: number;
  kind: Kind;
  get: (r: R) => Val;
  /** For edit columns: integer only / allowed range / text. */
  int?: boolean;
  min?: number;
  max?: number;
  text?: boolean;
}

export const SKILL_NAME: Record<string, string> = {
  aura_haste_atk: 'Hào quang tăng tốc đánh', aura_haste_move: 'Hào quang tăng tốc chạy', aura_buff: 'Hào quang tăng công + tốc chạy',
  elixir_gen: 'Sinh Quỷ hỏa', heal_on_attack: 'Hồi máu khi đánh', damage_link: 'Liên kết sát thương', chain: 'Đánh nảy dây chuyền',
  petrify_pulse: 'Xung hóa đá', thorns: 'Phản sát thương', slow_on_hit: 'Làm chậm khi đánh', guardian_bond: 'Hộ vệ liên kết',
  heal_share: 'Hồi máu và chia sẻ', flag_zone: 'Cắm cờ vùng', reset_on_kill: 'Hồi đòn khi hạ gục', stealth: 'Tàng hình',
  wave: 'Sóng nước', burrow: 'Đào đất', rage_stacks: 'Tích tầng Say rượu', kill_explode: 'Nổ khi hạ gục',
  devour_buffs: 'Nuốt hiệu ứng', tornado: 'Lốc xoáy', wind_guard: 'Gió hộ thân', elixir_steal: 'Trộm Quỷ hỏa', dual_face: 'Hai mặt',
  cc_chance: 'Tỉ lệ khống chế', fx_lightning: 'Hiệu ứng sét', burn_on_hit: 'Thiêu đốt khi đánh', fx_flame: 'Hiệu ứng lửa',
  detect: 'Phát hiện ẩn thân', cleanse_aura: 'Hào quang thanh tẩy', dual_range: 'Hai tầm đánh', knockback: 'Đẩy lùi',
};
export const PARAM_NAME: Record<string, string> = {
  radius: 'bán kính (ô)', value: 'hiệu lực (0.25 = 25%)', interval: 'chu kỳ (giây)', hpCostPct: 'tốn máu (0.08 = 8%)',
  amount: 'lượng hồi', maxLinks: 'số liên kết tối đa', bounces: 'số lần nảy', falloff: 'giảm mỗi lần nảy (tỉ lệ)',
  duration: 'kéo dài (giây)', pct: 'tỉ lệ (0.3 = 30%)', speedBuff: 'tăng tốc (tỉ lệ)', shareRadius: 'bán kính chia sẻ (ô)',
  sharePct: 'tỉ lệ chia sẻ', dps: 'sát thương/giây', healCut: 'giảm hồi máu (tỉ lệ)', revealTime: 'thời gian lộ diện (giây)',
  damage: 'sát thương', heal: 'hồi máu', maxStacks: 'tầng tối đa', perStack: 'mỗi tầng (tỉ lệ)', perBuff: 'mỗi hiệu ứng (tỉ lệ)',
  riverSpeed: 'tăng tốc dưới sông (tỉ lệ)', tick: 'nhịp (giây)', pull: 'lực hút', chance: 'xác suất (0.1 = 10%)', stun: 'choáng (giây)',
  healRadius: 'bán kính hồi (ô)', kind: 'loại (1 = trói, 2 = choáng)', meleeRange: 'tầm cận chiến (ô)', meleeDamage: 'công cận chiến (tỉ lệ)',
  distance: 'khoảng cách (ô)', shield: 'khiên', spiritTime: 'thời gian hồn (giây)', slow: 'làm chậm (tỉ lệ)', ramp: 'tăng sát thương mỗi nhịp (tỉ lệ)',
  atk: 'tăng công (tỉ lệ)', move: 'tăng tốc chạy (tỉ lệ)',
};

const TARGET: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', tower: 'Đền' };
const MOVE: Record<string, string> = { ground: 'Mặt đất', air: 'Bay', water: 'Dưới nước', burrow: 'Đào đất', none: 'Đứng yên' };
const SHAPE: Record<string, string> = { single: 'Đơn mục tiêu', splash: 'Lan', cone: 'Hình quạt', self: 'Quanh bản thân', none: 'Không đánh' };
const RARITY = ['N', 'R', 'SR', 'SSR', 'SP'];
const byRarity = (a: CardDef, b: CardDef) => RARITY.indexOf(a.rarity) - RARITY.indexOf(b.rarity) || a.cost - b.cost;

// ---------------------------------------------------------------- unit sheets (Thức thần, Đại linh)
export interface UnitRow { def: CardDef; member?: CardDef; scale: number }
const st = (r: UnitRow) => unitStatsAt(r.member ?? r.def, 1, r.scale);
const ed = (header: string, width: number, key: keyof UnitStats, o: Partial<Col<UnitRow>> = {}): Col<UnitRow> =>
  ({ header, width, kind: 'edit', get: (r) => (st(r)[key] as number) ?? 0, min: 0, ...o });

export function unitCols(type: 'shikigami' | 'totem'): (Col<UnitRow> & { unitKey?: keyof UnitStats; cardKey?: 'cost' | 'short' | 'description' })[] {
  return [
    { header: 'Mã thẻ', width: 12, kind: 'key', get: (r) => r.member ? `${r.def.id}/${r.member.id}` : r.def.id },
    { header: 'Tên', width: 22, kind: 'calc', get: (r) => r.def.name + (r.member ? ` – ${r.member.name}` : '') },
    { header: 'Độ hiếm', width: 8, kind: 'calc', get: (r) => r.def.rarity },
    { header: 'Quỷ hỏa', width: 8, kind: 'edit', get: (r) => r.def.cost, int: true, min: 1, max: 10, cardKey: 'cost' },
    { ...ed('Số lượng', 8, 'count', { int: true, min: 1, max: 20 }), unitKey: 'count' },
    { ...ed('Máu', 9, 'hp', { int: true, min: 1 }), unitKey: 'hp' },
    { ...ed('Công', 9, 'damage', { int: true }), unitKey: 'damage' },
    { ...ed('Tốc đánh (giây/đòn)', 11, 'hitSpeed', { min: 0.05 }), unitKey: 'hitSpeed' },
    { ...ed('Chờ đánh đầu (giây)', 11, 'firstHitDelay'), unitKey: 'firstHitDelay' },
    { ...ed('Tầm đánh (ô)', 10, 'range'), unitKey: 'range' },
    { ...ed('Phạm vi đánh lan (ô)', 11, 'aoeRadius'), unitKey: 'aoeRadius' },
    ...(type === 'shikigami' ? [{ ...ed('Tốc chạy (ô/giây)', 10, 'speed', { max: 5 }), unitKey: 'speed' as const }] : []),
    ...(type === 'shikigami' ? [{ ...ed('Tầm nhìn (ô, 99 = thấy hết)', 10, 'sight', { max: 99 }), unitKey: 'sight' as const }] : []),
    { ...ed('Tốc độ đạn (ô/giây, 0 = đánh ngay)', 12, 'projectileSpeed'), unitKey: 'projectileSpeed' },
    { ...ed('Hệ số đánh công trình', 11, 'buildingMul', { get: (r) => st(r).buildingMul ?? 1 }), unitKey: 'buildingMul' },
    ...(type === 'totem' ? [{ ...ed('Tồn tại (giây)', 10, 'lifetime', { min: 1 }), unitKey: 'lifetime' as const }] : []),
    { ...ed('Chờ triệu hồi (giây)', 10, 'deployTime'), unitKey: 'deployTime' },
    { ...ed('Bán kính va chạm (ô)', 10, 'radius', { min: 0.1, max: 3 }), unitKey: 'radius' },
    { header: 'DPS (tự tính)', width: 9, kind: 'calc', get: (r) => { const s = st(r); return s.hitSpeed ? Math.round(s.damage / s.hitSpeed) : 0; } },
    { header: 'Cấp khởi đầu (tự tính)', width: 9, kind: 'calc', get: (r) => startLevel(r.def.rarity) },
    { header: 'Máu ở cấp khởi đầu (tự tính)', width: 11, kind: 'calc', get: (r) => unitStatsAt(r.member ?? r.def, startLevel(r.def.rarity), r.scale).hp },
    { header: 'Công ở cấp khởi đầu (tự tính)', width: 11, kind: 'calc', get: (r) => unitStatsAt(r.member ?? r.def, startLevel(r.def.rarity), r.scale).damage },
    { header: `Máu cấp ${LEVELS.max} (tự tính)`, width: 10, kind: 'calc', get: (r) => unitStatsAt(r.member ?? r.def, LEVELS.max, r.scale).hp },
    { header: `Công cấp ${LEVELS.max} (tự tính)`, width: 10, kind: 'calc', get: (r) => unitStatsAt(r.member ?? r.def, LEVELS.max, r.scale).damage },
    { header: 'Kiểu đánh', width: 14, kind: 'calc', get: (r) => SHAPE[st(r).attackShape] },
    { header: 'Di chuyển', width: 11, kind: 'calc', get: (r) => MOVE[st(r).movement] },
    { header: 'Mục tiêu', width: 22, kind: 'calc', get: (r) => st(r).targets.length >= 3 ? 'Tất cả đơn vị' : st(r).targets.map((t) => TARGET[t]).join(', ') },
    { header: 'Vùng mục tiêu', width: 12, kind: 'calc', get: (r) => st(r).targetLayers.includes('air') ? 'Đất + Không' : 'Mặt đất' },
    { header: 'Kỹ năng (sửa ở sheet Tham số kỹ năng)', width: 34, kind: 'calc', get: (r) => r.def.skills.map((s) => SKILL_NAME[s.id] ?? s.id).join(', ') || '-' },
    { header: 'Tóm tắt', width: 36, kind: 'edit', text: true, get: (r) => r.def.short, cardKey: 'short' },
    { header: 'Mô tả đầy đủ', width: 60, kind: 'edit', text: true, get: (r) => r.def.description, cardKey: 'description' },
    { header: 'Mô tả hiển thị cấp 1 (tự tính, chỉ đọc)', width: 60, kind: 'calc', get: (r) => describeAt('def' in (r as any) ? (r as any).def : (r as any), 1) },
  ];
}
export function unitRows(type: 'shikigami' | 'totem'): UnitRow[] {
  const rows: UnitRow[] = [];
  for (const d of CARDS.filter((c) => c.type === type).sort(byRarity)) {
    if (d.spawn) for (const s of d.spawn) rows.push({ def: d, member: getCard(s.unit), scale: s.scale });
    else rows.push({ def: d, scale: 1 });
  }
  return rows;
}

// ---------------------------------------------------------------- spells
export function spellCols(): (Col<CardDef> & { spellKey?: string; cardKey?: 'cost' | 'short' | 'description' })[] {
  const e = (header: string, width: number, key: string, o: Partial<Col<CardDef>> = {}) =>
    ({ header, width, kind: 'edit' as Kind, get: (d: CardDef) => (d.spell as any)[key] as number, min: 0, spellKey: key, ...o });
  return [
    { header: 'Mã thẻ', width: 12, kind: 'key', get: (d) => d.id },
    { header: 'Tên', width: 22, kind: 'calc', get: (d) => d.name },
    { header: 'Độ hiếm', width: 8, kind: 'calc', get: (d) => d.rarity },
    { header: 'Quỷ hỏa', width: 8, kind: 'edit', get: (d) => d.cost, int: true, min: 1, max: 10, cardKey: 'cost' },
    e('Sát thương', 10, 'damage', { int: true }),
    e('Sát thương công trình', 12, 'towerDamage', { int: true }),
    e('Bán kính (ô)', 9, 'radius', { min: 0.1 }),
    e('Thời gian hiệu lực (giây, 0 = tức thì)', 12, 'duration'),
    e('Tốc độ bay (ô/giây, 0 = tức thì)', 12, 'projectileSpeed'),
    { header: `Sát thương cấp ${LEVELS.max} (tự tính)`, width: 11, kind: 'calc', get: (d) => d.spell!.damage ? spellDamageAt(d, LEVELS.max).damage : '-' },
    { header: 'Tóm tắt', width: 36, kind: 'edit', text: true, get: (d) => d.short, cardKey: 'short' },
    { header: 'Mô tả đầy đủ', width: 60, kind: 'edit', text: true, get: (d) => d.description, cardKey: 'description' },
    { header: 'Mô tả hiển thị cấp 1 (tự tính, chỉ đọc)', width: 60, kind: 'calc', get: (r) => describeAt('def' in (r as any) ? (r as any).def : (r as any), 1) },
  ];
}
export const spellRows = () => CARDS.filter((c) => c.type === 'spell').sort(byRarity);

// ---------------------------------------------------------------- skill & spell parameters
export interface ParamRow { def: CardDef; skill: string; key: string; value: number }
export function paramRows(): ParamRow[] {
  const rows: ParamRow[] = [];
  for (const d of [...CARDS].sort(byRarity)) {
    for (const s of d.skills) for (const [k, v] of Object.entries(s.params)) rows.push({ def: d, skill: s.id, key: k, value: v });
    if (d.spell) for (const [k, v] of Object.entries(d.spell.params)) rows.push({ def: d, skill: '_spell', key: k, value: v });
  }
  return rows;
}
export const paramCols = (): Col<ParamRow>[] => [
  { header: 'Mã thẻ', width: 12, kind: 'key', get: (r) => r.def.id },
  { header: 'Thẻ', width: 22, kind: 'calc', get: (r) => r.def.name },
  { header: 'Mã kỹ năng', width: 16, kind: 'key', get: (r) => r.skill },
  { header: 'Kỹ năng', width: 28, kind: 'calc', get: (r) => r.skill === '_spell' ? 'Hiệu ứng phép' : SKILL_NAME[r.skill] ?? r.skill },
  { header: 'Mã tham số', width: 13, kind: 'key', get: (r) => r.key },
  { header: 'Ý nghĩa', width: 34, kind: 'calc', get: (r) => PARAM_NAME[r.key] ?? r.key },
  { header: 'Giá trị', width: 10, kind: 'edit', get: (r) => r.value, min: 0 },
];

// ---------------------------------------------------------------- towers, levels, rules
export const TOWER_KEYS = ['hp', 'damage', 'hitSpeed', 'firstHitDelay', 'range', 'radius', 'hitRadius', 'projectileSpeed'] as const;
export const towerCols = (): Col<'guard' | 'king'>[] => [
  { header: 'Mã', width: 8, kind: 'key', get: (k) => k },
  { header: 'Loại', width: 14, kind: 'calc', get: (k) => (k === 'king' ? 'Đền chính' : 'Đền hộ vệ') },
  { header: 'Máu', width: 9, kind: 'edit', get: (k) => TOWERS[k].hp, int: true, min: 1 },
  { header: 'Công', width: 9, kind: 'edit', get: (k) => TOWERS[k].damage, int: true, min: 0 },
  { header: 'Tốc đánh (giây/đòn)', width: 11, kind: 'edit', get: (k) => TOWERS[k].hitSpeed, min: 0.05 },
  { header: 'Chờ đánh đầu (giây)', width: 11, kind: 'edit', get: (k) => TOWERS[k].firstHitDelay, min: 0 },
  { header: 'Tầm đánh (ô)', width: 10, kind: 'edit', get: (k) => TOWERS[k].range, min: 0 },
  { header: 'Bán kính thân (ô, chặn quân)', width: 13, kind: 'edit', get: (k) => TOWERS[k].radius, min: 0.3 },
  { header: 'Bán kính bị đánh (ô)', width: 12, kind: 'edit', get: (k) => TOWERS[k].hitRadius, min: 0.3 },
  { header: 'Tốc độ đạn (ô/giây)', width: 11, kind: 'edit', get: (k) => TOWERS[k].projectileSpeed, min: 1 },
];
// Row i = upgrade step i+1. Copies are counted per step from the card's starting level (rarer = fewer steps);
// gold is per absolute level (row i = from level i+1 to i+2, same for all rarities).
const RAR4 = ['N', 'R', 'SR', 'SSR'];
export const levelCols = (): Col<number>[] => [
  { header: 'Bậc', width: 6, kind: 'key', get: (i) => i + 1 },
  { header: 'Thẻ cần cho lần nâng thứ (Bậc)', width: 14, kind: 'edit', get: (i) => LEVELS.copies[i], int: true, min: 1 },
  { header: 'Lần nâng này theo độ hiếm (tự tính)', width: 34, kind: 'calc', get: (i) => RAR4.map((r) => {
    const a = (LEVELS.start[r] ?? 1) + i;
    return a < LEVELS.max ? `${r} ${a}→${a + 1}` : null;
  }).filter(Boolean).join(', ') || '-' },
  { header: 'Vàng để lên từ cấp (Bậc) lên cấp (Bậc + 1)', width: 16, kind: 'edit', get: (i) => LEVELS.gold[i], int: true, min: 0 },
  { header: 'Máu/Công ở cấp (Bậc + 1) so với cấp 1 (tự tính)', width: 16, kind: 'calc', get: (i) => `x${(1 + LEVELS.perLevel * (i + 1)).toFixed(2)}` },
];
export interface RuleRow { key: string; label: string; get: () => Val; group?: 'match' | 'rewards' | 'levels'; int?: boolean; min?: number }
export const ruleRows = (): RuleRow[] => [
  { key: 'duration', group: 'match', label: 'Thời gian trận (giây)', get: () => MATCH.duration, int: true, min: 30 },
  { key: 'overtime', group: 'match', label: 'Hiệp phụ (giây)', get: () => MATCH.overtime, int: true, min: 0 },
  { key: 'doubleElixirAt', group: 'match', label: 'Nhân đôi Quỷ hỏa khi còn (giây)', get: () => MATCH.doubleElixirAt, int: true, min: 0 },
  { key: 'startElixir', group: 'match', label: 'Quỷ hỏa khởi đầu', get: () => MATCH.startElixir, min: 0 },
  { key: 'maxElixir', group: 'match', label: 'Quỷ hỏa tối đa', get: () => MATCH.maxElixir, int: true, min: 1 },
  { key: 'elixirInterval', group: 'match', label: '+1 Quỷ hỏa mỗi (giây)', get: () => MATCH.elixirInterval, min: 0.2 },
  { key: 'perLevel', group: 'levels', label: 'Máu/Công tăng mỗi cấp (0.08 = 8%)', get: () => LEVELS.perLevel, min: 0 },
  ...['N', 'R', 'SR', 'SSR'].map((r): RuleRow => ({ key: `start_${r}`, group: 'levels', label: `Cấp khởi đầu của thẻ ${r}`, get: () => LEVELS.start[r], int: true, min: 1 })),
  { key: '_max', label: 'Cấp tối đa — chỉ xem', get: () => LEVELS.max },
  { key: '_tower', label: 'Cấp đền — chỉ xem', get: () => 'Bằng cấp trung bình của bộ bài bên đó; máu/công đền tăng theo perLevel như thẻ' },
  { key: 'winGold', group: 'rewards', label: 'Thắng: vàng', get: () => REWARDS.winGold, int: true, min: 0 },
  { key: 'winCopies', group: 'rewards', label: 'Thắng: số thẻ', get: () => REWARDS.winCopies, int: true, min: 0 },
  { key: 'loseGold', group: 'rewards', label: 'Thua: vàng', get: () => REWARDS.loseGold, int: true, min: 0 },
  { key: 'loseCopies', group: 'rewards', label: 'Thua: số thẻ', get: () => REWARDS.loseCopies, int: true, min: 0 },
  { key: 'drawGold', group: 'rewards', label: 'Hòa: vàng', get: () => REWARDS.drawGold, int: true, min: 0 },
  { key: 'drawCopies', group: 'rewards', label: 'Hòa: số thẻ', get: () => REWARDS.drawCopies, int: true, min: 0 },
  { key: 'startGold', group: 'rewards', label: 'Vàng khởi đầu (người chơi mới)', get: () => REWARDS.startGold, int: true, min: 0 },
  { key: '_arena', label: 'Sân (rộng x dài, ô) — chỉ xem', get: () => `${ARENA.width} x ${ARENA.height}` },
  { key: '_forest', label: 'Rừng — chỉ xem', get: () => 'Dải 2 ô mỗi bờ; thức thần đi bộ trong rừng chỉ bị nhắm từ ≤3 ô (Hắc Báo và quân trong rừng vẫn thấy)' },
];
export const ruleCols = (): Col<RuleRow>[] => [
  { header: 'Mã', width: 16, kind: 'key', get: (r) => r.key },
  { header: 'Thông số', width: 38, kind: 'calc', get: (r) => r.label },
  { header: 'Giá trị', width: 16, kind: 'edit', get: (r) => r.get() },
];

// ---------------------------------------------------------------- chests & starter cards
export const chestCols = (): (Col<ChestKind> & { field?: string })[] => [
  { header: 'Mã', width: 10, kind: 'key', get: (k) => k },
  { header: 'Rương', width: 18, kind: 'calc', get: (k) => CHESTS[k].name },
  { header: 'Số thẻ', width: 9, kind: 'edit', get: (k) => CHESTS[k].cards, int: true, min: 1, max: 2000, field: 'cards' },
  { header: 'Vàng', width: 9, kind: 'edit', get: (k) => CHESTS[k].gold, int: true, min: 0, field: 'gold' },
  { header: 'Tỉ lệ N (0.7 = 70%)', width: 11, kind: 'edit', get: (k) => CHESTS[k].odds.N, min: 0, max: 1, field: 'N' },
  { header: 'Tỉ lệ R', width: 9, kind: 'edit', get: (k) => CHESTS[k].odds.R, min: 0, max: 1, field: 'R' },
  { header: 'Tỉ lệ SR', width: 9, kind: 'edit', get: (k) => CHESTS[k].odds.SR, min: 0, max: 1, field: 'SR' },
  { header: 'Tỉ lệ SSR', width: 9, kind: 'edit', get: (k) => CHESTS[k].odds.SSR, min: 0, max: 1, field: 'SSR' },
  { header: 'Tổng tỉ lệ (phải = 1)', width: 11, kind: 'calc', get: (k) => Math.round((CHESTS[k].odds.N + CHESTS[k].odds.R + CHESTS[k].odds.SR + CHESTS[k].odds.SSR) * 1000) / 1000 },
];
export const chestRows = () => CHEST_KINDS.slice();
export const starterCols = (): Col<CardDef>[] => [
  { header: 'Mã thẻ', width: 12, kind: 'key', get: (d) => d.id },
  { header: 'Tên', width: 24, kind: 'calc', get: (d) => d.name },
  { header: 'Độ hiếm', width: 8, kind: 'calc', get: (d) => d.rarity },
  { header: 'Loại', width: 11, kind: 'calc', get: (d) => TYPE_NAME[d.type] },
  { header: 'Quỷ hỏa', width: 8, kind: 'calc', get: (d) => d.cost },
  { header: 'Thẻ khởi đầu (1 = có, 0 = không)', width: 14, kind: 'edit', get: (d) => (STARTER.cards.includes(d.id) ? 1 : 0), int: true, min: 0, max: 1 },
];
const TYPE_NAME: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật' };
export const starterRows = () => [...CARDS].sort(byRarity);

export const SHEETS = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật', params: 'Tham số kỹ năng', towers: 'Đền', levels: 'Cấp & nâng cấp', rules: 'Luật trận', chests: 'Rương', starter: 'Thẻ khởi đầu', help: 'Hướng dẫn' };
