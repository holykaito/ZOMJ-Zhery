// Admin operations applied to a player's own save (sent through the admin_ops inbox, see supabase/phase1b-admin.sql).
import { load, save, resetSave } from './storage';
import { CARDS } from '../data/cards';
import { prog } from './progress';
import { ALL_STAGES } from '../data/explore';
import { CHEST_KINDS, LEVELS, startLevel, type ChestKind } from '../data/config';

export type AdminOp =
  | { t: 'gold'; n: number }
  | { t: 'gold_set'; n: number }
  | { t: 'card'; id: string; copies?: number; unlock?: boolean; level?: number }
  | { t: 'chest'; kind: ChestKind; n: number }
  | { t: 'unlock_all' }
  /** no change to the save: only shows the note as a notice (e.g. a rejected Xăm cầu phúc) */
  | { t: 'note' }
  /** the admin deleted this account's data: back to a fresh save */
  | { t: 'wipe' }
  | { t: 'level_all'; level: number }
  /** open every stage before `to` (a stage id) or all stages */
  | { t: 'explore_open'; to: string };

const int = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

/** Apply one op to the local save. Returns a short Vietnamese description, or '' if invalid. */
export function applyOp(op: AdminOp): string {
  const d = load();
  switch (op.t) {
    case 'gold': d.gold = Math.max(0, d.gold + int(op.n, -1e9, 1e9)); return `${op.n >= 0 ? '+' : ''}${int(op.n, -1e9, 1e9)} vàng`;
    case 'gold_set': d.gold = int(op.n, 0, 1e9); return `đặt vàng = ${d.gold}`;
    case 'chest': {
      if (!CHEST_KINDS.includes(op.kind)) return '';
      const n = int(op.n, 0, 1000);
      d.chests[op.kind] = (d.chests[op.kind] ?? 0) + n;
      return `${n} rương ${op.kind}`;
    }
    case 'card': {
      const c = CARDS.find((x) => x.id === op.id);
      const p = c && d.collection[c.id];
      if (!c || !p) return '';
      const parts: string[] = [];
      if (op.unlock) { p.owned = true; parts.push('mở thẻ'); }
      if (op.copies) { p.copies = Math.max(0, p.copies + int(op.copies, -1e6, 1e6)); parts.push(`${op.copies} bản`); }
      if (op.level) { p.level = int(op.level, startLevel(c.rarity), LEVELS.max); p.owned = true; parts.push(`cấp ${p.level}`); }
      return `${c.name}: ${parts.join(', ')}`;
    }
    case 'explore_open': {
      const end = op.to === 'all' ? ALL_STAGES.length : ALL_STAGES.findIndex((x) => x.id === op.to);
      if (end < 0) return '';
      const stars = prog().explore.stars;
      // a stage is open once the previous one has a star; opening stage N means clearing 0..N-1 (stage N itself too for 'all')
      for (let i = 0; i < end; i++) stars[ALL_STAGES[i].id] = Math.max(stars[ALL_STAGES[i].id] ?? 0, 1);
      return op.to === 'all' ? 'mở toàn bộ Thám hiểm' : `mở Thám hiểm tới ${ALL_STAGES[end].name}`;
    }
    case 'note': return 'Thông báo';
    case 'wipe': resetSave(); return 'Dữ liệu tài khoản đã được đặt lại';
    case 'unlock_all':
      for (const c of CARDS) d.collection[c.id].owned = true;
      return 'mở toàn bộ thẻ';
    case 'level_all': {
      const lv = int(op.level, 1, LEVELS.max);
      for (const c of CARDS) { const p = d.collection[c.id]; if (p.owned) p.level = Math.max(p.level, Math.max(lv, startLevel(c.rarity))); }
      return `tăng mọi thẻ đang có lên cấp ${lv}`;
    }
  }
  return '';
}

export function applyOps(ops: AdminOp[]): string[] {
  const out = ops.map(applyOp).filter(Boolean);
  if (out.length) save();
  return out;
}
