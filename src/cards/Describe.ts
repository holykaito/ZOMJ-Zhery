// Card descriptions with level-scaled numbers. Fixed heals, shields and fixed damage in skills grow with the card
// level (same multiplier as HP / damage), so the numbers in the text are rewritten for the level being viewed.
import type { CardDef } from '../data/types';
import { levelMul } from './CardStats';

/** card id -> numbers in its description (level 1 values) that scale with the card level */
export const SCALED_NUMBERS: Record<string, number[]> = {
  huynhthao: [30], bachhoaho: [45], daohoa: [120], haiphuong: [120, 60], luongdien: [135], hohoa: [30, 320], tieuhac: [80],
  luyenguc: [55], trutatien: [215, 68], tientri: [90], luutinh: [560, 170], thandieu: [120], lyngu: [90],
  trungsu: [80], anhhoa: [5], khieuca: [300], hoaphung: [160], dungsi: [90], dongnam: [150], nhatmuc: [260],
  hoadieu: [30, 60], hodiep: [140], truynguyet: [120], hongdiep: [120], thienco: [150], tieutung: [40],
};

const numRe = (n: number) => new RegExp(`(?<![\\d.,/])${n}(?![\\d/%]|[.,]\\d|\\s?(?:ô|giây|lần|cầu|ấn|kẻ|quỷ))`, 'g');

/** Plain-text description for `level`. With `mark`, scaled numbers are wrapped in <b class="lvnum"> (input must then be escaped by the caller). */
export function describeAt(d: CardDef, level: number, esc: (s: string) => string = (s) => s, mark = false): string {
  let text = esc(d.description);
  const nums = SCALED_NUMBERS[d.id];
  if (!nums || level <= 1) return mark && nums ? markOnly(text, nums) : text;
  const m = levelMul(level);
  // placeholders first so a scaled value is never rescaled by a later number
  const out: string[] = [];
  for (const n of nums) text = text.replace(numRe(n), () => { out.push(String(Math.round(n * m))); return `\u0001${out.length - 1}\u0002`; });
  return text.replace(/\u0001(\d+)\u0002/g, (_x, i) => (mark ? `<b class="lvnum">${out[+i]}</b>` : out[+i]));
}
const markOnly = (text: string, nums: number[]) => nums.reduce((t, n) => t.replace(numRe(n), (x) => `<b class="lvnum">${x}</b>`), text);
