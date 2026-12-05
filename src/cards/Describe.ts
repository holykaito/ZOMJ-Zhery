// Card descriptions with level-scaled numbers. Fixed heals, shields and fixed damage in skills grow with the card
// level (same multiplier as HP / damage), so the numbers in the text are rewritten for the level being viewed.
import type { CardDef } from '../data/types';
import { levelMul } from './CardStats';

/** card id -> numbers in its description (level 1 values) that scale with the card level */
export const SCALED_NUMBERS: Record<string, number[]> = {};  // legacy hard-coded numbers; descriptions now use {skill.key} placeholders

const PH = /\{(\w+)\.(\w+)([%@]?)\}/g;
const fmt = (v: number) => String(Math.round(v * 100) / 100);
function paramOf(d: CardDef, sk: string, key: string): number | undefined {
  if (sk === '_spell') return d.spell ? (d.spell.params[key] ?? (d.spell as any)[key]) : undefined;
  return d.skills.find((s) => s.id === sk)?.params[key];
}

const numRe = (n: number) => new RegExp(`(?<![\\d.,/])${n}(?![\\d/%]|[.,]\\d|\\s?(?:ô|giây|lần|cầu|ấn|kẻ|quỷ))`, 'g');

/** Plain-text description for `level`. With `mark`, scaled numbers are wrapped in <b class="lvnum"> (input must then be escaped by the caller). */
export function describeAt(d: CardDef, level: number, esc: (s: string) => string = (s) => s, mark = false): string {
  let text = esc(d.description);
  const m = levelMul(level);
  const out: string[] = [];
  // live placeholders {skill.key}, {skill.key%} (x100), {skill.key@} (scales with level); values follow balance changes
  text = text.replace(PH, (x, sk: string, key: string, f: string) => {
    const v = paramOf(d, sk, key);
    if (v === undefined) return x;
    const s = f === '%' ? `${fmt(v * 100)}%` : (f === '@' ? String(Math.round(v * m)) : fmt(v));
    out.push(f === '@' && mark ? `<b class="lvnum">${s}</b>` : s);
    return `\u0001${out.length - 1}\u0002`;
  });
  const nums = SCALED_NUMBERS[d.id];
  if (!nums || level <= 1) {
    if (mark && nums) text = markOnly(text, nums);
    return text.replace(/\u0001(\d+)\u0002/g, (_x, i) => out[+i]);
  }
  for (const n of nums) text = text.replace(numRe(n), () => { out.push(String(Math.round(n * m))); return `\u0001${out.length - 1}\u0002`; });
  return text.replace(/\u0001(\d+)\u0002/g, (_x, i) => (mark ? `<b class="lvnum">${out[+i]}</b>` : out[+i]));
}
const markOnly = (text: string, nums: number[]) => nums.reduce((t, n) => t.replace(numRe(n), (x) => `<b class="lvnum">${x}</b>`), text);
