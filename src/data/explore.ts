// Thám hiểm (PvE): 4 chapters x 10 stages. Every stage has its own rule (combat/StageMods.ts), every chapter
// ends with a boss that has a mechanic no normal card has. Stage decks are built with a fixed seed, so a stage
// is always the same fight.
import { CARDS, getCard } from './cards';
import type { MatchRules } from '../combat/World';
import type { StageModRules } from '../combat/StageMods';
import type { ChestKind, Difficulty } from './config';
import { Rng } from '../core/rng';

export type Requirement =
  | { kind: 'minType'; type: 'spell' | 'totem' | 'shikigami'; n: number }
  | { kind: 'noRarity'; rarity: string }
  | { kind: 'mustCard'; id: string }
  | { kind: 'maxAvgCost'; v: number }
  /** every shikigami in the deck costs at most v quỷ hỏa */
  | { kind: 'maxShikiCost'; v: number };

export interface Stage {
  id: string;
  chapter: number;
  index: number;
  name: string;
  boss: boolean;
  /** absolute card / shrine level of every AI card */
  level: number;
  difficulty: Difficulty;
  aiDeck: string[];
  require?: Requirement;
  /** what makes this stage different (shown before the fight) */
  rule: string;
  /** match rules for this stage */
  rules: MatchRules;
  /** the third star: win within `fastSecs`, or (defend stages) keep the main shrine above 60% HP */
  star3: 'time' | 'kingHp';
  fastSecs: number;
  /** first-clear reward */
  chest: ChestKind;
  gold: number;
  /** boss name + card art shown on the stage button */
  bossName?: string;
  bossCard?: string;
}

export interface Chapter {
  id: number;
  name: string;
  theme: string;
  stages: Stage[];
}

/** star milestones (Toàn's design): stars -> chest, the same in every chapter */
export const STAR_MILESTONES: { stars: number; chest: ChestKind }[] = [
  { stars: 10, chest: 'silver' },
  { stars: 20, chest: 'silver' },
  { stars: 25, chest: 'gold' },
  { stars: 30, chest: 'diamond' },
];

type DeckKind = 'normal' | 'low' | 'ranged' | 'totems' | 'smart' | { fixed: string[] };
interface StageSpec {
  name: string;
  rule: string;
  deck?: DeckKind;
  rules?: Omit<MatchRules, 'mods'>;
  mods?: StageModRules;
  require?: Requirement;
  /** extra levels on top of the chapter curve */
  lv?: number;
  hard?: boolean;
  star3?: 'kingHp';
  /** only these rarities in the AI deck */
  rar?: string[];
}
interface ChapterSpec {
  name: string;
  theme: string;
  rarities: string[];
  levels: [number, number];
  stages: StageSpec[];
}

const LOW_SHIKI = ['xich', 'luc', 'kim', 'lam', 'nhom_thienta', 'toaphu', 'danglung', 'tanyeu', 'tieutycau', 'dongnam', 'dongnu', 'vannien', 'hodiep', 'giac'];
const CONTROL_1 = ['tuyetnu', 'thucmong', 'hoaphung', 'huynhthao', 'thuvo', 'binhdung', 'toaphu', 'sontho', 'troi', 'phatran'];
const CONTROL_4 = ['tuyetnu', 'thucmong', 'hoaphung', 'luongdien', 'tieuloc', 'daohoa', 'troi', 'minhdiep', 'phatran', 'thandieu'];
const TEAM_1 = ['binhdung', 'liemdu', 'thuvo', 'bachlang', 'thietthu', 'khuyenthan', 'bachhoaho', 'phuchu', 'troi', 'tatphong'];

const SPECS: ChapterSpec[] = [
  {
    name: 'Bình An Kinh', theme: 'Yêu khí xâm nhập kinh thành. Chương nhập môn: làm quen với các cơ chế chiến đấu cơ bản.',
    rarities: ['N', 'R'], levels: [1, 4],
    stages: [
      { name: 'Yêu khí xuất hiện', rule: 'Trận đấu cơ bản với thức thần cấp N.', rar: ['N'] },
      { name: 'Náo loạn phố đêm', rule: 'AI sử dụng nhiều thức thần chi phí thấp.', deck: 'low' },
      { name: 'Phòng thủ kinh thành', rule: 'Bảo vệ đền chính trong 90 giây.', rules: { duration: 90 }, mods: { defend: true, note: 'Giữ đền chính trong 90 giây!' }, star3: 'kingHp' },
      { name: 'Yêu hồ mê hoặc', rule: 'AI sử dụng thức thần có kỹ năng khống chế.', deck: { fixed: CONTROL_1 } },
      { name: 'Bách Quỷ Dạ Hành', rule: 'Đối mặt với nhiều đợt thức thần liên tiếp.', mods: { waves: { first: 18, every: 28, ids: ['xich', 'luc', 'kim', 'lam', 'tanyeu'], n: 4 }, note: 'Bách quỷ dạ hành: từng đợt yêu quỷ kéo đến!' } },
      { name: 'Ngôi đền bị nguyền', rule: 'AI có sẵn một Đại Linh trên sân.', mods: { startUnits: [{ id: 'bachhoaho', n: 1, perm: true, name: 'Đại Linh bị nguyền', y: 8 }], note: 'Một Đại Linh bị nguyền canh giữ phía địch.' } },
      { name: 'Linh lực hỗn loạn', rule: 'Tốc độ hồi quỷ hỏa tăng 50% cho cả hai phe.', rules: { elixirIntervalMul: 1 / 1.5 } },
      { name: 'Kết giới suy yếu', rule: 'Đền phòng thủ của người chơi chỉ có 50% HP ban đầu.', mods: { towerHp: [0.5, 1] } },
      { name: 'Đêm trước đại nạn', rule: 'AI sở hữu đội hình phối hợp hoàn chỉnh.', deck: { fixed: TEAM_1 }, hard: true, lv: 1 },
      { name: 'Bát Kỳ Đại Xà', rule: 'Trùm Bát Kỳ Đại Xà (kỹ năng của chính nó, xuất hiện 3 lần): triệu hồi Xà Ma, buff ATK, cường hóa tím.', mods: { boss: { kind: 'daxa', card: 'batky', name: 'Bát Kỳ Đại Xà', hp: 1.25, dmg: 0.75, at: 75 } } },
    ],
  },
  {
    name: 'Sông Hoang Xuyên', theme: 'Thủy vực nổi loạn. Tập trung vào cơ chế địa hình, hồi phục và kiểm soát đường đi.',
    rarities: ['R', 'SR'], levels: [3, 6],
    stages: [
      { name: 'Dòng sông bất ổn', rule: 'Thức thần di chuyển qua cầu bị giảm tốc.', mods: { bridgeSlow: 0.35, note: 'Dòng sông bất ổn: qua cầu bị chậm lại!' } },
      { name: 'Thủy yêu tập kích', rule: 'AI thiên về thức thần tầm xa.', deck: 'ranged', lv: -1 },
      { name: 'Thủy triều dâng', rule: 'Định kỳ xuất hiện vùng nước làm chậm thức thần.', mods: { tide: { every: 14, life: 9 } } },
      { name: 'Linh vật dưới đáy sông', rule: 'Đại Linh của AI được tăng thời gian tồn tại.', deck: 'totems', mods: { aiTotemLife: 1.8 }, lv: -1 },
      { name: 'Vượt dòng nước xiết', rule: 'Vị trí triển khai thức thần bị thu hẹp.', mods: { deployNarrow: true, note: 'Chỉ triển khai được ở giữa sân!' } },
      { name: 'Nguồn nước linh thiêng', rule: 'Thức thần đứng trong vùng nước thiêng được hồi HP.', mods: { holy: true, note: 'Đứng trong nước thiêng để hồi máu.' } },
      { name: 'Hai bờ đối nghịch', rule: 'Đường trái là đầm lầy làm chậm, đường phải có suối thiêng hồi máu.', mods: { lanes: true, note: 'Đường trái: đầm lầy. Đường phải: suối thiêng.' } },
      { name: 'Lời nguyền thủy vực', rule: 'Hiệu quả hồi máu của cả hai phe giảm 50%.', mods: { healMul: 0.5 } },
      { name: 'Cuồng triều', rule: 'AI triển khai thức thần với tốc độ cao trong 30 giây cuối.', mods: { aiRush: 30 }, hard: true, lv: -1 },
      { name: 'Hoang Xuyên Chi Chủ', rule: 'Trùm (xuất hiện 3 lần): định kỳ tạo sóng nước đẩy lùi thức thần trên một đường.', mods: { boss: { kind: 'xuyen', card: 'hoangxuyen', name: 'Hoang Xuyên Chi Chủ', hp: 1.5, dmg: 0.85, at: 70 } } },
    ],
  },
  {
    name: 'Đại Giang Sơn', theme: 'Lãnh địa của quỷ tộc. Giao tranh cường độ cao, thức thần cận chiến và phòng thủ trước đội hình áp đảo.',
    rarities: ['SR', 'SSR'], levels: [5, 9],
    stages: [
      { name: 'Tiến vào quỷ sơn', rule: 'Thức thần cận chiến của cả hai phe tăng 30% ATK.', mods: { meleeAtk: 0.3 } },
      { name: 'Quỷ tộc phục kích', rule: 'AI bắt đầu trận với hai thức thần trên sân.', mods: { startUnits: [{ id: 'thietthu', n: 1, x: 5, y: 10 }, { id: 'binhdung', n: 1, x: 13, y: 10 }] } },
      { name: 'Tửu khí cuồng loạn', rule: 'Thức thần dưới 50% HP đánh nhanh hơn 50%.', mods: { lowHpHaste: 0.5 } },
      { name: 'Quỷ binh bất tận', rule: 'Đền AI định kỳ triệu hồi quỷ binh.', mods: { summon: { first: 12, every: 18, id: 'xich', n: 1 } } },
      { name: 'Đấu trường quỷ tộc', rule: 'Chỉ được dùng thức thần từ 3 quỷ hỏa trở xuống.', require: { kind: 'maxShikiCost', v: 3 } },
      { name: 'Huyết chiến', rule: 'Thức thần đứng gần đồng đội bị hạ gục nhận thêm 25% sát thương trong 5 giây.', mods: { bloodBattle: true } },
      { name: 'Song quỷ xuất trận', rule: 'AI có hai thức thần tinh anh ngay từ đầu trận.', mods: { startUnits: [{ id: 'tymoc', n: 1, x: 5, y: 10, elite: 1.25, name: 'Tinh anh Tỳ Mộc' }, { id: 'bachvo', n: 1, x: 13, y: 10, elite: 1.25, name: 'Tinh anh Vô Thường' }] } },
      { name: 'Quỷ vương thức tỉnh', rule: 'Thức thần AI càng chiến đấu lâu càng mạnh.', mods: { grow: 0.02 }, lv: -1 },
      { name: 'Thành trì Đại Giang Sơn', rule: 'Đền phòng thủ AI có HP cao và được Đại Linh hỗ trợ.', mods: { towerHp: [1, 1.6], startUnits: [{ id: 'khongtuoc', n: 1, perm: true, name: 'Đại Linh hộ thành', y: 8 }] }, hard: true },
      { name: 'Tửu Thôn Đồng Tử', rule: 'Trùm (xuất hiện 3 lần): cuồng nộ khi HP xuống dưới 75%, 50%, 25%.', mods: { boss: { kind: 'tuu', card: 'tuuthon', name: 'Tửu Thôn Đồng Tử', hp: 1.5, dmg: 0.7, at: 65 } } },
    ],
  },
  {
    name: 'Thất Giác Sơn', theme: 'Mộng cảnh và linh giới. Chương khó nhất: hiệu ứng đặc biệt, khống chế và luật chơi bất thường.',
    rarities: ['SR', 'SSR'], levels: [8, 12],
    stages: [
      { name: 'Lạc vào mộng cảnh', rule: 'AI sử dụng đội hình thiên về khống chế.', deck: { fixed: CONTROL_4 } },
      { name: 'Tiếng gọi linh hồn', rule: 'Thức thần đầu tiên bị hạ gục của mỗi phe được hồi sinh một lần.', mods: { revive1: true } },
      { name: 'Kết giới Thất Giác', rule: 'Hai vùng kết giới: thức thần bên trong +30% ATK, nhận ít hơn 20% sát thương.', mods: { power: true, note: 'Đứng trong kết giới để mạnh hơn!' } },
      { name: 'Giấc mộng đảo chiều', rule: 'Chi phí thẻ trên tay thay đổi định kỳ ±1 quỷ hỏa.', mods: { costShuffle: 14 } },
      { name: 'Linh lực cạn kiệt', rule: 'Tốc độ hồi quỷ hỏa giảm 30%.', rules: { elixirIntervalMul: 1 / 0.7 } },
      { name: 'Luân hồi', rule: 'Thức thần bị hạ gục có 50% để lại một linh hồn yếu hơn.', mods: { reincarnate: 0.5 } },
      { name: 'Mộng ảnh', rule: 'AI định kỳ tạo bản sao của một thức thần đang chiến đấu.', mods: { mirage: 26 } },
      { name: 'Phong ấn linh giới', rule: 'Một ô thẻ trên tay bị phong ấn tạm thời theo chu kỳ.', mods: { seal: { every: 22, dur: 9 } } },
      { name: 'Thất Giác bí cảnh', rule: 'Kết hợp nhiều hiệu ứng của các màn trước.', mods: { power: true, revive1: true, costShuffle: 16, healMul: 0.6, bridgeSlow: 0.25, note: 'Bí cảnh: nhiều quy tắc cùng lúc!' }, hard: true },
      { name: 'Sơn Phong', rule: 'Trùm (xuất hiện 3 lần): di chuyển nhanh, sát thương lớn, định kỳ chuyển sang đường còn lại.', mods: { boss: { kind: 'phong', card: 'sonphong', name: 'Sơn Phong', hp: 2.4, dmg: 1.4, at: 60 } } },
    ],
  },
];

/**
 * Hard-stage decks follow the way strong Clash Royale decks are built: one win condition (siege / big damage),
 * a tank, a swarm card, an air unit, two ranged supports (at least one that hits air), a splash/support card,
 * a damage spell plus a cheap utility spell, and an average cost around 3.5 so the AI can keep cycling.
 */
function smartDeck(pool: string[], rng: Rng): string[] {
  const shuffle = (a: string[]) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  };
  const wide = [...pool, ...CARDS.filter((c) => !pool.includes(c.id) && ['R', 'SR'].includes(c.rarity)).map((c) => c.id)];
  const deck: string[] = [];
  let cost = 0;
  const take = (pred: (id: string) => boolean, cap: number) => {
    for (const src of [pool, wide]) {
      for (const id of shuffle(src)) {
        if (deck.includes(id) || !pred(id)) continue;
        const c = getCard(id).cost;
        if (cost + c > cap) continue;
        deck.push(id); cost += c;
        return true;
      }
    }
    return false;
  };
  const d = (id: string) => getCard(id);
  const role = (r: string) => (id: string) => d(id).type !== 'spell' && d(id).role.includes(r as never);
  const hitsAir = (id: string) => d(id).type !== 'spell' && !!d(id).unit?.targetLayers?.includes('air');
  const dmgSpell = (id: string) => d(id).type === 'spell' && (d(id).spell?.damage ?? 0) > 0;
  const cheapSpell = (id: string) => d(id).type === 'spell' && d(id).cost <= 3 && !dmgSpell(id);
  take(role('siege'), 6) || take((id) => d(id).type === 'shikigami' && d(id).cost >= 4 && role('dps')(id), 6); // win condition
  take(role('tank'), 8);
  take((id) => role('swarm')(id) && d(id).cost <= 5, 14);
  take((id) => d(id).type === 'shikigami' && d(id).unit?.movement === 'air', 18) || take(role('air'), 18);
  take((id) => role('ranged')(id) && hitsAir(id), 22);
  take(role('ranged'), 25);
  take(dmgSpell, 28) || take((id) => d(id).type === 'spell', 28);
  take(cheapSpell, 30) || take((id) => d(id).type === 'spell' && d(id).cost <= 3, 30);
  take((id) => role('support')(id) || role('building')(id), 33);
  take((id) => d(id).type === 'shikigami' && d(id).cost <= 3, 36);
  for (const id of shuffle(wide)) { if (deck.length >= 10) break; if (!deck.includes(id)) deck.push(id); }
  return deck.slice(0, 10);
}

function buildDeck(pool: string[], seed: number, kind: DeckKind): string[] {
  if (typeof kind === 'object') return kind.fixed.slice();
  const rng = new Rng(seed);
  if (kind === 'smart') return smartDeck(pool, rng);
  const shuffle = (a: string[]) => {
    const b = a.slice();
    for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
    return b;
  };
  const by = (t: string, f: (id: string) => boolean = () => true) => pool.filter((id) => getCard(id).type === t && f(id));
  let nTotem = rng.next() < 0.5 ? 1 : 2, nSpell = 3 - (nTotem - 1);
  let shiki = shuffle(by('shikigami'));
  let spells = shuffle(by('spell'));
  const totems = shuffle(by('totem'));
  if (kind === 'low') {
    nTotem = 0; nSpell = 2;
    shiki = shuffle(LOW_SHIKI.filter((id) => pool.includes(id) || getCard(id).rarity === 'N'));
    spells = shuffle(by('spell', (id) => getCard(id).cost <= 2));
  } else if (kind === 'ranged') {
    const r = by('shikigami', (id) => getCard(id).role.some((x) => x === 'ranged' || x === 'air'));
    shiki = [...shuffle(r), ...shuffle(by('shikigami', (id) => !r.includes(id)))];
    nTotem = 1; nSpell = 2;
  } else if (kind === 'totems') {
    nTotem = 3; nSpell = 2;
  }
  const deck: string[] = [...totems.slice(0, nTotem), ...spells.slice(0, nSpell)];
  for (const id of shiki) { if (deck.length >= 10) break; if (!deck.includes(id)) deck.push(id); }
  for (const id of shuffle(CARDS.map((c) => c.id))) { if (deck.length >= 10) break; if (!deck.includes(id)) deck.push(id); }
  return deck.slice(0, 10);
}

export const CHAPTERS: Chapter[] = SPECS.map((sp, ci) => {
  const n = sp.stages.length;
  const stages: Stage[] = sp.stages.map((s, si) => {
    const boss = si === n - 1;
    const t = si / (n - 1);
    const level = Math.min(12, Math.round(sp.levels[0] + (sp.levels[1] - sp.levels[0]) * t) + (s.lv ?? 0) + (boss ? 1 : 0));
    const pool = CARDS.filter((c) => (s.rar ?? sp.rarities).includes(c.rarity)).map((c) => c.id);
    const difficulty: Difficulty = ci === 0 && si < 3 ? 'easy' : boss || s.hard || ci >= 2 ? 'hard' : 'normal';
    const defend = !!s.mods?.defend;
    const mods: StageModRules = { ...(s.mods ?? {}), note: s.mods?.note ?? s.rule };
    return {
      id: `${ci + 1}-${si + 1}`, chapter: ci, index: si, name: s.name, boss, level, difficulty,
      aiDeck: buildDeck(pool, 1000 * (ci + 1) + si * 37, s.deck ?? (difficulty === 'hard' ? 'smart' : 'normal')),
      require: s.require,
      rule: s.rule,
      rules: { ...(s.rules ?? {}), mods },
      star3: defend || s.star3 ? 'kingHp' : 'time',
      fastSecs: boss ? 150 : 120,
      chest: boss ? (ci >= 2 ? 'gold' : 'silver') : si === 4 ? 'bronze' : 'wood',
      gold: 200 * (ci + 1) * (boss ? 3 : 1),
      bossName: boss ? s.name : undefined,
      bossCard: boss ? (CARDS.some((c) => c.id === mods.boss!.card) ? mods.boss!.card : 'daithiencau') : undefined,
    };
  });
  return { id: ci, name: sp.name, theme: sp.theme, stages };
});

export const ALL_STAGES = CHAPTERS.flatMap((c) => c.stages);
export const stageById = (id: string) => ALL_STAGES.find((s) => s.id === id);

export function requirementText(r: Requirement): string {
  switch (r.kind) {
    case 'minType': return `Ít nhất ${r.n} thẻ ${r.type === 'spell' ? 'Phép' : r.type === 'totem' ? 'Đại linh' : 'Thức thần'}`;
    case 'noRarity': return `Không dùng thẻ ${r.rarity}`;
    case 'mustCard': return `Phải có thẻ ${getCard(r.id).name}`;
    case 'maxAvgCost': return `Quỷ hỏa trung bình tối đa ${r.v}`;
    case 'maxShikiCost': return `Mọi thức thần trong bộ bài tối đa ${r.v} quỷ hỏa`;
  }
}

export function meetsRequirement(r: Requirement | undefined, deck: string[]): boolean {
  if (!r) return true;
  const defs = deck.map(getCard);
  switch (r.kind) {
    case 'minType': return defs.filter((d) => d.type === r.type).length >= r.n;
    case 'noRarity': return !defs.some((d) => d.rarity === r.rarity);
    case 'mustCard': return deck.includes(r.id);
    case 'maxAvgCost': return defs.reduce((s, d) => s + d.cost, 0) / defs.length <= r.v + 1e-9;
    case 'maxShikiCost': return !defs.some((d) => d.type === 'shikigami' && d.cost > r.v);
  }
}

export function starText(st: Stage): string[] {
  const m = Math.floor(st.fastSecs / 60), s = st.fastSecs % 60;
  return ['Chiến thắng', 'Không mất đền nào', st.star3 === 'kingHp' ? 'Đền chính còn trên 60% máu' : `Thắng trong ${m} phút${s ? ` ${s} giây` : ''}`];
}
