// Phúc Linh (run-only upgrades). Data only: the effect code reads `val` from here, so numbers can be tuned in one place.
import type { CardDef } from '../data/types';
import { cardRoles } from '../cards/Roles';
import { ENDLESS } from './config';
import type { Rng } from '../core/rng';

export type BRarity = 'common' | 'rare' | 'legend';
export interface BlessingDef {
  id: string;
  name: string;
  desc: string;
  rarity: BRarity;
  icon: string;
  /** effect size per stack (meaning depends on the blessing, see controller/modifiers) */
  val: number;
  /** one-shot effects do not stack and may be picked again */
  instant?: boolean;
  /** only offered when the deck can use it */
  need?: 'siege' | 'ranged' | 'spell' | 'totem' | 'cheap' | 'costly' | 'shiki' | 'guardDown';
}

const B = (id: string, name: string, rarity: BRarity, icon: string, val: number, desc: string, extra: Partial<BlessingDef> = {}): BlessingDef => ({ id, name, rarity, icon, val, desc, ...extra });

export const BLESSINGS: BlessingDef[] = [
  // thường
  B('linhkhi', 'Linh Khí', 'common', '🔥', 0.05, 'Tăng 5% tốc độ hồi Quỷ Hỏa.'),
  B('cuongcong', 'Cường Công', 'common', '⚔️', 0.08, 'Tăng 8% ATK Thức Thần.', { need: 'shiki' }),
  B('kiencot', 'Kiên Cốt', 'common', '🦴', 0.1, 'Tăng 10% HP tối đa Thức Thần.', { need: 'shiki' }),
  B('linhmoc', 'Linh Mộc', 'common', '🌿', 0.12, 'Tăng 12% hiệu quả hồi phục.'),
  B('hoden', 'Hộ Đền', 'common', '⛩️', 0.08, 'Giảm 8% sát thương công trình cố định nhận vào.'),
  B('tocchien', 'Tốc Chiến', 'common', '💨', 0.08, 'Tăng 8% tốc độ đánh Thức Thần.', { need: 'shiki' }),
  B('phapan', 'Pháp Ấn', 'common', '📜', 0.1, 'Tăng 10% giá trị hiệu ứng Phép Thuật.', { need: 'spell' }),
  B('chucphuc', 'Chúc Phúc', 'common', '🍀', 0.1, 'Hồi ngay 10% HP tối đa cho Đền Chính.', { instant: true }),
  B('phamon', 'Phá Môn', 'common', '🚪', 0.15, 'Tăng 15% sát thương lên Cổng Quỷ Môn.'),
  B('congthanh', 'Công Thành', 'common', '🏹', 0.1, 'Tăng 10% HP tối đa cho Thức Thần Công phá.', { need: 'siege' }),
  // hiếm
  B('trieulinh', 'Triệu Linh', 'rare', '✨', 1, 'Cứ mỗi 5 lần triển khai Thức Thần bằng thẻ, nhận lại 1 Quỷ Hỏa (mỗi cấp giảm 1 lần: 5, 4, 3).', { need: 'shiki' }),
  B('hoalinhan', 'Hỏa Linh Chi Ân', 'rare', '🕯️', 2, 'Tăng giới hạn Quỷ Hỏa thêm 2.'),
  B('batkhuat', 'Bất Khuất', 'rare', '🩸', 0.2, 'Thức Thần dưới 30% HP tăng 20% ATK.', { need: 'shiki' }),
  B('linhho', 'Linh Hộ', 'rare', '🛡️', 0.1, 'Thức Thần mới triệu hồi nhận khiên bằng 10% HP tối đa.', { need: 'shiki' }),
  B('dailinhtt', 'Đại Linh Thức Tỉnh', 'rare', '🗿', 0.2, 'Tăng 20% thời gian tồn tại của Đại Linh.', { need: 'totem' }),
  B('taithiet', 'Tái Thiết', 'rare', '🏯', 0.3, 'Khôi phục một Đền Phòng Thủ đã bị phá hủy với 30% HP tối đa.', { instant: true, need: 'guardDown' }),
  B('linhtien', 'Linh Tiễn', 'rare', '🎯', 0.15, 'Thức Thần tầm xa tăng 15% sát thương.', { need: 'ranged' }),
  B('dueam', 'Quỷ Hỏa Dư Âm', 'rare', '🔔', 1, 'Sau khi dùng Phép Thuật, thẻ Thức Thần kế tiếp giảm 1 cost (tối thiểu 1).', { need: 'spell' }),
  B('baclinh', 'Bách Linh', 'rare', '🐾', 0.2, 'Thức Thần có cost không quá 2 tăng 20% HP.', { need: 'cheap' }),
  B('tronglinh', 'Trọng Linh', 'rare', '🐘', 0.15, 'Thức Thần có cost từ 6 trở lên tăng 15% ATK.', { need: 'costly' }),
  B('doanmach', 'Đoạn Mạch', 'rare', '⛓️', 3, 'Tăng thời gian tái tạo Cổng Quỷ Môn thêm 3 giây (tối đa 14 giây).'),
  B('chandong', 'Chấn Động', 'rare', '💥', 1.5, 'Khi Thức Thần phá hủy công trình AI, gây sát thương diện rộng bằng 150% ATK cơ bản (mỗi Cổng một lần mỗi màn).', { need: 'shiki' }),
  B('phalinh', 'Phá Linh', 'rare', '🔱', 0.25, 'Tăng 25% sát thương lên Đại Linh AI và công trình phụ trợ Boss.'),
  // huyền thoại
  B('bachquy', 'Bách Quỷ', 'legend', '👹', 3, 'Đầu mỗi màn, triệu hồi miễn phí một Thức Thần ngẫu nhiên trong bộ bài có cost không quá 3.', { need: 'shiki' }),
  B('thienan', 'Thiên Ân', 'legend', '☀️', 0.15, 'Một lần duy nhất: chặn sát thương chí tử lên Đền Chính và hồi về 15% HP tối đa.'),
  B('votanhoa', 'Vô Tận Hỏa', 'legend', '♾️', 2, 'Mỗi 30 giây chiến đấu nhận thêm 2 Quỷ Hỏa.'),
  B('linhhonbk', 'Linh Hồn Bất Diệt', 'legend', '👻', 0.3, 'Thức Thần đầu tiên bị tiêu diệt mỗi màn được hồi sinh với 30% HP.', { need: 'shiki' }),
  B('amduong', 'Âm Dương Trận', 'legend', '☯️', 0.1, 'Đầu mỗi màn, các Đền nhận khiên bằng 10% HP tối đa.'),
  B('daiphap', 'Đại Pháp', 'legend', '🌀', 2, 'Sau mỗi 3 lần dùng Phép Thuật, lần kế tiếp giảm 2 cost (tối thiểu 1).', { need: 'spell' }),
  B('linhquan', 'Linh Quân', 'legend', '👥', 0.5, 'Lần đầu triển khai Thức Thần cost không quá 4 mỗi màn, có thêm một bản sao 50% HP và 50% ATK.', { need: 'shiki' }),
  B('tranthu', 'Trấn Thủ', 'legend', '🏰', 0.15, 'Khi một Đền Phòng Thủ bị phá hủy, Đền Chính nhận khiên 15% HP tối đa (mỗi vị trí một lần).'),
  B('tramvuong', 'Trảm Vương', 'legend', '🗡️', 1, 'Thức Thần chuyên đánh công trình có thể tấn công Tinh Anh và Boss khi không còn công trình ở gần.', { need: 'siege' }),
  B('phagioi', 'Phá Giới', 'legend', '🌌', 2, 'Lần đầu phá hủy Cổng Quỷ Môn mỗi màn: nhận 2 Quỷ Hỏa và hồi 3% HP tối đa cho Đền Chính.'),
  B('linhthanh', 'Linh Thành', 'legend', '🧿', 0.5, 'Đại Linh đầu tiên bạn triển khai mỗi màn tăng 50% HP và 30% thời gian tồn tại.', { need: 'totem' }),
];

export const BLESSING_MAP: Record<string, BlessingDef> = Object.fromEntries(BLESSINGS.map((b) => [b.id, b]));
export const maxStacks = (b: BlessingDef) => (b.instant ? Infinity : ENDLESS.stackCap[b.rarity]);
/** Đoạn Mạch tops out at 14 s of respawn time */
export const RARITY_LABEL: Record<BRarity, string> = { common: 'Thông thường', rare: 'Hiếm', legend: 'Huyền thoại' };

export interface BlessCtx {
  deck: CardDef[];
  stacks: Record<string, number>;
  guardDown: boolean;
}

function deckHas(c: BlessCtx, need: BlessingDef['need']) {
  const shiki = c.deck.filter((d) => d.type === 'shikigami');
  switch (need) {
    case 'siege': return shiki.some((d) => cardRoles(d).includes('siege'));
    case 'ranged': return shiki.some((d) => (d.unit?.range ?? 0) >= 3);
    case 'spell': return c.deck.some((d) => d.type === 'spell');
    case 'totem': return c.deck.some((d) => d.type === 'totem');
    case 'cheap': return shiki.some((d) => d.cost <= 2);
    case 'costly': return shiki.some((d) => d.cost >= 6);
    case 'shiki': return shiki.length > 0;
    case 'guardDown': return c.guardDown;
    default: return true;
  }
}

export function eligible(b: BlessingDef, c: BlessCtx) {
  const have = c.stacks[b.id] ?? 0;
  if (!b.instant && have >= maxStacks(b)) return false;
  if (b.id === 'doanmach' && have >= 2) return false; // 8 + 3*2 = 14 s cap
  if (b.id === 'hoalinhan' && 10 + (have + 1) * b.val > ENDLESS.maxElixirCap) return false;
  if (b.id === 'thienan' && have >= 1) return false;
  return deckHas(c, b.need);
}

/** Three different blessings: rarity rolled per slot (70 / 25 / 5), then a random eligible one of that rarity. */
export function rollBlessings(rng: Rng, c: BlessCtx, n = 3, exclude: string[] = []): BlessingDef[] {
  const out: BlessingDef[] = [];
  const all = BLESSINGS.filter((b) => eligible(b, c) && !exclude.includes(b.id));
  for (let i = 0; i < n; i++) {
    const left = all.filter((b) => !out.includes(b));
    if (!left.length) break;
    const odds = ENDLESS.rarityOdds;
    const r = rng.next();
    const want: BRarity = r < odds.common ? 'common' : r < odds.common + odds.rare ? 'rare' : 'legend';
    const order: BRarity[] = [want, 'common', 'rare', 'legend'];
    for (const rr of order) {
      const pool = left.filter((b) => b.rarity === rr);
      if (pool.length) { out.push(rng.pick(pool)); break; }
    }
  }
  return out;
}

/** Boss reward "Thiên Phúc": a legendary blessing not owned yet. */
export function rollLegend(rng: Rng, c: BlessCtx): BlessingDef | null {
  const pool = BLESSINGS.filter((b) => b.rarity === 'legend' && !(c.stacks[b.id] > 0) && eligible(b, c));
  return pool.length ? rng.pick(pool) : null;
}
