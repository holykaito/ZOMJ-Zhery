// Load the edited balance workbook back into the game:
//   npm run import-cards                 (reads data/ZOMJ_Cards.xlsx)
//   npm run import-cards -- path.xlsx    (another file)   add --dry to only list the changes
// Green (edit) columns are compared with the current game values; differences are merged into
// src/data/balance.json, which cards.ts / config.ts apply over their defaults.
import { readXlsx, type Grid, type Cell } from './xlsxRead';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LEVELS, STARTER, CHESTS, CHEST_KINDS } from '../src/data/config';
import type { Balance } from '../src/data/balance';
import {
  SHEETS, unitCols, unitRows, spellCols, spellRows, paramCols, paramRows, towerCols, levelCols, ruleCols, ruleRows,
  chestCols, chestRows, starterCols, starterRows, TOWER_KEYS, type Col, type Val, type UnitRow, type ParamRow, type RuleRow,
} from './cardSheet';

const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const FILE = resolve(args.find((a) => !a.startsWith('--')) ?? 'data/ZOMJ_Cards.xlsx');
const BAL_PATH = resolve('src/data/balance.json');

const bal: Balance = JSON.parse(readFileSync(BAL_PATH, 'utf8'));
const errors: string[] = [];
const changes: string[] = [];
const warnings: string[] = [];

const card = (id: string) => ((bal.cards ??= {})[id] ??= {});

const at = (row: Cell[] | undefined, i: number): Val | null => {
  const v = row?.[i];
  return v === undefined || v === null || (typeof v === 'string' && !v.trim()) ? null : v;
};

function parse<R>(col: Col<R>, raw: Val, where: string): Val | undefined {
  if (col.text) {
    const s = String(raw).trim();
    if (!s) { errors.push(`${where}: không được để trống`); return; }
    return s;
  }
  const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
  if (!Number.isFinite(n)) { errors.push(`${where}: "${raw}" không phải số`); return; }
  if (col.int && !Number.isInteger(n)) { errors.push(`${where}: ${n} phải là số nguyên`); return; }
  if (col.min !== undefined && n < col.min) { errors.push(`${where}: ${n} nhỏ hơn tối thiểu ${col.min}`); return; }
  if (col.max !== undefined && n > col.max) { errors.push(`${where}: ${n} lớn hơn tối đa ${col.max}`); return; }
  return Math.round(n * 1e6) / 1e6;
}

const same = (a: Val, b: Val) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-6 : String(a).trim() === String(b).trim());

/**
 * Generic sheet reader. keyOf identifies a game row by the sheet's key columns; apply writes one edited value.
 * skip(row, col) marks edit cells that are view-only for that row (they are ignored).
 */
function readSheet<R>(wb: Map<string, Grid>, name: string, cols: Col<R>[], rows: R[], keyOf: (r: R) => string,
  apply: (r: R, c: Col<R>, v: Val) => void, skip?: (r: R, c: Col<R>) => boolean) {
  const ws = wb.get(name);
  if (!ws) { warnings.push(`Không thấy sheet "${name}", bỏ qua.`); return; }
  const pos = new Map<string, number>();
  (ws[0] ?? []).forEach((c, i) => c !== null && c !== undefined && pos.set(String(c).trim(), i));
  const keyCols = cols.filter((c) => c.kind === 'key');
  for (const k of keyCols) if (!pos.has(k.header)) { errors.push(`Sheet "${name}": mất cột mã "${k.header}"`); return; }
  for (const c of cols) if (c.kind === 'edit' && !pos.has(c.header)) warnings.push(`Sheet "${name}": không thấy cột "${c.header}", giữ nguyên.`);

  const byKey = new Map(rows.map((r) => [keyOf(r), r]));
  const seen = new Set<string>();
  ws.forEach((row, r0) => {
    const ri = r0 + 1;
    if (ri === 1 || !row) return;
    const key = keyCols.map((k) => String(at(row, pos.get(k.header)!) ?? '').trim()).join('|');
    if (key.replace(/\|/g, '') === '') return;
    if (!byKey.has(key)) { warnings.push(`Sheet "${name}" dòng ${ri}: mã "${key.replace(/\|/g, ' / ')}" không có trong game, bỏ qua.`); return; }
    const r = byKey.get(key)!;
    seen.add(key);
    for (const c of cols) {
      if (c.kind !== 'edit' || !pos.has(c.header) || skip?.(r, c)) continue;
      const raw = at(row, pos.get(c.header)!);
      const where = `Sheet "${name}" dòng ${ri} (${key.replace(/\|/g, ' / ')}), cột "${c.header}"`;
      if (raw === null) { warnings.push(`${where}: ô trống, giữ nguyên.`); continue; }
      const v = parse(c, raw, where);
      if (v === undefined) continue;
      const old = c.get(r);
      if (same(v, old)) continue;
      apply(r, c, v);
      changes.push(`${name} · ${key.replace(/\|/g, ' / ')} · ${c.header}: ${old} → ${v}`);
    }
  });
  const missing = [...byKey.keys()].filter((k) => !seen.has(k));
  if (missing.length) warnings.push(`Sheet "${name}": thiếu ${missing.length} dòng (${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '...' : ''}), giữ nguyên.`);
}

const wb = await readXlsx(FILE);

// Units
for (const type of ['shikigami', 'totem'] as const) {
  const cols = unitCols(type);
  readSheet<UnitRow>(wb, SHEETS[type], cols, unitRows(type),
    (r) => (r.member ? `${r.def.id}/${r.member.id}` : r.def.id),
    (r, c, v) => {
      const cc = c as (typeof cols)[number];
      const o = card(r.def.id);
      if (cc.cardKey) (o as any)[cc.cardKey] = v;
      else if (cc.unitKey) (o.unit ??= {})[cc.unitKey] = v as number;
    },
    (r, c) => !!r.member && !((c as any).cardKey && r.def.spawn![0].unit === r.member.id));
}
// Spells
{
  const cols = spellCols();
  readSheet(wb, SHEETS.spell, cols, spellRows(), (d) => d.id, (d, c, v) => {
    const cc = c as (typeof cols)[number];
    const o = card(d.id);
    if (cc.cardKey) (o as any)[cc.cardKey] = v;
    else if (cc.spellKey) (o.spell ??= {})[cc.spellKey] = v as number;
  });
}
// Skill / spell parameters
readSheet<ParamRow>(wb, SHEETS.params, paramCols(), paramRows(), (r) => `${r.def.id}|${r.skill}|${r.key}`, (r, _c, v) => {
  const o = card(r.def.id);
  if (r.skill === '_spell') (o.spellParams ??= {})[r.key] = v as number;
  else ((o.skills ??= {})[r.skill] ??= {})[r.key] = v as number;
});
// Towers: edit columns line up with TOWER_KEYS
{
  const cols = towerCols();
  const edits = cols.filter((c) => c.kind === 'edit');
  readSheet(wb, SHEETS.towers, cols, ['guard', 'king'] as ('guard' | 'king')[], (k) => k, (k, c, v) => {
    const key = TOWER_KEYS[edits.indexOf(c)];
    ((bal.towers ??= {} as any)[k] ??= {})[key] = v as number;
  });
}
// Level costs
{
  const cols = levelCols();
  readSheet(wb, SHEETS.levels, cols, Array.from({ length: LEVELS.max - 1 }, (_, i) => i), (i) => String(i + 1), (i, c, v) => {
    const key = c.header === cols[2].header ? 'copies' : 'gold';
    const lv = (bal.levels ??= {});
    const arr = (lv[key] ??= [...LEVELS[key]]);
    arr[i] = v as number;
  });
}
// Match rules
readSheet<RuleRow>(wb, SHEETS.rules, ruleCols().map((c) => c.kind === 'edit' ? { ...c, get: (r: RuleRow) => r.get() } : c),
  ruleRows(), (r) => r.key, (r, _c, v) => {
    if (r.key.startsWith('start_')) ((bal.levels ??= {}).start ??= {})[r.key.slice(6)] = v as number;
    else if (r.group === 'levels') (bal.levels ??= {}).perLevel = v as number;
    else if (r.group) ((bal as any)[r.group] ??= {})[r.key] = v as number;
  }, (r) => !r.group);
// Per-row rules for int/min on the shared "Giá trị" column
// (done after the fact: re-validate rule values against each row's own limits)
for (const r of ruleRows()) {
  if (!r.group) continue;
  const v = r.key.startsWith('start_') ? bal.levels?.start?.[r.key.slice(6)] : r.group === 'levels' ? bal.levels?.perLevel : (bal as any)[r.group]?.[r.key];
  if (r.key.startsWith('start_') && v !== undefined && v > LEVELS.max) errors.push(`Sheet "${SHEETS.rules}" (${r.key}): cấp khởi đầu ${v} lớn hơn cấp tối đa ${LEVELS.max}`);
  if (v === undefined) continue;
  if (r.int && !Number.isInteger(v)) errors.push(`Sheet "${SHEETS.rules}" (${r.key}): ${v} phải là số nguyên`);
  if (r.min !== undefined && v < r.min) errors.push(`Sheet "${SHEETS.rules}" (${r.key}): ${v} nhỏ hơn tối thiểu ${r.min}`);
}

// Chests
{
  const cols = chestCols();
  readSheet(wb, SHEETS.chests, cols, chestRows(), (k) => k, (k, c, v) => {
    const f = (c as (typeof cols)[number]).field!;
    const o = ((bal.chests ??= {})[k] ??= {});
    if (f === 'cards' || f === 'gold') o[f] = v as number;
    else (o.odds ??= {})[f] = v as number;
  });
  for (const k of CHEST_KINDS) {
    const odds = { ...CHESTS[k].odds, ...(bal.chests?.[k]?.odds ?? {}) };
    const sum = odds.N + odds.R + odds.SR + odds.SSR;
    if (Math.abs(sum - 1) > 0.001) errors.push(`Sheet "${SHEETS.chests}" (${k}): tổng tỉ lệ là ${Math.round(sum * 1000) / 1000}, phải bằng 1`);
  }
}
// Starter cards
{
  const set = new Set(STARTER.cards);
  let touched = false;
  readSheet(wb, SHEETS.starter, starterCols(), starterRows(), (d) => d.id, (d, _c, v) => {
    touched = true;
    if (v === 1) set.add(d.id); else set.delete(d.id);
  });
  if (touched) {
    const miss = STARTER.deck.filter((id) => !set.has(id));
    if (miss.length) errors.push(`Sheet "${SHEETS.starter}": bộ bài khởi đầu cần các thẻ ${miss.join(', ')}, hãy để 1`);
    if (set.size < 10) errors.push(`Sheet "${SHEETS.starter}": cần ít nhất 10 thẻ khởi đầu (đang có ${set.size})`);
    bal.starter = [...set];
  }
}

for (const w of warnings) console.log(`⚠ ${w}`);
if (errors.length) {
  console.log(`\n✖ ${errors.length} lỗi, chưa ghi gì vào game:`);
  for (const e of errors) console.log(`  - ${e}`);
  process.exit(1);
}
if (!changes.length) {
  console.log('Không có thay đổi nào so với game hiện tại.');
  process.exit(0);
}
console.log(`\n${changes.length} thay đổi:`);
for (const c of changes) console.log(`  • ${c}`);
if (DRY) { console.log('\n(--dry: chưa ghi)'); process.exit(0); }
writeFileSync(BAL_PATH, JSON.stringify(bal, null, 2) + '\n');
console.log(`\nĐã ghi ${BAL_PATH}. Chạy "npm test" rồi build lại để thấy trong game.`);
