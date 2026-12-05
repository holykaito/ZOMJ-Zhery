// Small inline SVG icons for card stats (drawn in code, no external assets). 24x24 viewBox, colour via CSS.
const svg = (body: string, color: string) =>
  `<svg class="sico" viewBox="0 0 24 24" style="--c:${color}" aria-hidden="true">${body}</svg>`;

const HEART = '<path d="M12 21s-7.5-4.6-9.3-9.4C1.5 8.3 3.6 5 7 5c2 0 3.4 1.1 5 3 1.6-1.9 3-3 5-3 3.4 0 5.5 3.3 4.3 6.6C19.5 16.4 12 21 12 21z" fill="var(--c)"/>';
const SWORD = '<path d="M19 3h2v2l-9.5 9.5-2-2L19 3z" fill="var(--c)"/><path d="M6 13l5 5-1.5 1.5-1.8-1.1L5 21l-2-2 2.6-2.7-1.1-1.8L6 13z" fill="var(--c)"/>';
const BOLT = '<path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" fill="var(--c)"/>';
const HOURGLASS = '<path d="M6 2h12v2c0 3-2.5 5-4.5 8 2 3 4.5 5 4.5 8v2H6v-2c0-3 2.5-5 4.5-8C8.5 9 6 7 6 4V2z" fill="none" stroke="var(--c)" stroke-width="2"/><path d="M9 20h6c0-2-1.5-3.5-3-5-1.5 1.5-3 3-3 5z" fill="var(--c)"/>';
const BURST = '<circle cx="12" cy="12" r="3.2" fill="var(--c)"/><circle cx="12" cy="12" r="8" fill="none" stroke="var(--c)" stroke-width="2" stroke-dasharray="3 2.4"/>';
const BOW = '<path d="M5 3c7 3 10 9 6 18" fill="none" stroke="var(--c)" stroke-width="2"/><path d="M5 3l6 18" stroke="var(--c)" stroke-width="1"/><path d="M4 12h15m0 0l-3-3m3 3l-3 3" fill="none" stroke="var(--c)" stroke-width="2"/>';
const BOOT = '<path d="M7 3h6v8l6 3c1.5.7 2 2 2 3.5V20H3v-3l4-1V3z" fill="var(--c)"/>';
const TARGET = '<circle cx="12" cy="12" r="9" fill="none" stroke="var(--c)" stroke-width="2"/><circle cx="12" cy="12" r="5" fill="none" stroke="var(--c)" stroke-width="2"/><circle cx="12" cy="12" r="1.8" fill="var(--c)"/>';
const CLOUD = '<path d="M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9H7z" fill="var(--c)"/><path d="M3 21h18" stroke="var(--c)" stroke-width="2"/>';
const PAW = '<circle cx="7" cy="9" r="2.2" fill="var(--c)"/><circle cx="12" cy="6" r="2.2" fill="var(--c)"/><circle cx="17" cy="9" r="2.2" fill="var(--c)"/><path d="M12 11c3 0 6 4 6 6.5S15 20 12 19c-3 1-6 .5-6-1.5S9 11 12 11z" fill="var(--c)"/>';
const GROUP = '<circle cx="8" cy="8" r="3" fill="var(--c)"/><circle cx="16" cy="8" r="3" fill="var(--c)"/><path d="M2 20c0-4 3-6 6-6s6 2 6 6H2zm10 0c0-2 0-3-1-4.5 1-.8 3-1.5 5-1.5 3 0 6 2 6 6H12z" fill="var(--c)"/>';
const CLOCK = '<circle cx="12" cy="12" r="9" fill="none" stroke="var(--c)" stroke-width="2"/><path d="M12 7v5l3.5 2" fill="none" stroke="var(--c)" stroke-width="2" stroke-linecap="round"/>';
const SUMMON = '<path d="M12 2l2.4 5.2L20 8l-4 4 1 5.8L12 15l-5 2.8L8 12 4 8l5.6-.8L12 2z" fill="none" stroke="var(--c)" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="11" r="2" fill="var(--c)"/>';
const TOWER = '<path d="M3 9l9-6 9 6H3z" fill="var(--c)"/><path d="M5 10h14v11H5z" fill="none" stroke="var(--c)" stroke-width="2"/><path d="M10 21v-5h4v5" fill="var(--c)"/>';
const ARROW = '<path d="M3 12h14m0 0l-5-5m5 5l-5 5" fill="none" stroke="var(--c)" stroke-width="2.4" stroke-linecap="round"/><path d="M20 6v12" stroke="var(--c)" stroke-width="2"/>';
const SPARK = '<path d="M12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4" stroke="var(--c)" stroke-width="2" stroke-linecap="round"/>';
const SHIELD = '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z" fill="var(--c)"/>';

const ICONS: Record<string, string> = {
  'Máu': svg(HEART, '#ff5c7a'),
  'Công': svg(SWORD, '#ffb347'),
  'Sát thương': svg(SWORD, '#ffb347'),
  'Sát thương công trình': svg(TOWER, '#e8a060'),
  'Tốc đánh': svg(BOLT, '#ffd84a'),
  'Chờ đánh lần đầu': svg(HOURGLASS, '#c8b6ff'),
  'Phạm vi đánh': svg(BURST, '#ff8a5c'),
  'Phạm vi': svg(BURST, '#ff8a5c'),
  'Tầm đánh': svg(BOW, '#7fd0ff'),
  'Tốc chạy': svg(BOOT, '#8be08b'),
  'Mục tiêu': svg(TARGET, '#ff6a6a'),
  'Vùng mục tiêu': svg(CLOUD, '#9fd8ff'),
  'Di chuyển': svg(PAW, '#d0b080'),
  'Số lượng đơn vị': svg(GROUP, '#b9a3ff'),
  'Thời gian tồn tại': svg(CLOCK, '#d0d0d0'),
  'Thời gian hiệu lực': svg(CLOCK, '#d0d0d0'),
  'Chờ triệu hồi': svg(SUMMON, '#c58cff'),
  'Tốc độ vật thể': svg(ARROW, '#7fd0ff'),
  'Hiệu lực': svg(SPARK, '#7dff8a'),
  'Khiên': svg(SHIELD, '#6fb6ff'),
};

/** Icon for a stat label ("Máu", or "Unit name: Máu" for multi-unit cards). */
export function statIcon(label: string): string {
  const key = label.includes(': ') ? label.slice(label.lastIndexOf(': ') + 2) : label;
  return ICONS[key] ?? svg(SPARK, '#bbb');
}
