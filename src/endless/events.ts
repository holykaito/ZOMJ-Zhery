// Biến cố ngẫu nhiên: one wave only, announced before the wave starts. `weight` = relative chance when an event happens.
export interface EndlessEventDef { id: string; name: string; desc: string; icon: string; weight: number }

export const EVENTS: EndlessEventDef[] = [
  { id: 'huyetnguyet', name: 'Huyết Nguyệt', desc: 'Đơn vị của cả hai phe tăng 25% sát thương.', icon: '🌑', weight: 1 },
  { id: 'linhkhidd', name: 'Linh Khí Dồi Dào', desc: 'Tốc độ hồi Quỷ Hỏa của bạn tăng 50%.', icon: '🌸', weight: 1 },
  { id: 'bachquyxt', name: 'Bách Quỷ Xuất Thế', desc: 'AI tăng 20% ngân sách triệu hồi và ưu tiên đơn vị cost thấp.', icon: '👺', weight: 1 },
  { id: 'suongmu', name: 'Sương Mù', desc: 'Tầm phát hiện mục tiêu giảm 20%.', icon: '🌫️', weight: 1 },
  { id: 'suykiet', name: 'Linh Lực Suy Kiệt', desc: 'Tốc độ hồi Quỷ Hỏa của bạn giảm 20%.', icon: '🥀', weight: 1 },
  { id: 'diachan', name: 'Đại Địa Chấn', desc: 'Đại Linh mới triển khai giảm 30% thời gian tồn tại.', icon: '🌋', weight: 1 },
  { id: 'camthuat', name: 'Cấm Thuật', desc: 'Phép Thuật tăng 1 cost.', icon: '🚫', weight: 1 },
  { id: 'thienho', name: 'Thiên Hộ', desc: 'Các Đền của bạn nhận khiên 10% HP tối đa khi bắt đầu đợt.', icon: '🔆', weight: 1 },
  { id: 'quymonthinhno', name: 'Quỷ Môn Thịnh Nộ', desc: 'Cổng Quỷ Môn tăng 30% HP.', icon: '😡', weight: 1 },
  { id: 'linhmonsy', name: 'Linh Môn Suy Yếu', desc: 'Cổng Quỷ Môn giảm 25% HP.', icon: '💔', weight: 1 },
  { id: 'thanhtrihd', name: 'Thành Trì Hắc Ám', desc: 'AI dùng nhiều Đại Linh hơn và Đại Linh AI tăng 15% HP.', icon: '🏚️', weight: 1 },
];
export const EVENT_MAP: Record<string, EndlessEventDef> = Object.fromEntries(EVENTS.map((e) => [e.id, e]));
