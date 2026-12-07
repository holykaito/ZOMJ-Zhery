// Quản trị: a menu section visible only to admin accounts (profiles.is_admin). Two tabs: Người chơi (edit accounts) and Thống kê.
import { CARDS, getCard } from '../data/cards';
import { CHEST_KINDS, type ChestKind } from '../data/config';
import { CHAPTERS, stageById } from '../data/explore';
import { COIN } from './icons';
import { cardArtUrl } from './cardArt';
import * as cloud from '../core/cloud';
import type { AdminOp } from '../core/adminOps';
import { richHtml } from '../core/richText';
import { defaultsOf, liveOverrides, applyLive, storeBalance } from '../data/liveBalance';
import type { CardOverride } from '../data/balance';
import type { CardDef } from '../data/types';
import { CARD_TIERS, rankCards, type TierCardFilter, type TierModeFilter, type TierStats } from './cardTiers';
import { rankTheoryCards, THEORY_CRITERIA, THEORY_LEVEL } from './theoryTiers';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const av = (id: string, cls = 'av', alt = '', tip?: string) => `<img class="${cls}" src="${cardArtUrl(id)}" alt="${esc(alt)}" ${tip ? `data-tip="${esc(tip)}"` : `title="${esc(nm(id))}"`} draggable="false"/>`;
const nm = (id: string) => { try { return getCard(id).name; } catch { return id; } };
const pct = (w: number, g: number) => (g ? Math.round((w / g) * 100) : 0);
const RES: Record<string, string> = { win: 'Thắng', lose: 'Thua', draw: 'Hòa' };
const SHAPE: Record<string, string> = { single: 'Đơn', splash: 'Lan', cone: 'Quạt', self: 'Quanh mình', none: 'Không đánh' };
const TGT: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', tower: 'Đền' };
const LAY: Record<string, string> = { ground: 'Mặt đất', air: 'Trên không', water: 'Nước' };
const MOVE: Record<string, string> = { ground: 'Đất', air: 'Bay', water: 'Nước', burrow: 'Đào đất', none: 'Cố định' };
const MODE: Record<string, string> = { explore: 'Thám hiểm', barrier: 'Phá kết giới', test: 'Thử nghiệm' };
const TIER_MODES = { all: 'Tổng hợp', explore: 'Thám hiểm', barrier: 'Phá kết giới', pvp: 'PvP' };
const TIER_TYPES = { all: 'Tất cả thẻ', shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật' };
const TIER_SOURCES = { matches: 'Theo trận', theory: 'Lý thuyết' };

type U = { user_id: string; username: string | null; is_admin?: boolean; gold: number; saved_at: string | null; created_at?: string | null };
type AdminMatch = { created_at: string; mode: string; result: 'win' | 'lose' | 'draw'; secs: number | null; deck: string[]; opp_deck?: string[] | null };
const presenceLabel = { online: 'Đang hoạt động', offline: 'Offline', unknown: 'Chưa rõ' };

export class AdminPanel {
  private tab: 'users' | 'stats' | 'cards' | 'bulk' | 'bless' = 'users';
  private bless: { id: number; user_id: string; username: string | null; item: string; day: string; created_at: string }[] | null = null;
  private ce = { id: CARDS[0].id, edit: {} as Record<string, string> };
  private f = { q: '', ann: '', amount: '100', card: CARDS[0].id, cardN: '10', level: '5', chest: 'bronze', chestN: '1', chapter: '0', stage: '', note: '', warn: '', confirm: '' };
  private usersTotal = 0;
  private usersLoaded = false;
  private users: U[] = [];
  private onlineUsers: Set<string> | null = null;
  private sel: U | null = null;
  private matches: AdminMatch[] | null = null;
  private stats: { ov: any; cards: any[]; pairs: any[] } | null = null;
  private sTab: 'win' | 'use' | 'combo' | 'tier' = 'win';
  private tierSource: keyof typeof TIER_SOURCES = 'matches';
  private tierType: TierCardFilter = 'all';
  private tierMode: TierModeFilter = 'all';
  private tierStats?: TierStats | 'loading' | 'error';
  private comboN = 2;
  private combos: Record<number, any[]> = {};
  private mTab: 'explore' | 'barrier' | 'pvp' | 'pvp2' | 'endless' = 'explore';
  private mHours = 24;
  private ucards: Record<string, { owned?: boolean; level: number; copies: number }> | null = null;
  private ann: { id: number; body: string }[] | undefined;
  private msg = '';
  private busy = false;

  constructor(private redraw: () => void) {}

  private opt = (v: string, l: string, cur: string) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${esc(l)}</option>`;
  private inp = (k: keyof AdminPanel['f'], ph: string, cls = '', type = 'text') =>
    `<input class="search ${cls}" type="${type}" placeholder="${ph}" value="${esc(this.f[k])}" data-action="adm-f" data-k="${k}"/>`;
  private sel_ = (k: keyof AdminPanel['f'], opts: string) => `<select class="search" data-action="adm-f" data-k="${k}">${opts}</select>`;
  private btn = (op: string, label: string, cls = '') => `<button class="btn sm ${cls}" data-action="adm-op" data-op="${op}" ${this.busy ? 'disabled' : ''}>${label}</button>`;

  setField(k: string, v: string) { (this.f as Record<string, string>)[k] = v; }
  setCe(path: string, v: string) { this.ce.edit[path] = v; }
  setChk(path: string, v: string, on: boolean) {
    const u = getCard(this.ce.id).unit as any, k = path.slice(3);
    const cur = new Set((this.ce.edit[path] ?? (u[k] as string[]).join(',')).split(',').filter(Boolean));
    if (on) cur.add(v); else cur.delete(v);
    this.ce.edit[path] = [...cur].join(',');
  }

  // ---- Hàng loạt: the same gifts as one account, sent to every player
  private bulk() {
    const stages = CHAPTERS.flatMap((c) => c.stages.map((s) => this.opt(s.id, `${c.name} - ${s.index + 1}. ${s.name}`, this.f.stage || CHAPTERS[0].stages[0].id)));
    const b = (op: string, label: string) => `<button class="btn sm" data-action="adm-bulk" data-op="${op}" ${this.busy ? 'disabled' : ''}>${label}</button>`;
    const tb = (k: string, l: string) => `<button class="btn sm" data-action="adm-fmt" data-k="${k}">${l}</button>`;
    const annPanel = `<div class="panel"><b>Thông báo hệ thống</b><div class="muted small">Hiện ở màn hình menu của mọi người chơi (họ có thể thu nhỏ). Đăng bản mới sẽ thay bản cũ. Bôi đen chữ rồi bấm nút định dạng.</div>
      <div class="row adm-fmt">${tb('b', '<b>Đậm</b>')}${tb('i', '<i>Nghiêng</i>')}${tb('big', 'Lớn')}${tb('red', '<span class="rt-red">Đỏ</span>')}${tb('blue', '<span class="rt-blue">Xanh</span>')}${tb('green', '<span class="rt-green">Lục</span>')}${tb('gold', '<span class="rt-gold">Vàng</span>')}</div>
      <textarea class="search adm-ta" rows="7" placeholder="Soạn thông báo (Enter để xuống dòng)" data-action="adm-f" data-k="ann">${esc(this.f.ann)}</textarea>
      <div class="muted small">Xem trước</div><div class="ann-body adm-prev" id="ann-live">${richHtml(this.f.ann)}</div>
      <div class="row"><button class="btn sm primary" data-action="adm-ann-post" ${this.busy ? 'disabled' : ''}>Đăng thông báo</button><button class="btn sm" data-action="adm-ann-clear" ${this.busy ? 'disabled' : ''}>Tắt tất cả</button></div>
      <div class="muted small">${this.ann === undefined ? 'Đang tải thông báo...' : this.ann.length ? `Đang hiển thị ${this.ann.length} thông báo:` : 'Hiện chưa có thông báo nào.'}</div>${(this.ann ?? []).map((x) => `<div class="adm-prev"><div class="ann-body">${richHtml(x.body)}</div><button class="btn sm" data-action="adm-ann-off" data-id="${x.id}" ${this.busy ? 'disabled' : ''}>Tắt thông báo này</button></div>`).join('')}</div>`;
    return annPanel + `<div class="panel accmsg"><b>Gửi cho TẤT CẢ người chơi</b><div class="muted small">Mỗi người nhận khi mở game. Có hỏi xác nhận trước khi gửi.</div></div>
      <div class="panel"><b>Lời nhắn kèm theo</b>${this.inp('note', 'Hiện cho người chơi khi nhận (tùy chọn)')}</div>
      <div class="panel"><b>Vàng</b><div class="row">${this.inp('amount', 'Số vàng', 'grow', 'number')}${b('gold+', 'Cộng cho tất cả')}</div></div>
      <div class="panel"><b>Thẻ</b>${this.sel_('card', CARDS.map((c) => this.opt(c.id, `${c.name} (${c.rarity})`, this.f.card)).join(''))}
        <div class="row">${b('unlock', 'Mở thẻ')}<span class="grow"></span>${this.inp('cardN', 'Số bản', 'w80', 'number')}${b('copies', 'Cho bản')}</div>
        <div class="row">${this.inp('level', 'Cấp', 'w80', 'number')}${b('level_all', 'Cấp cho mọi thẻ')}${b('unlock_all', 'Mở toàn bộ thẻ')}</div></div>
      <div class="panel"><b>Rương</b><div class="row">${this.sel_('chest', CHEST_KINDS.map((k) => this.opt(k, k, this.f.chest)).join(''))}${this.inp('chestN', 'Số', 'w70', 'number')}${b('chest', 'Tặng')}</div></div>
      <div class="panel"><b>Thám hiểm</b><div class="row">${this.sel_('stage', stages.join(''))}${b('open_stage', 'Mở màn')}${b('open_all', 'Mở tất cả')}</div></div>`;
  }

  // ---- Dữ liệu thẻ: edit stats / skill params; saved to Supabase and applied for every player
  private numRow(path: string, label: string, cur: number, def: number) {
    const v = this.ce.edit[path] ?? String(cur);
    const changed = Number(v) !== def;
    return `<label class="ce-row ${changed ? 'chg' : ''}"><span>${esc(label)}</span><input type="number" step="any" value="${esc(v)}" data-action="adm-ce" data-path="${esc(path)}"/><i class="muted small">${changed ? `mặc định ${def}` : ''}</i></label>`;
  }
  private cardsView() {
    const c = getCard(this.ce.id), d = defaultsOf(c.id), live = liveOverrides()[c.id];
    const rows: string[] = [this.numRow('cost', 'Giá quỷ hỏa', c.cost, d.cost)];
    const nums = (o: Record<string, any> | undefined, ref: Record<string, any> | undefined, pre: string, tag: string) => {
      if (!o) return;
      rows.push(`<div class="ce-sec">${tag}</div>`);
      for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && ref && typeof ref[k] === 'number') rows.push(this.numRow(`${pre}.${k}`, k, v, ref[k]));
    };
    nums(c.unit as any, d.unit, 'unit', 'Chỉ số đơn vị');
    if (c.unit && d.unit) {
      const u = c.unit as any, du = d.unit as any;
      const selRow = (k: string, label: string, map: Record<string, string>) => {
        const v = this.ce.edit[`ue.${k}`] ?? u[k];
        return `<label class="ce-row ${v !== du[k] ? 'chg' : ''}"><span>${label}</span><select data-action="adm-ce" data-path="ue.${k}">${Object.entries(map).map(([a, l]) => this.opt(a, l, v)).join('')}</select><i class="muted small">${v !== du[k] ? `mặc định ${map[du[k]]}` : ''}</i></label>`;
      };
      const chkRow = (k: string, label: string, map: Record<string, string>) => {
        const cur: string[] = (this.ce.edit[`ue.${k}`] ?? (u[k] as string[]).join(',')).split(',').filter(Boolean);
        const chg = [...cur].sort().join() !== [...du[k]].sort().join();
        return `<div class="ce-row ${chg ? 'chg' : ''}"><span>${label}</span><span class="ce-chks">${Object.entries(map).map(([a, l]) => `<label><input type="checkbox" data-action="adm-ce-chk" data-path="ue.${k}" data-v="${a}" ${cur.includes(a) ? 'checked' : ''}/> ${l}</label>`).join('')}</span><i class="muted small">${chg ? `mặc định ${du[k].map((t: string) => map[t]).join(', ')}` : ''}</i></div>`;
      };
      rows.push(`<div class="ce-sec">Kiểu tấn công và mục tiêu</div>`, selRow('attackShape', 'Kiểu đánh (vùng tấn công lấy từ Vùng/aoeRadius)', SHAPE), chkRow('targets', 'Loại mục tiêu', TGT), chkRow('targetLayers', 'Tầng đánh được', LAY), selRow('movement', 'Kiểu di chuyển', MOVE));
    }
    nums(c.spell as any, d.spell, 'spell', 'Chỉ số phép');
    nums(c.spell?.params, d.spell?.params, 'sp', 'Thông số phép');
    for (const s of c.skills) nums(s.params, d.skills[s.id], `sk.${s.id}`, `Kỹ năng: ${s.id}`);
    const live0 = liveOverrides();
    const TY: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép' };
    const table = `<div class="adm-tablewrap"><table class="adm-table"><thead><tr><th></th><th>Tên</th><th>Loại</th><th>Hiếm</th><th>Quỷ hỏa</th><th>Máu</th><th>Công</th><th>Tốc đánh</th><th>Chờ đánh đầu</th><th>Tầm</th><th>Kiểu đánh</th><th>Vùng tấn công</th><th>Góc quạt</th><th>Mục tiêu</th><th>Tầng đánh</th><th>Di chuyển</th><th>Tốc chạy</th><th>Tầm nhìn</th><th>Tốc đạn</th><th>Số lượng</th><th>Chờ triệu hồi</th><th>Bán kính</th><th>Khối lượng</th><th>Nhân CT</th><th>Tồn tại</th><th>Phép: hiệu ứng</th><th>Phép: sát thương</th><th>Phép: vào đền</th><th>Phép: bán kính</th><th>Phép: hiệu lực</th></tr></thead><tbody>${CARDS.map((x) => { const u = x.unit, sp = x.spell;
      return `<tr class="${x.id === this.ce.id ? 'on' : ''}" data-action="adm-ce-row" data-id="${x.id}"><td>${av(x.id)}</td><td class="l">${esc(x.name)}${live0[x.id] ? ' ✎' : ''}</td><td>${TY[x.type]}</td><td>${x.rarity}</td><td>${x.cost}</td><td>${u?.hp ?? ''}</td><td>${u?.damage ?? ''}</td><td>${u?.hitSpeed ?? ''}</td><td>${u?.firstHitDelay ?? ''}</td><td>${u ? (u.range < 1 ? 'Cận' : u.range) : ''}</td><td>${u ? SHAPE[u.attackShape] ?? u.attackShape : ''}</td><td>${u ? (u.aoeRadius || '-') : ''}</td><td>${u?.coneAngle ?? ''}</td><td>${u ? u.targets.map((t) => TGT[t]).join(', ') : ''}</td><td>${u ? u.targetLayers.map((t) => LAY[t]).join(', ') : ''}</td><td>${u ? MOVE[u.movement] ?? u.movement : ''}</td><td>${u && x.type !== 'totem' ? u.speed : ''}</td><td>${u?.sight ?? ''}</td><td>${u?.projectileSpeed ?? ''}</td><td>${u?.count ?? ''}</td><td>${u?.deployTime ?? ''}</td><td>${u?.radius ?? ''}</td><td>${u?.mass ?? ''}</td><td>${u?.buildingMul ?? ''}</td><td>${u?.lifetime ?? ''}</td><td>${sp?.effect ?? ''}</td><td>${sp?.damage || ''}</td><td>${sp?.towerDamage || ''}</td><td>${sp?.radius || ''}</td><td>${sp?.duration || ''}</td></tr>`; }).join('')}</tbody></table></div>`;
    return `<div class="panel"><b>Dữ liệu thẻ</b> <span class="muted small">Chạm một dòng để chỉnh thẻ đó.</span>${table}</div><div class="panel"><b>${av(c.id, 'av big')} ${esc(c.name)}</b><div class="muted small">Lưu xong, thay đổi áp dụng cho mọi người chơi khi họ mở game (cần chạy phase6-balance.sql trên Supabase).${live ? ' <b>Thẻ này đang có chỉnh sửa.</b>' : ''}</div>
      <select class="search" data-action="adm-ce-pick">${CARDS.map((x) => this.opt(x.id, `${x.name} (${x.rarity}${liveOverrides()[x.id] ? ' ✎' : ''})`, this.ce.id)).join('')}</select>
      <div class="ce-grid">${rows.join('')}</div>
      <div class="row"><button class="btn sm primary" data-action="adm-ce-save" ${this.busy ? 'disabled' : ''}>Lưu & áp dụng cho mọi người</button><button class="btn sm" data-action="adm-ce-reset" ${this.busy ? 'disabled' : ''}>Khôi phục mặc định thẻ này</button></div></div>`;
  }
  private async saveCard(reset: boolean) {
    const id = this.ce.id, d = defaultsOf(id), c = getCard(id);
    const all = { ...liveOverrides() };
    if (reset) delete all[id];
    else {
      const ov: CardOverride = {};
      const num = (p: string) => { const v = this.ce.edit[p]; return v === undefined || v.trim() === '' || !isFinite(Number(v)) ? undefined : Number(v); };
      for (const p of Object.keys(this.ce.edit)) {
        if (p.startsWith('ue.')) {
          const k = p.slice(3), raw = this.ce.edit[p], dv = (d.unit as any)?.[k];
          const val: any = Array.isArray(dv) ? raw.split(',').filter(Boolean) : raw;
          if (Array.isArray(val) && !val.length) continue;
          if (Array.isArray(dv) ? [...val].sort().join() !== [...dv].sort().join() : val !== dv) { ov.unit ??= {}; ov.unit[k] = val; }
          continue;
        }
        const v = num(p); if (v === undefined) continue;
        const [t, ...rest] = p.split('.');
        const put = <T extends Record<string, any>>(o: T | undefined, k: string, ref: number | undefined) => { if (ref !== undefined && v !== ref) { (o as any)[k] = v; } };
        if (t === 'cost') { if (v !== d.cost) ov.cost = v; }
        else if (t === 'unit') { ov.unit ??= {}; put(ov.unit, rest[0], d.unit?.[rest[0]]); }
        else if (t === 'spell') { ov.spell ??= {}; put(ov.spell, rest[0], d.spell?.[rest[0]]); }
        else if (t === 'sp') { ov.spellParams ??= {}; put(ov.spellParams, rest[0], d.spell?.params?.[rest[0]]); }
        else if (t === 'sk') { const [sid, k] = rest; ov.skills ??= {}; ov.skills[sid] ??= {}; put(ov.skills[sid], k, d.skills[sid]?.[k]); }
      }
      // keep earlier saved changes for fields not touched this time
      const prev = all[id];
      if (prev) {
        if (prev.cost !== undefined && !('cost' in this.ce.edit) && ov.cost === undefined) ov.cost = prev.cost;
        for (const grp of ['unit', 'spell', 'spellParams'] as const) if (prev[grp]) { ov[grp] ??= {}; for (const [k, v] of Object.entries(prev[grp]!)) { const key = grp === 'unit' ? `unit.${k}` : grp === 'spell' ? `spell.${k}` : `sp.${k}`; if (!(key in this.ce.edit) && !(`ue.${k}` in this.ce.edit)) (ov[grp] as any)[k] = v; } }
        if (prev.skills) for (const [sid, ps] of Object.entries(prev.skills)) for (const [k, v] of Object.entries(ps)) if (!(`sk.${sid}.${k}` in this.ce.edit)) { ov.skills ??= {}; (ov.skills[sid] ??= {})[k] = v; }
      }
      for (const g of ['unit', 'spell', 'spellParams'] as const) if (ov[g] && !Object.keys(ov[g]!).length) delete ov[g];
      if (ov.skills) { for (const s of Object.keys(ov.skills)) if (!Object.keys(ov.skills[s]).length) delete ov.skills[s]; if (!Object.keys(ov.skills).length) delete ov.skills; }
      if (Object.keys(ov).length) all[id] = ov; else delete all[id];
    }
    void c;
    await cloud.adminSetBalance(all);
    applyLive(all, new Date().toISOString());
    storeBalance(all, new Date().toISOString());
    this.ce.edit = {};
    this.msg = reset ? 'Đã khôi phục mặc định cho thẻ này.' : 'Đã lưu. Người chơi nhận khi mở game.';
  }

  private loadingUsers = false;
  render(header: string): string {
    if (this.tab === 'users' && !this.usersLoaded && !this.loadingUsers) {
      this.loadingUsers = true;
      void this.loadUsers(true).catch((e) => { this.msg = cloud.adminErr(e); this.usersLoaded = true; }).finally(() => { this.loadingUsers = false; this.redraw(); });
    }
    const tabs = `<div class="seg adm-tabs"><button class="${this.tab === 'users' ? 'on' : ''}" data-action="adm-tab" data-v="users">Người chơi</button><button class="${this.tab === 'bulk' ? 'on' : ''}" data-action="adm-tab" data-v="bulk">Hàng loạt</button><button class="${this.tab === 'cards' ? 'on' : ''}" data-action="adm-tab" data-v="cards">Dữ liệu thẻ</button><button class="${this.tab === 'bless' ? 'on' : ''}" data-action="adm-tab" data-v="bless">Xăm cầu phúc${this.bless?.length ? ` (${this.bless.length})` : ''}</button><button class="${this.tab === 'stats' ? 'on' : ''}" data-action="adm-tab" data-v="stats">Thống kê</button></div>`;
    const maintenance = cloud.cloudState().maintenance;
    const maintenanceBar = `<div class="panel row adm-maintenance"><span class="grow muted small">${maintenance === null ? 'Bảo trì cần phase11 trên Supabase' : maintenance ? 'Đang bảo trì' : 'Game đang mở'}</span>
      <button type="button" class="btn sm ${maintenance ? 'primary' : 'danger'}" data-action="adm-maintenance" ${this.busy || maintenance === null ? 'disabled' : ''}>${maintenance ? 'Kết thúc bảo trì' : 'Bảo trì'}</button></div>`;
    return `<div class="screen">${header}<div class="scroll pad profile adm">${maintenanceBar}${tabs}${this.tab === 'users' ? (this.sel ? this.detail() : this.list()) : this.tab === 'bulk' ? this.bulk() : this.tab === 'cards' ? this.cardsView() : this.tab === 'bless' ? this.blessView() : this.statsView()}
      ${this.msg ? `<div class="panel accmsg">${esc(this.msg)}</div>` : ''}</div></div>`;
  }

  // ---- Người chơi
  private rowAct: { id: string; kind: 'warn' | 'wipe' | 'delete' } | null = null;
  private presenceOf(id: string) {
    return this.onlineUsers ? (this.onlineUsers.has(id) ? 'online' : 'offline') : 'unknown';
  }
  private userRow(u: U, fmt: (t?: string | null) => string) {
    const locked = u.user_id === cloud.myUid() || !!u.is_admin;
    const act = this.rowAct?.id === u.user_id ? this.rowAct.kind : null;
    const btns = locked ? '' : `<div class="row adm-rowbtns"><button class="btn sm" data-action="adm-row" data-k="warn" data-id="${u.user_id}">Cảnh báo gian lận</button><button class="btn sm" data-action="adm-row" data-k="wipe" data-id="${u.user_id}">Xóa dữ liệu</button><button class="btn sm danger" data-action="adm-row" data-k="delete" data-id="${u.user_id}">Xóa tài khoản</button></div>`;
    const panel = !act ? '' : act === 'warn'
      ? `<div class="row adm-rowact">${this.inp('warn', 'Lý do cảnh báo', 'grow')}<button class="btn sm primary" data-action="adm-row-do" data-id="${u.user_id}">Gửi</button><button class="btn sm" data-action="adm-row-cancel">Hủy</button></div>`
      : `<div class="adm-rowact"><b>${act === 'wipe' ? 'Xóa toàn bộ dữ liệu chơi' : 'Xóa hẳn tài khoản'} của ${esc(u.username ?? 'khách')}? Không thể hoàn tác.</b>
        <div class="row"><button class="btn sm danger" data-action="adm-row-do" data-id="${u.user_id}">Xác nhận xóa</button><button class="btn sm" data-action="adm-row-cancel">Hủy</button></div></div>`;
    const presence = this.presenceOf(u.user_id);
    return `<div class="adm-userrow"><button class="adm-user" data-action="adm-pick" data-id="${u.user_id}">
      <span>${esc(u.username ?? 'khách')}${u.is_admin ? ' <i>(admin)</i>' : ''}${u.user_id === cloud.myUid() ? ' <i>(bạn)</i>' : ''}<small class="muted"> · lưu ${fmt(u.saved_at)}</small>
        <small class="adm-presence" data-presence-id="${u.user_id}" data-status="${presence}">${presenceLabel[presence]}</small></span><b class="num">${COIN} ${u.gold}</b></button>${btns}${panel}</div>`;
  }

  private list() {
    const fmt = (t?: string | null) => (t ? new Date(t).toLocaleDateString('vi-VN') : '-');
    return `<div class="panel"><b>Người chơi</b> <span class="muted small">${this.usersTotal ? `(${this.users.length}/${this.usersTotal})` : ''}</span>
        <div class="row">${this.inp('q', 'Tìm theo tên đăng nhập', 'grow')}<button class="btn sm" data-action="adm-find">Tìm</button></div>
        <div class="adm-users">${this.users.length ? this.users.map((u) => this.userRow(u, fmt)).join('') : `<div class="muted small">${this.usersLoaded ? 'Không có người chơi nào khớp.' : 'Đang tải...'}</div>`}</div>
        ${this.users.length < this.usersTotal ? '<button class="btn sm" data-action="adm-more">Tải thêm</button>' : ''}</div>`;
  }

  /** Warning / wipe / delete for the selected player. Destructive actions need the player's name typed in. */
  private danger(u: U) {
    const self = u.user_id === cloud.myUid() || !!u.is_admin;
    if (self) return `<div class="panel"><b>Vùng nguy hiểm</b><div class="muted small">Không thể xóa hoặc đặt lại tài khoản admin (kể cả của bạn).</div></div>`;
    return `<div class="panel"><b>Cảnh báo gian lận</b><div class="muted small">Người chơi thấy cảnh báo này khi mở game.</div>
        <div class="row">${this.inp('warn', 'Lý do cảnh báo', 'grow')}<button class="btn sm" data-action="adm-warn">Gửi cảnh báo</button></div></div>
      <div class="panel adm-danger"><b>Vùng nguy hiểm</b><div class="muted small">Gõ đúng tên <b>${esc(u.username ?? '')}</b> rồi bấm nút; sai tên thì không làm gì. Không thể hoàn tác.</div>
        ${this.inp('confirm', 'Nhập tên tài khoản để xác nhận', 'grow')}
        <div class="row"><button class="btn sm" data-action="adm-wipe">Xóa dữ liệu tài khoản</button><button class="btn sm danger" data-action="adm-delete">Xóa tài khoản</button></div></div>`;
  }

  private detail() {
    const u = this.sel!;
    const stages = CHAPTERS.flatMap((c) => c.stages.map((s) => this.opt(s.id, `${c.name} - ${s.index + 1}. ${s.name}`, this.f.stage || CHAPTERS[0].stages[0].id)));
    return `<div class="row adm-head"><button class="btn sm" data-action="adm-back">‹ Danh sách</button><b class="grow">${esc(u.username ?? 'khách')}</b><span class="num">${COIN} ${u.gold}</span></div>
      <div class="panel"><b>Lời nhắn kèm theo</b>${this.inp('note', 'Hiện cho người chơi khi nhận (tùy chọn)')}</div>
      <div class="panel"><b>Vàng</b><div class="row">${this.inp('amount', 'Số vàng', 'grow', 'number')}${this.btn('gold+', 'Cộng')}${this.btn('gold-', 'Trừ')}${this.btn('gold=', 'Đặt')}</div></div>
      <div class="panel"><b>Thẻ</b>${this.sel_('card', CARDS.map((c) => this.opt(c.id, `${c.name} (${c.rarity})`, this.f.card)).join(''))}
        <div class="row">${this.btn('unlock', 'Mở thẻ')}<span class="grow"></span>${this.inp('cardN', 'Số bản', 'w80', 'number')}${this.btn('copies', 'Cho bản')}</div>
        <div class="row">${this.inp('level', 'Cấp', 'w80', 'number')}${this.btn('level', 'Đặt cấp thẻ này')}${this.btn('level_all', 'Cấp cho mọi thẻ')}</div>
        <div class="row">${this.btn('unlock_all', 'Mở toàn bộ thẻ')}</div></div>
      <div class="panel"><b>Rương</b><div class="row">${this.sel_('chest', CHEST_KINDS.map((k) => this.opt(k, k, this.f.chest)).join(''))}${this.inp('chestN', 'Số', 'w70', 'number')}${this.btn('chest', 'Tặng')}</div></div>
      <div class="panel"><b>Thám hiểm</b>
        <div class="row">${this.sel_('chapter', CHAPTERS.map((c, i) => this.opt(String(i), c.name, this.f.chapter)).join(''))}${this.btn('open_chapter', 'Mở chương')}</div>
        <div class="row">${this.sel_('stage', stages.join(''))}${this.btn('open_stage', 'Mở màn')}</div>
        <div class="row">${this.btn('open_all', 'Mở tất cả chương và màn')}</div></div>
      ${this.cardList()}
      ${this.matchPanels()}
      ${this.danger(u)}`;
  }

  private cardList() {
    const c = this.ucards;
    if (!c) return `<div class="panel"><b>Thẻ của người chơi</b><div class="muted small">Đang tải...</div></div>`;
    const own = CARDS.filter((x) => c[x.id]?.owned).sort((a, b) => (c[b.id].level - c[a.id].level) || a.name.localeCompare(b.name, 'vi'));
    return `<div class="panel"><div class="row"><b class="grow">Thẻ của người chơi</b><span class="muted small">${own.length}/${CARDS.length} thẻ đã mở</span></div>
      ${own.length ? `<div class="adm-cl">${own.map((x) => {
        const level = Number(c[x.id].level) || 0, copies = Number(c[x.id].copies) || 0;
        return `<div class="adm-cl-i">${av(x.id, 'av', x.name)}<b class="num" aria-label="Cấp ${level}">${level}</b><small>${copies} bản</small></div>`;
      }).join('')}</div>`
        : '<div class="muted small">Chưa có thẻ nào (hoặc chưa đồng bộ lên mạng).</div>'}</div>`;
  }

  /** Recent matches split into Thám hiểm / Phá kết giới / PvP; the detail rides in the `mode` text (kind|detail|...). */
  private matchPanels() {
    if (!this.matches) return `<div class="panel"><b>Trận gần đây</b><div class="muted small">Đang tải...</div></div>`;
    const since = Date.now() - this.mHours * 3600e3;
    const ms = this.matches.filter((m) => new Date(m.created_at).getTime() >= since);
    const team = (title: string, deck?: string[] | null) => `<section><b>${title}</b>
      ${deck?.length ? `<div class="adm-team-cards">${deck.map((id) => {
        const card = CARDS.find((c) => c.id === id);
        return `<div>${card ? av(id) : ''}<span>${esc(card?.name ?? id)}</span></div>`;
      }).join('')}</div>` : '<div class="muted small">Chưa có bộ bài được ghi lại.</div>'}</section>`;
    const row = (m: AdminMatch, label: string) => `<details class="adm-match r-${m.result}"><summary>
      <b><span class="adm-outcome">${RES[m.result]}</span> · ${esc(label)}${m.secs ? ` · ${Math.floor(m.secs / 60)}:${String(m.secs % 60).padStart(2, '0')}` : ''}</b>
      <small class="muted">${new Date(m.created_at).toLocaleString('vi-VN')}</small></summary>
      <div class="adm-match-teams">${team('Bộ bài người chơi', m.deck)}${team('Bộ bài đối thủ', m.opp_deck)}</div></details>`;
    const part = (k: string) => ms.filter((m) => m.mode.split('|')[0] === k);
    const cnt = (k: string) => part(k).length;
    const HRS: [number, string][] = [[1, '1 giờ'], [6, '6 giờ'], [24, '24 giờ'], [72, '3 ngày']];
    const sec = (list: AdminMatch[], label: (m: AdminMatch) => string) => {
      const w = list.filter((m) => m.result === 'win').length;
      return `<div class="panel"><div class="row"><b class="grow">Trận gần đây</b><span class="muted small">${list.length} trận · thắng ${w}</span></div>
        <div class="seg adm-tabs">${(['explore', 'barrier', 'pvp', 'pvp2', 'endless'] as const).map((k) => `<button class="${this.mTab === k ? 'on' : ''}" data-action="adm-mtab" data-v="${k}">${({ explore: 'Thám hiểm', barrier: 'Kết giới', pvp: 'PvP', pvp2: 'PvP đôi', endless: 'Vô Tận' } as Record<string, string>)[k]} (${cnt(k)})</button>`).join('')}</div>
        <div class="seg adm-tabs">${HRS.map(([h, l]) => `<button class="${this.mHours === h ? 'on' : ''}" data-action="adm-mhrs" data-v="${h}">${l}</button>`).join('')}</div>
        ${list.length ? list.map((m) => row(m, label(m))).join('') : '<div class="muted small">Không có trận nào trong khoảng này (hệ thống lưu mọi trận trong 3 ngày).</div>'}</div>`;
    };
    const explore = (m: AdminMatch) => {
      const id = String(m.mode).split('|')[1];
      const st = id ? stageById(id) : undefined;
      return st ? `Chương ${st.chapter + 1} ${CHAPTERS[st.chapter].name} · Màn ${st.index + 1} ${st.name}${st.boss ? ' (Trùm)' : ''}` : 'Thám hiểm (bản cũ, không rõ màn)';
    };
    const barrier = (m: AdminMatch) => {
      const [, name, pts, who] = String(m.mode).split('|');
      return name ? `Kết giới ${name}${pts ? ` (${pts} điểm)` : ''} · ${who === 'real' ? 'người chơi thật' : 'máy'}` : 'Phá kết giới (bản cũ, không rõ kết giới)';
    };
    const pvpL = (m: AdminMatch) => {
      const [, name, lv] = String(m.mode).split('|');
      return name ? `PvP với ${name}${lv ? ` (${lv})` : ''}` : 'PvP';
    };
    const pvp2L = (m: AdminMatch) => { const f = String(m.mode).split('|')[1]; return f ? `PvP đôi · đối thủ: ${f}` : 'PvP đôi'; };
    const endlessL = (m: AdminMatch) => `Vô Tận Dạ Hành · ${String(m.mode).split('|')[1] ?? 0} màn`;
    return sec(part(this.mTab), { explore, barrier, pvp: pvpL, pvp2: pvp2L, endless: endlessL }[this.mTab]);
  }

  // ---- Thống kê
  private blessView() {
    const head = `<div class="row"><b class="grow">Xăm cầu phúc chờ duyệt</b><button class="btn sm" data-action="adm-bless-load">Làm mới</button>${this.bless?.length ? `<button class="btn sm primary" data-action="adm-bless-all">Duyệt tất cả</button>` : ''}</div>`;
    if (!this.bless) return `<div class="panel">${head}<div class="muted small">Đang tải... (cần chạy phase7-blessing.sql trên Supabase)</div></div>`;
    const rw = Object.fromEntries(cloud.BLESS_ITEMS.map((b) => [b.id, b.reward]));
    return `<div class="panel">${head}${this.bless.length ? this.bless.map((b) => `<div class="adm-match"><span><b>${esc(b.username ?? 'khách')}</b> · ${esc(cloud.blessLabel(b.item))} <span class="muted small">(${rw[b.item]})</span></span><span class="muted small">${new Date(b.created_at).toLocaleString('vi-VN')}</span>
      <div class="row"><button class="btn sm primary" data-action="adm-bless-ok" data-id="${b.id}">Duyệt</button><button class="btn sm" data-action="adm-bless-no" data-id="${b.id}">Từ chối</button></div></div>`).join('') : '<div class="muted small">Không có yêu cầu nào đang chờ.</div>'}</div>`;
  }

  private statsView() {
    const s = this.stats;
    const head = `<div class="row"><b class="grow">Tổng quan</b><button class="btn sm" data-action="adm-stats">${s ? 'Làm mới' : 'Tải số liệu'}</button></div>`;
    const tabs = `<div class="seg adm-tabs adm-stat-tabs">${([['win', 'Tỉ lệ thắng'], ['use', 'Tỉ lệ dùng'], ['combo', 'Dùng cùng'], ['tier', 'Tier list']] as const).map(([k, l]) => `<button class="${this.sTab === k ? 'on' : ''}" data-action="adm-stab" data-v="${k}">${l}</button>`).join('')}</div>`;
    if (!s) return `<div class="panel">${head}</div><div class="panel">${tabs}${this.sTab === 'tier' ? this.tierView() : ''}</div>`;
    const ov = s.ov ?? {};
    const total = Number(ov.matches_total) || 0;
    const cell = (k: string, v: unknown) => `<div class="pf"><span class="muted small">${k}</span><b class="num">${v ?? 0}</b></div>`;
    const bar = (w: number, g: number) => `<span class="adm-bar"><i style="width:${Math.min(100, pct(w, g))}%"></i></span><b class="num">${pct(w, g)}%</b>`;
    let body = '';
    if (this.sTab === 'win') {
      const list = [...s.cards].sort((a, b) => pct(b.wins, b.games) - pct(a.wins, a.games) || b.games - a.games);
      body = `<b>Tỉ lệ thắng của từng thẻ</b>${list.length ? list.map((c) => `<div class="adm-card"><span class="nmx">${av(c.card_id)} ${esc(nm(c.card_id))}</span><span class="muted small num">${c.wins}/${c.games} trận</span>${bar(c.wins, c.games)}</div>`).join('') : '<div class="muted small">Chưa có dữ liệu.</div>'}`;
    } else if (this.sTab === 'use') {
      const list = [...s.cards].sort((a, b) => b.games - a.games);
      body = `<b>Tỉ lệ dùng (số trận có thẻ / tổng ${total} trận)</b>${list.length ? list.map((c) => `<div class="adm-card"><span class="nmx">${av(c.card_id)} ${esc(nm(c.card_id))}</span><span class="muted small num">${c.games} trận</span>${bar(c.games, total)}</div>`).join('') : '<div class="muted small">Chưa có dữ liệu.</div>'}`;
    } else if (this.sTab === 'tier') {
      body = this.tierView();
    } else {
      const list = this.combos[this.comboN];
      body = `<div class="row"><b class="grow">Thẻ hay dùng cùng nhau</b><div class="seg adm-tabs">${[1, 2, 3].map((n) => `<button class="${this.comboN === n ? 'on' : ''}" data-action="adm-combo" data-v="${n}">${n} thẻ</button>`).join('')}</div></div>
        ${!list ? '<div class="muted small">Đang tải...</div>' : list.length ? list.map((p) => `<div class="adm-card"><span class="nmx">${(p.cards as string[]).map((c) => av(c)).join('')} ${esc((p.cards as string[]).map(nm).join(' + '))}</span><span class="muted small num">${p.games} trận</span>${bar(p.wins, p.games)}</div>`).join('') : '<div class="muted small">Cần ít nhất 2 trận có cùng tổ hợp (chạy phase9-admin-v114.sql nếu chưa chạy).</div>'}
        <div class="muted small">Thanh = tỉ lệ thắng của tổ hợp. Xếp theo số trận dùng cùng nhau.</div>`;
    }
    return `<div class="panel">${head}<div class="pfgrid">${cell('Người chơi', ov.players)}${cell('Tổng số trận', ov.matches_total)}${cell('Trận 24 giờ', ov.matches_24h)}${cell('Đang chơi 24 giờ', ov.active_24h)}</div></div>
      <div class="panel">${tabs}${body}</div>`;
  }

  private tierView() {
    const buttons = (labels: Record<string, string>, selected: string, action: string, group: string) =>
      `<div class="adm-tier-filters" role="group" aria-label="${group}">${Object.entries(labels).map(([id, label]) =>
        `<button type="button" data-action="${action}" data-v="${id}" aria-pressed="${id === selected}">${label}</button>`).join('')}</div>`;
    const filters = buttons(TIER_SOURCES, this.tierSource, 'adm-tier-source', 'Cách xếp hạng') +
      buttons(TIER_TYPES, this.tierType, 'adm-tier-type', 'Loại thẻ');
    if (this.tierSource === 'theory') {
      const cards = rankTheoryCards(this.tierType).map(({ card, tier, score, points }) => {
        const breakdown = THEORY_CRITERIA.map(([label, max], i) => `${label} ${points[i]}/${max}`).join(' · ');
        return { card, tier, tip: `${card.name} · ${score}/100. ${card.short} · ${breakdown}` };
      });
      return `${filters}<div class="muted small">Chấm ở cấp ${THEORY_LEVEL} theo chỉ số và kỹ năng. Chạm hoặc rê chuột lên avatar để xem điểm.</div>${this.tierTable(cards)}`;
    }

    const matchFilters = filters + buttons(TIER_MODES, this.tierMode, 'adm-tier-mode', 'Chế độ đấu');
    const stats = this.tierStats;
    if (!stats || stats === 'loading') return matchFilters + '<div class="muted small" role="status">Đang tải tier list…</div>';
    if (stats === 'error') return matchFilters + '<div class="muted small" role="status">Không tải được tier list. Kiểm tra phase10-admin-card-tiers.sql trên Supabase rồi bấm Làm mới.</div>';

    const cards = rankCards(stats, this.tierType, this.tierMode);
    const since = new Date(stats.since).toLocaleDateString('vi-VN');
    return `${matchFilters}${this.tierTable(cards)}
      <div class="muted small">Dữ liệu từ ${since} · Điểm = 40% hiệu quả (thắng khi có thẻ so với không có) + 60% mức được chọn; hạng theo thứ tự xếp.</div>`;
  }

  private tierTable(cards: { card: CardDef; tier: (typeof CARD_TIERS)[number]; tip?: string }[]) {
    const rows = CARD_TIERS.map((tier) => {
      const avatars = cards.filter((row) => row.tier === tier)
        .map(({ card, tip }) => av(card.id, 'av', card.name, tip)).join('');
      return `<tr><th scope="row" data-tier="${tier}">${tier}</th><td><div class="adm-tier-avatars">${avatars}</div></td></tr>`;
    }).join('');
    return `<table class="adm-tier-table" aria-label="Tier list"><tbody>${rows}</tbody></table>`;
  }

  // ---- actions
  async handle(a: string, el: HTMLElement): Promise<void> {
    this.msg = '';
    try {
      if (a === 'adm-ce-pick') { this.ce = { id: (el as HTMLSelectElement).value, edit: {} }; }
      else if (a === 'adm-ce-row') { this.ce = { id: el.dataset.id!, edit: {} }; this.redraw(); document.querySelector('.ce-grid')?.scrollIntoView({ block: 'start' }); return; }
      else if (a === 'adm-ce-save' || a === 'adm-ce-reset') { this.busy = true; this.redraw(); await this.saveCard(a === 'adm-ce-reset'); }
      else if (a === 'adm-bulk') {
        const f = this.f, n = Number(f.amount) || 0, stageIds = CHAPTERS.flatMap((c) => c.stages.map((s) => s.id));
        const ops: Record<string, AdminOp | undefined> = {
          'gold+': { t: 'gold', n }, unlock: { t: 'card', id: f.card, unlock: true }, copies: { t: 'card', id: f.card, unlock: true, copies: Number(f.cardN) || 0 },
          level_all: { t: 'level_all', level: Number(f.level) || 1 }, unlock_all: { t: 'unlock_all' },
          chest: { t: 'chest', kind: f.chest as ChestKind, n: Number(f.chestN) || 0 },
          open_stage: { t: 'explore_open', to: f.stage || stageIds[0] }, open_all: { t: 'explore_open', to: 'all' },
        };
        const op = ops[el.dataset.op!];
        if (op && window.confirm('Gửi cho TẤT CẢ người chơi?')) {
          this.busy = true; this.redraw();
          const cnt = await cloud.adminSendOpAll(op, f.note.trim());
          this.msg = `Đã gửi cho ${cnt} người chơi.`;
        }
      }
      else if (a === 'adm-tab') { this.tab = el.dataset.v as 'users' | 'stats' | 'cards' | 'bulk' | 'bless'; if (this.tab === 'stats' && !this.stats) { await this.loadStats(); await this.loadCombo(); } if (this.tab === 'bulk' && this.ann === undefined) await this.loadAnn(); if (this.tab === 'bless') await this.loadBless(); if (this.tab === 'users' && !this.usersLoaded) await this.loadUsers(true); }
      else if (a === 'adm-bless-load') await this.loadBless();
      else if (a === 'adm-bless-ok' || a === 'adm-bless-no' || a === 'adm-bless-all') {
        const ids = a === 'adm-bless-all' ? (this.bless ?? []).map((b) => b.id) : [Number(el.dataset.id)];
        const n = await cloud.adminRpc('admin_blessing_decide', { ids, approve: a !== 'adm-bless-no' });
        this.msg = `${a === 'adm-bless-no' ? 'Đã từ chối' : 'Đã duyệt'} ${n} yêu cầu. Người chơi nhận thông báo khi mở game.`;
        await this.loadBless();
      }
      else if (a === 'adm-maintenance' && !this.busy) {
        const active = cloud.cloudState().maintenance;
        if (active !== null && (active || window.confirm('Bật bảo trì và đưa người chơi về màn hình chính?'))) {
          this.busy = true;
          this.redraw();
          await cloud.adminSetMaintenance(!active);
          this.msg = active ? 'Đã kết thúc bảo trì.' : 'Đã bật bảo trì.';
        }
      }
      else if (a === 'adm-find') await this.loadUsers(true);
      else if (a === 'adm-row') { this.rowAct = { id: el.dataset.id!, kind: el.dataset.k as 'warn' | 'wipe' | 'delete' }; this.f.warn = ''; }
      else if (a === 'adm-row-cancel') this.rowAct = null;
      else if (a === 'adm-row-do' && this.rowAct) {
        const u = this.users.find((x) => x.user_id === this.rowAct!.id);
        const kind = this.rowAct.kind;
        if (u) {
          if (kind === 'warn') {
            const why = this.f.warn.trim();
            if (!why) { this.msg = 'Nhập lý do cảnh báo.'; this.busy = false; this.redraw(); return; }
            await cloud.adminSendOp(u.user_id, { t: 'note' }, `Cảnh báo gian lận: ${why}`); this.f.warn = ''; this.msg = `Đã gửi cảnh báo cho ${u.username ?? 'khách'}.`;
          } else if (kind === 'wipe') { await cloud.adminWipeUser(u.user_id); this.msg = `Đã xóa dữ liệu của ${u.username}. Họ quay về tài khoản mới khi mở game.`; }
          else { await cloud.adminDeleteUser(u.user_id); this.msg = `Đã xóa tài khoản ${u.username}.`; await this.loadUsers(true); }
        }
        this.rowAct = null;
      }
      else if (a === 'adm-more') await this.loadUsers(false);
      else if (a === 'adm-warn' && this.sel) {
        const why = this.f.warn.trim();
        if (!why) { this.msg = 'Nhập lý do cảnh báo.'; }
        else { await cloud.adminSendOp(this.sel.user_id, { t: 'note' }, `Cảnh báo gian lận: ${why}`); this.f.warn = ''; this.msg = `Đã gửi cảnh báo cho ${this.sel.username ?? 'khách'}.`; }
      }
      else if ((a === 'adm-wipe' || a === 'adm-delete') && this.sel) {
        const u = this.sel;
        if (this.f.confirm.trim().toLowerCase() !== (u.username ?? '').toLowerCase()) { this.msg = 'Tên xác nhận chưa đúng.'; }
        else if (a === 'adm-wipe') { await cloud.adminWipeUser(u.user_id); this.msg = `Đã xóa dữ liệu của ${u.username}. Họ quay về tài khoản mới khi mở game.`; this.f.confirm = ''; }
        else { await cloud.adminDeleteUser(u.user_id); this.msg = `Đã xóa tài khoản ${u.username}.`; this.f.confirm = ''; this.sel = null; await this.loadUsers(true); }
      }
      else if (a === 'adm-pick') { this.f.confirm = ''; this.f.warn = ''; this.sel = this.users.find((u) => u.user_id === el.dataset.id) ?? null; this.matches = null; this.ucards = null;
        if (this.sel) { const id = this.sel.user_id; this.redraw(); const [m, c] = await Promise.all([cloud.adminRpc<AdminMatch[]>('admin_user_matches', { target: id }).catch(() => []), cloud.adminRpc('admin_user_cards', { target: id }).catch(() => ({}))]); if (this.sel?.user_id === id) { this.matches = m; this.ucards = c; } } }
      else if (a === 'adm-back') this.sel = null;
      else if (a === 'adm-stats') { this.combos = {}; await Promise.all([this.loadStats(), this.loadCombo(), this.sTab === 'tier' && this.tierSource === 'matches' ? this.loadTierStats() : Promise.resolve()]); }
      else if (a === 'adm-stab') {
        this.sTab = el.dataset.v as AdminPanel['sTab'];
        if (this.sTab === 'combo') await this.loadCombo();
        if (this.sTab === 'tier' && this.tierSource === 'matches' && this.tierStats === undefined) await this.loadTierStats();
      }
      else if (a === 'adm-tier-source') {
        this.tierSource = el.dataset.v as AdminPanel['tierSource'];
        if (this.tierSource === 'matches' && this.tierStats === undefined) await this.loadTierStats();
      }
      else if (a === 'adm-tier-type') this.tierType = el.dataset.v as TierCardFilter;
      else if (a === 'adm-tier-mode') this.tierMode = el.dataset.v as TierModeFilter;
      else if (a === 'adm-combo') { this.comboN = Number(el.dataset.v); await this.loadCombo(); }
      else if (a === 'adm-mtab') this.mTab = el.dataset.v as any;
      else if (a === 'adm-mhrs') this.mHours = Number(el.dataset.v);
      else if (a === 'adm-fmt') this.format(el.dataset.k!);
      else if (a === 'adm-ann-post') {
        if (!this.f.ann.trim()) this.msg = 'Chưa soạn nội dung.';
        else if (window.confirm('Đăng thông báo cho TẤT CẢ người chơi?')) { this.busy = true; this.redraw(); await cloud.adminAnnounce(this.f.ann); this.ann = undefined; this.msg = 'Đã đăng thông báo. Người chơi thấy khi vào menu.'; await this.loadAnn(); this.busy = false; }
      }
      else if (a === 'adm-ann-clear') { if (window.confirm('Tắt TẤT CẢ thông báo đang hiển thị?')) { this.busy = true; this.redraw(); for (const x of this.ann ?? []) await cloud.adminAnnounceOff(x.id); this.ann = []; this.msg = 'Đã tắt tất cả thông báo.'; } }
      else if (a === 'adm-ann-off') { this.busy = true; this.redraw(); await cloud.adminAnnounceOff(Number(el.dataset.id)); await this.loadAnn(); this.msg = 'Đã tắt thông báo.'; }
      else if (a === 'adm-op' && this.sel) {
        const f = this.f, n = Number(f.amount) || 0;
        const stageIds = CHAPTERS.flatMap((c) => c.stages.map((s) => s.id));
        const firstOf = (ci: number) => CHAPTERS[ci]?.stages[0].id;
        const ops: Record<string, AdminOp | undefined> = {
          'gold+': { t: 'gold', n }, 'gold-': { t: 'gold', n: -n }, 'gold=': { t: 'gold_set', n },
          unlock: { t: 'card', id: f.card, unlock: true }, copies: { t: 'card', id: f.card, unlock: true, copies: Number(f.cardN) || 0 },
          level: { t: 'card', id: f.card, level: Number(f.level) || 1 }, level_all: { t: 'level_all', level: Number(f.level) || 1 },
          chest: { t: 'chest', kind: f.chest as ChestKind, n: Number(f.chestN) || 0 },
          unlock_all: { t: 'unlock_all' },
          open_chapter: firstOf(Number(f.chapter)) ? { t: 'explore_open', to: firstOf(Number(f.chapter))! } : undefined,
          open_stage: { t: 'explore_open', to: f.stage || stageIds[0] },
          open_all: { t: 'explore_open', to: 'all' },
        };
        const op = ops[el.dataset.op!];
        if (op) {
          this.busy = true; this.redraw();
          await cloud.adminSendOp(this.sel.user_id, op, f.note.trim());
          this.msg = `Đã gửi cho ${this.sel.username ?? 'khách'}. Người chơi nhận khi mở game.`;
        }
      }
    } catch (e) { this.msg = cloud.adminErr(e); }
    this.busy = false;
    this.redraw();
  }

  /** First page (reset) or the next page of players; the search box filters on the server. */
  async loadUsers(reset: boolean) {
    const rows = await cloud.adminListAll(this.f.q.trim(), reset ? 0 : this.users.length);
    this.users = reset ? rows : [...this.users, ...rows];
    this.usersTotal = Number(rows[0]?.total ?? (reset ? rows.length : this.usersTotal)) || this.users.length;
    this.usersLoaded = true;
    await this.refreshPresence();
  }
  async refreshPresence(root?: HTMLElement) {
    const users = this.users;
    if (this.tab !== 'users' || this.sel || !users.length) return;
    const online = await cloud.adminPlayerPresence(users.map((u) => u.user_id)).catch(() => null);
    if (this.users !== users) return;
    this.onlineUsers = online ? new Set(online) : null;
    root?.querySelectorAll<HTMLElement>('[data-presence-id]').forEach((el) => {
      const presence = this.presenceOf(el.dataset.presenceId!);
      el.dataset.status = presence;
      el.textContent = presenceLabel[presence];
    });
  }
  private async loadAnn() { this.ann = await cloud.fetchAnnouncements(); }
  private async loadCombo() { const n = this.comboN; if (!this.combos[n]) this.combos[n] = (await cloud.adminRpc('admin_combo_stats', { sz: n, min_games: 2 }).catch(() => [])) ?? []; }
  private async loadTierStats() {
    if (this.tierStats === 'loading') return;
    this.tierStats = 'loading';
    this.redraw();
    this.tierStats = await cloud.adminRpc<TierStats>('admin_card_tiers').catch(() => 'error' as const);
  }
  /** Wrap the selected text of the announcement box in markup. */
  private format(k: string) {
    const ta = document.querySelector<HTMLTextAreaElement>('textarea[data-k="ann"]');
    const [a, b] = ta ? [ta.selectionStart, ta.selectionEnd] : [this.f.ann.length, this.f.ann.length];
    const t = this.f.ann, sel = t.slice(a, b) || 'chữ';
    const wrap: Record<string, [string, string]> = { b: ['**', '**'], i: ['__', '__'], big: ['^^', '^^'], red: ['{red|', '}'], blue: ['{blue|', '}'], green: ['{green|', '}'], gold: ['{gold|', '}'] };
    const [l, r] = wrap[k];
    this.f.ann = t.slice(0, a) + l + sel + r + t.slice(b);
  }
  private async loadBless() { this.bless = await cloud.adminRpc('admin_blessing_list'); }

  private async loadStats() {
    const [ov, cards] = await Promise.all([cloud.adminRpc('admin_overview'), cloud.adminRpc('admin_card_stats')]);
    this.stats = { ov: ov?.[0], cards, pairs: [] };
  }
}
