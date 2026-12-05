// Write the editable balance workbook: npm run export-cards -> data/ZOMJ_Cards.xlsx
// Green columns can be edited and loaded back with `npm run import-cards`; gray columns are computed.
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { LEVELS } from '../src/data/config';
import {
  SHEETS, unitCols, unitRows, spellCols, spellRows, paramCols, paramRows, towerCols, levelCols, ruleCols, ruleRows,
  chestCols, chestRows, starterCols, starterRows, type Col, type Kind,
} from './cardSheet';

const OUT = resolve(process.argv[2] ?? 'data/ZOMJ_Cards.xlsx');
const HEAD: Record<Kind, string> = { key: 'FF2B2B3A', edit: 'FF2E7D32', calc: 'FF7A7A7A' };
const CELL: Record<Kind, string | null> = { key: 'FFE8E8EE', edit: 'FFFFF8D6', calc: null };
const LOCKED = 'FFF0F0F0';

const wb = new ExcelJS.Workbook();
wb.creator = 'ZOMJ Combat';
// Help sheet first so a fresh open explains the colors (filled in at the end).
const help = wb.addWorksheet(SHEETS.help);

/** readOnly(rowIndex, col) lets a sheet gray out edit cells that do not apply to a row. */
function sheet<R>(name: string, cols: Col<R>[], rows: R[], readOnly?: (r: R, c: Col<R>) => boolean) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, width: c.width }));
  for (const r of rows) ws.addRow(cols.map((c) => c.get(r)));
  const h = ws.getRow(1);
  h.height = 46;
  cols.forEach((c, i) => {
    const cell = h.getCell(i + 1);
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD[c.kind] } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    if (c.kind === 'edit') cell.note = 'Cột chỉnh được' + (c.int ? ', số nguyên' : '') +
      (c.min !== undefined ? `, tối thiểu ${c.min}` : '') + (c.max !== undefined ? `, tối đa ${c.max}` : '');
  });
  rows.forEach((r, ri) => {
    const row = ws.getRow(ri + 2);
    row.alignment = { vertical: 'top', wrapText: true };
    cols.forEach((c, i) => {
      const ro = c.kind === 'edit' && readOnly?.(r, c);
      const color = ro ? LOCKED : CELL[c.kind];
      const cell = row.getCell(i + 1);
      if (color) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
      if (ro) cell.font = { color: { argb: 'FF8A8A8A' }, italic: true };
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFCCCCCC' } } };
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

for (const type of ['shikigami', 'totem'] as const) {
  const cols = unitCols(type);
  // Group rows (e.g. Nhóm Thiên Tà – Xích) show the member's scaled stats: edit those on the member's own row.
  // The group's cost and texts are editable on its first member row only.
  sheet(SHEETS[type], cols, unitRows(type), (r, c) => {
    if (!r.member) return false;
    const first = r.def.spawn![0].unit === r.member.id;
    return !(first && (c as any).cardKey);
  });
}
sheet(SHEETS.spell, spellCols(), spellRows());
sheet(SHEETS.params, paramCols(), paramRows());
sheet(SHEETS.towers, towerCols(), ['guard', 'king'] as const);
sheet(SHEETS.levels, levelCols(), Array.from({ length: LEVELS.max - 1 }, (_, i) => i));
sheet(SHEETS.rules, ruleCols(), ruleRows(), (r) => r.key.startsWith('_'));
sheet(SHEETS.chests, chestCols(), chestRows());
sheet(SHEETS.starter, starterCols(), starterRows());

// ---------------------------------------------------------------- help sheet
help.getColumn(1).width = 110;
const lines: [string, ('title' | 'green' | 'gray' | 'key' | 'locked')?][] = [
  ['ZOMJ Combat – bảng cân bằng thẻ bài', 'title'],
  ['File này là nguồn chỉnh chỉ số của game. Sửa xong, lưu lại và gửi cho Claude (hoặc báo đã lưu trong thư mục game).'],
  ['Claude chạy "npm run import-cards" để nạp vào game: kiểm tra lỗi, ghi thay đổi vào src/data/balance.json, chạy test, build lại.'],
  [''],
  ['Ý nghĩa màu tiêu đề cột', 'title'],
  ['Xanh lá (ô nền vàng nhạt): CHỈNH ĐƯỢC. Đây là các cột game sẽ đọc lại.', 'green'],
  ['Xám: TỰ TÍNH hoặc chỉ để xem (DPS, chỉ số cấp 10, kiểu đánh, mục tiêu...). Sửa ở đây sẽ bị bỏ qua.', 'gray'],
  ['Đen: MÃ dùng để nhận diện dòng. Đừng sửa, đừng xóa hay thêm dòng.', 'key'],
  ['Ô xám nghiêng trong cột xanh: chỉ xem, ví dụ chỉ số từng con trong Nhóm Thiên Tà (sửa ở dòng gốc của con đó).', 'locked'],
  [''],
  ['Lưu ý', 'title'],
  ['• Chỉ số trong sheet Thức thần / Đại linh là chỉ số CẤP 1. Máu và công tăng theo cấp (xem sheet Luật trận, mục perLevel).'],
  ['• Cấp kiểu Clash Royale: thẻ hiếm hơn bắt đầu ở cấp cao hơn (Luật trận: start_N, start_R...). Sheet Cấp & nâng cấp: số thẻ cần tính theo lần nâng của thẻ đó, vàng tính theo cấp đang lên.'],
  ['• Tỉ lệ ghi dạng thập phân: 0.15 = 15%. Dấu thập phân dùng dấu chấm hoặc dấu phẩy đều được.'],
  ['• Đổi giá trị trong sheet Tham số kỹ năng để chỉnh sức mạnh kỹ năng (bán kính, thời gian, % ...). Muốn thêm kỹ năng mới thì nhắn Claude.'],
  ['• Có thể đổi thứ tự dòng, lọc, tô màu thêm; game nhận diện dòng theo cột Mã.'],
  ['• Tóm tắt / Mô tả đầy đủ là chữ hiện trong game, sửa thoải mái.'],
  ['• Sheet Rương: số thẻ, vàng và tỉ lệ ra từng độ hiếm của 5 loại rương. 4 tỉ lệ của một rương cộng lại phải bằng 1.'],
  ['• Sheet Thẻ khởi đầu: ghi 1 cho thẻ người chơi mới có sẵn, 0 cho thẻ phải mở từ rương. Cần ít nhất 10 thẻ, gồm cả 10 thẻ của bộ bài khởi đầu.'],
];
const STYLE: Record<string, string> = { green: HEAD.edit, gray: HEAD.calc, key: HEAD.key, locked: LOCKED };
lines.forEach(([text, kind], i) => {
  const cell = help.getCell(i + 1, 1);
  cell.value = text;
  cell.alignment = { wrapText: true, vertical: 'middle' };
  if (kind === 'title') cell.font = { bold: true, size: 13 };
  else if (kind && kind !== 'locked') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: STYLE[kind] } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  } else if (kind === 'locked') {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LOCKED } };
    cell.font = { italic: true, color: { argb: 'FF8A8A8A' } };
  }
});

mkdirSync(dirname(OUT), { recursive: true });
await wb.xlsx.writeFile(OUT);
console.log(`Đã xuất ${OUT}`);
