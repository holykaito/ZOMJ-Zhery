// Summary workbook of every card (read-only overview for design review): npx tsx scripts/summary-xlsx.ts out.xlsx
import ExcelJS from 'exceljs';
import { CARDS } from '../src/data/cards';
import { cardRoles, ROLE_BY_ID } from '../src/cards/Roles';

const TYPE: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật' };
const MOVE: Record<string, string> = { ground: 'Mặt đất', air: 'Bay', water: 'Dưới nước', burrow: 'Đào đất', none: 'Cố định' };
const out = process.argv[2] ?? 'ZOMJ_TongHop_The.xlsx';
const wb = new ExcelJS.Workbook();
const ws = wb.addWorksheet('Tổng hợp thẻ', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
ws.columns = [
  ['ID', 14], ['Tên thẻ', 24], ['Loại', 12], ['Độ hiếm', 8], ['Quỷ hỏa', 8], ['Vai trò', 30],
  ['Máu', 8], ['Công', 8], ['Tốc đánh (giây)', 10], ['Tầm đánh (ô)', 10], ['Phạm vi đánh (ô)', 11], ['Tốc chạy (ô/giây)', 11],
  ['Số lượng', 8], ['Tồn tại (giây)', 9], ['Di chuyển', 12], ['Sát thương phép', 10], ['Bán kính phép (ô)', 10], ['Hiệu lực phép (giây)', 10],
  ['Sát thương lên công trình', 11], ['Sát thương phép lên công trình', 11], ['Mục tiêu', 18], ['Vùng mục tiêu', 12], ['Dạng đánh', 10], ['Tốc độ đạn (ô/giây)', 10], ['Chờ đánh đầu (giây)', 10], ['Chờ triệu hồi (giây)', 10],
  ['Kỹ năng (mã)', 30], ['Mô tả ngắn', 44], ['Mô tả đầy đủ', 80],
].map(([header, width]) => ({ header: header as string, width: width as number }));
for (const c of CARDS) {
  const u = c.unit, sp = c.spell;
  ws.addRow([
    c.id, c.name, TYPE[c.type], c.rarity, c.cost, cardRoles(c).map((r) => ROLE_BY_ID[r].label).join(', '),
    u?.hp, u?.damage, u?.hitSpeed, u ? (u.range < 1 ? 'Cận chiến' : u.range) : undefined, u ? (u.aoeRadius || 'Đơn mục tiêu') : undefined, u && c.type !== 'totem' ? u.speed : undefined,
    c.spawn ? c.spawn.length : u?.count, u?.lifetime, u ? MOVE[u.movement] : undefined, sp?.damage || undefined, sp?.radius, sp?.duration || undefined,
    u ? Math.round(u.damage * (u.buildingMul ?? 1)) : undefined, sp?.towerDamage || undefined,
    u ? (u.targets.length >= 3 ? 'Tất cả' : u.targets.join(', ')) : undefined, u ? (u.targetLayers.includes('air') ? 'Mặt đất + trên không' : 'Mặt đất') : undefined, u?.attackShape, u?.projectileSpeed || undefined, u?.firstHitDelay, u?.deployTime,
    c.skills.map((s) => s.id).join(', '), c.short, c.description,
  ]);
}
const h = ws.getRow(1);
h.font = { bold: true, color: { argb: 'FFF2D1B5' } };
h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF9F3434' } };
h.alignment = { vertical: 'middle', wrapText: true };
ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
ws.eachRow((r, i) => { if (i > 1) r.alignment = { vertical: 'top', wrapText: true }; });
await wb.xlsx.writeFile(out);
console.log('rows', CARDS.length, '->', out);
