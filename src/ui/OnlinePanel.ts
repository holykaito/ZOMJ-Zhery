// Xếp hạng + Hội chợ (xin / cho thẻ) screens, kept out of App.ts. Data comes from core/online.ts.
import { CARDS, getCard } from '../data/cards';
import { COIN } from './icons';
import { cardArtUrl } from './cardArt';
import * as cloud from '../core/cloud';
import * as on from '../core/online';
import { load } from '../core/storage';
import * as en from '../endless/store';
import { BLESSING_MAP } from '../endless/blessings';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nm = (id: string) => { try { return getCard(id).name; } catch { return id; } };
const rar = (id: string) => { try { return getCard(id).rarity; } catch { return 'N'; } };
export const avatarHtml = (src: string | null | undefined, name: string, cls = '') =>
  src ? `<img class="avt ${cls}" src="${esc(src)}" alt=""/>` : `<span class="avt ${cls}"><b>${esc((name || '?').slice(0, 1).toUpperCase())}</b></span>`;
const thumb = (id: string, extra = '') => `<span class="ct r-${rar(id)}" data-tip="${esc(nm(id))}"><img src="${cardArtUrl(id)}" alt=""/>${extra}</span>`;

const RANKS: { k: on.RankKind; label: string; unit: string }[] = [
  { k: 'level', label: 'Cấp độ', unit: 'EXP' }, { k: 'barrier', label: 'Kết giới', unit: 'điểm' }, { k: 'wins', label: 'Chiến thắng', unit: 'trận' },
  { k: 'cards', label: 'Sưu tầm', unit: 'thẻ' }, { k: 'pvp', label: 'PvP', unit: 'điểm' },
  { k: 'ew' as on.RankKind, label: 'Vô Tận tuần', unit: 'đợt' }, { k: 'ea' as on.RankKind, label: 'Vô Tận kỷ lục', unit: 'đợt' },
];
const isEn = (k: string) => k === 'ew' || k === 'ea';
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class OnlinePanel {
  private kind: on.RankKind = 'level';
  private board: on.RankRow[] | null = null;
  private eboard: en.BoardRow[] | null = null;
  private edetail: en.BoardRow | null = null;
  private claimMsg = '';
  private who: { loading: boolean; p: on.PlayerCard | null } | null = null;
  private tab: 'give' | 'ask' = 'give';
  private asks: on.OpenAsk[] | null = null;
  private mine: on.Ask[] = [];
  private f = { q: '', card: '', qty: '1' };
  private msg = '';
  private busy = false;
  private err = false;

  constructor(private redraw: () => void) {}
  setField(k: string, v: string) { (this.f as Record<string, string>)[k] = v; }

  private guard(): string { return cloud.isUser() ? '' : '<div class="panel center muted">Cần đăng nhập tài khoản để dùng tính năng này.</div>'; }

  // ------------------------------------------------------------------ Xếp hạng
  openRank() { this.board = null; this.eboard = null; this.err = false; this.who = null; this.edetail = null; void this.loadBoard(); if (cloud.isUser()) void en.claimWeekly().then((r) => { if (r) { this.claimMsg = `Thưởng Vô Tận tuần trước: hạng ${r.rank} – đã nhận 1 rương ${r.chest}${r.title ? ' và danh hiệu tuần' : ''}.`; this.redraw(); } }); }
  private async loadBoard() {
    if (!cloud.isUser()) return;
    try {
      if (isEn(this.kind)) { this.eboard = await en.fetchBoard(this.kind === 'ew' ? 'week' : 'all'); this.err = false; }
      else { await on.pushRank(true); this.board = await on.fetchBoard(this.kind); this.err = false; }
    } catch { if (isEn(this.kind)) this.eboard = []; else this.board = []; this.err = true; }
    this.redraw();
  }
  renderRank(header: string) {
    const me = cloud.myUid();
    const cur = RANKS.find((r) => r.k === this.kind)!;
    const rows = this.board;
    const erows = this.eboard;
    const list = isEn(this.kind) ? (!cloud.isUser() ? this.guard() : erows === null ? '<div class="panel center muted">Đang tải…</div>' : this.err ? '<div class="panel center muted">Chưa tải được bảng Vô Tận (đã chạy phase14-endless.sql chưa?).</div>' : !erows.length ? '<div class="panel center muted">Chưa có ai trên bảng.</div>'
      : `<div class="panel rk-list">${erows.map((r) => `<button class="rk-row ${r.user_id === me ? 'me' : ''}" data-action="rk-en" data-v="${r.user_id}"><b class="num rk-no">#${r.rank}</b>${avatarHtml(r.avatar, r.name, 'sm')}<span class="rk-nm">${esc(r.name)}<i class="muted small">${r.bosses} Boss · ${mmss(r.time)} · ${new Date(r.at).toLocaleDateString('vi-VN')}</i></span><b class="num rk-val">${r.waves} <small>đợt</small></b></button>`).join('')}</div>`)
      : !cloud.isUser() ? this.guard() : rows === null ? '<div class="panel center muted">Đang tải…</div>'
      : this.err ? '<div class="panel center muted">Chưa tải được bảng xếp hạng (đã chạy phase4-social.sql chưa?).</div>'
      : !rows.length ? '<div class="panel center muted">Chưa có ai trên bảng.</div>'
      : `<div class="panel rk-list">${rows.map((r, i) => `${i && r.rank - rows[i - 1].rank > 1 ? '<div class="muted small center">…</div>' : ''}<button class="rk-row ${r.user_id === me ? 'me' : ''}" data-action="rk-who" data-v="${r.user_id}">
          <b class="num rk-no">#${r.rank}</b>${avatarHtml(r.avatar, r.name, 'sm')}<span class="rk-nm">${esc(r.name)}<i class="muted small">Cấp ${r.level}</i></span><b class="num rk-val">${r.val} <small>${this.kind === 'cards' ? 'loại' : cur.unit}</small>${this.kind === 'cards' ? `<small class="rk-sub">${r.extra ?? 0} thẻ</small>` : ''}</b></button>`).join('')}</div>`;
    return `<div class="screen">${header}<div class="scroll pad profile">
      <div class="seg rk-tabs">${RANKS.map((r) => `<button class="${r.k === this.kind ? 'on' : ''}" data-action="rk-tab" data-v="${r.k}">${r.label}</button>`).join('')}</div>${this.claimMsg ? `<div class="panel center">${esc(this.claimMsg)}</div>` : ''}${list}</div>${this.whoModal()}${this.enModal()}</div>`;
  }
  private enModal() {
    const r = this.edetail;
    if (!r) return '';
    const row = (ids: string[]) => `<div class="ct-row">${ids.map((id) => thumb(id)).join('')}</div>`;
    const bl = Object.entries(r.blessings ?? {}).filter(([, n]) => n > 0).map(([id, n]) => `${BLESSING_MAP[id]?.icon ?? ''} ${esc(BLESSING_MAP[id]?.name ?? id)}${n > 1 ? ` ×${n}` : ''}`).join(' · ') || '—';
    const aw = Object.entries(r.awake ?? {}).filter(([, n]) => n > 0).map(([id, n]) => `✨${esc(nm(id))}${n > 1 ? ` ×${n}` : ''}`).join(' · ') || '—';
    const hist = (Array.isArray(r.history) ? r.history as { wave: number; before: string[]; after: string[]; replaced: number }[] : []).map((h) => `<div class="small">Sau đợt ${h.wave}: thay ${h.replaced} thẻ${h.replaced ? ` (${h.before.filter((x) => !h.after.includes(x)).map(nm).join(', ')} → ${h.after.filter((x) => !h.before.includes(x)).map(nm).join(', ')})` : ''}</div>`).join('') || '<div class="muted small">Không đổi thẻ.</div>';
    return `<div class="modal enter" data-action="rk-close"><div class="sheet who" data-stop="1"><div class="who-head">${avatarHtml(r.avatar, r.name, 'lg')}<div><b class="ttl">${esc(r.name)}</b><div class="muted">${r.waves} đợt · ${r.bosses} Boss · ${mmss(r.time)} · ${new Date(r.at).toLocaleDateString('vi-VN')}</div></div></div>
      <div class="who-sec"><b>Bộ bài khởi đầu</b>${row(r.deck_start ?? [])}</div><div class="who-sec"><b>Bộ bài cuối lượt</b>${row(r.deck_end ?? [])}</div>
      <div class="who-sec"><b>Thay đổi bộ bài</b>${hist}</div><div class="who-sec"><b>Phúc Linh</b><div class="small">${bl}</div></div><div class="who-sec"><b>Thẻ Thức Tỉnh</b><div class="small">${aw}</div></div>
      <button class="btn sm" data-action="rk-close"><span>Đóng</span></button></div></div>`;
  }
  private whoModal() {
    if (!this.who) return '';
    const p = this.who.p;
    const cards = (ids: string[], none: string) => ids.length ? `<div class="ct-row">${ids.map((id) => thumb(id)).join('')}</div>` : `<div class="muted small">${none}</div>`;
    const body = this.who.loading ? '<div class="muted center">Đang tải…</div>' : !p ? '<div class="muted center">Không có dữ liệu.</div>' : `
      <div class="who-head">${avatarHtml(p.avatar, p.name, 'lg')}<div><b class="ttl">${esc(p.name)}</b><div class="muted">Cấp ${p.level} · ${p.xp} EXP</div></div></div>
      <div class="who-grid"><div><span class="muted small">Chiến thắng</span><b class="num">${p.wins}</b></div><div><span class="muted small">Điểm kết giới</span><b class="num">${p.barrier}</b></div>
        <div><span class="muted small">Thẻ đã mở</span><b class="num">${p.cards}</b></div><div><span class="muted small">Điểm PvP</span><b class="num">${p.pvp_games ? p.pvp_rating : '-'}</b></div></div>
      <div class="who-sec"><b>Thẻ dùng nhiều</b>${cards(p.top_cards ?? [], 'Chưa có dữ liệu.')}</div>
      <div class="who-sec"><b>Thẻ yêu thích</b>${cards(p.favs ?? [], 'Chưa chọn.')}</div>`;
    return `<div class="modal enter" data-action="rk-close"><div class="sheet who" data-stop="1">${body}<button class="btn sm" data-action="rk-close"><span>Đóng</span></button></div></div>`;
  }

  // ------------------------------------------------------------------ Hội chợ
  openMarket() { this.asks = null; this.msg = ''; void this.loadMarket(true); }
  private async loadMarket(claimToo = false) {
    if (!cloud.isUser()) return;
    try {
      if (claimToo) { const n = await on.claim(); if (n.length) this.msg = n.join(' · '); }
      [this.asks, this.mine] = await Promise.all([on.openAsks(), on.myAsks()]);
      this.err = false;
    } catch { this.asks = []; this.err = true; }
    this.redraw();
  }

  async handle(a: string, el: HTMLElement) {
    const v = el.dataset.v ?? '';
    if (a === 'rk-tab') { this.kind = v as on.RankKind; this.board = null; this.eboard = null; void this.loadBoard(); this.redraw(); return; }
    if (a === 'rk-close') { this.who = null; this.edetail = null; this.redraw(); return; }
    if (a === 'rk-en') { this.edetail = this.eboard?.find((x) => x.user_id === v) ?? null; this.redraw(); return; }
    if (a === 'rk-who') {
      this.who = { loading: true, p: null }; this.redraw();
      try { this.who.p = await on.fetchPlayer(v); } catch { /* ignore */ }
      if (this.who) this.who.loading = false;
      this.redraw(); return;
    }
    if (this.busy) return;
    if (a === 'mk-tab') { this.tab = v as 'give' | 'ask'; this.msg = ''; this.redraw(); return; }
    if (a === 'mk-reload') { this.asks = null; this.redraw(); void this.loadMarket(true); return; }
    if (a === 'mk-pick') { this.f.card = v; this.f.qty = '1'; this.redraw(); return; }
    this.busy = true;
    try {
      if (a === 'mk-give') {
        const ask = this.asks?.find((x) => x.id === Number(el.dataset.id));
        if (ask) this.msg = await on.give(ask, v === 'max' ? 999 : 1);
      } else if (a === 'mk-ask') this.msg = (await on.ask(this.f.card, (() => { const c = CARDS.find((x) => x.id === this.f.card); return c ? on.ASK_MAX[c.rarity] : 1; })())) || 'Đã đăng xin thẻ.';
    } finally { this.busy = false; }
    await this.loadMarket();
  }

  renderMarket(header: string) {
    const body = !cloud.isUser() ? this.guard() : this.asks === null ? '<div class="panel center muted">Đang tải…</div>'
      : this.err ? '<div class="panel center muted">Chưa tải được Hội chợ (đã chạy phase4-social.sql chưa?).</div>' : this.tab === 'give' ? this.giveView() : this.askView();
    return `<div class="screen">${header}<div class="scroll pad profile">
      <div class="seg adm-tabs"><button class="${this.tab === 'give' ? 'on' : ''}" data-action="mk-tab" data-v="give">Cho thẻ</button><button class="${this.tab === 'ask' ? 'on' : ''}" data-action="mk-tab" data-v="ask">Xin thẻ</button></div>
      ${this.msg ? `<div class="panel accmsg">${esc(this.msg)}</div>` : ''}${body}</div></div>`;
  }

  /** the list under the search box (also refreshed alone while typing) */
  giveList() {
    const q = this.f.q.trim().toLowerCase(), d = load();
    const rows = (this.asks ?? []).filter((l) => !q || nm(l.card).toLowerCase().includes(q) || l.name.toLowerCase().includes(q));
    if (!rows.length) return '<div class="muted small center">Hôm nay chưa có ai xin thẻ.</div>';
    rows.sort((a, b) => Number(a.got >= a.qty) - Number(b.got >= b.qty));
    return rows.map((l) => {
      const have = d.collection[l.card]?.copies ?? 0, need = l.qty - l.got;
      return `<div class="mk-row">${thumb(l.card)}<div class="mk-info"><b>${esc(nm(l.card))}</b><span class="muted small">${avatarHtml(l.avatar, l.name, 'xs')} ${esc(l.name)} · đã có ${l.got}/${l.qty}</span>
        <span class="mk-bar"><i style="width:${Math.round((l.got / l.qty) * 100)}%"></i></span></div>
        <div class="mk-act">${l.mine ? '<span class="muted small">Kèo của bạn</span>' : need < 1 ? '<span class="muted small">Đã đủ thẻ</span>' : `<span class="muted small">${COIN} ${l.gold}/bản</span>
        <button class="btn sm" data-action="mk-give" data-id="${l.id}" data-v="1" ${have < 1 ? 'disabled' : ''}><span>Cho 1</span></button>
        ${need > 1 ? `<button class="btn sm" data-action="mk-give" data-id="${l.id}" data-v="max" ${have < 1 ? 'disabled' : ''}><span>Cho ${Math.min(have, need) || need}</span></button>` : ''}
        <span class="muted small">Bạn có ${have}</span>`}</div></div>`;
    }).join('');
  }
  private giveView() {
    return `<div class="panel"><div class="muted small">Cho thẻ không giới hạn. Mỗi bản cho đi bạn nhận vàng theo độ hiếm (N 5, R 15, SR 40, SSR 100).</div>
      <div class="row"><input class="search grow" placeholder="Tìm thẻ hoặc người chơi" value="${esc(this.f.q)}" data-action="mk-q"/><button class="btn sm" data-action="mk-reload"><span>Tải lại</span></button></div>
      <div class="mk-list" id="mk-list">${this.giveList()}</div></div>`;
  }

  private askView() {
    const d = load();
    const taken = new Set(this.mine.map((m) => m.card));
    const owned = CARDS.filter((c) => d.collection[c.id].owned && !taken.has(c.id));
    const cur = owned.find((c) => c.id === this.f.card) ?? null;
    const max = cur ? on.ASK_MAX[cur.rarity] : 1;
    const left = on.ASK_PER_DAY - this.mine.length;
    return `<div class="panel"><b>Xin thẻ (còn ${left}/${on.ASK_PER_DAY} lượt hôm nay)</b>
      <div class="muted small">Chỉ xin được thẻ đã có. Số bản tối đa: N ${on.ASK_MAX.N} · R ${on.ASK_MAX.R} · SR ${on.ASK_MAX.SR} · SSR ${on.ASK_MAX.SSR}.</div>
      ${left > 0 ? `<div class="ct-grid">${owned.map((c) => `<button class="ctb ${cur?.id === c.id ? 'on' : ''}" data-action="mk-pick" data-v="${c.id}">${thumb(c.id)}<small>${esc(c.name)}</small></button>`).join('')}</div>
      ${cur ? `<button class="btn primary" data-action="mk-ask"><span>Xin ${max} ${esc(cur.name)}</span></button>` : '<div class="muted small">Chọn một thẻ ở trên.</div>'}` : '<div class="muted small">Hôm nay bạn đã dùng hết lượt xin.</div>'}</div>
      <div class="panel"><b>Kèo xin hôm nay</b>${this.mine.length ? this.mine.map((m) => `<div class="mk-row">${thumb(m.card)}<div class="mk-info"><b>${esc(nm(m.card))}</b><span class="muted small">Đã nhận ${m.got}/${m.qty}</span><span class="mk-bar"><i style="width:${Math.round((m.got / m.qty) * 100)}%"></i></span></div></div>`).join('') : '<div class="muted small">Chưa có.</div>'}
        <div class="muted small">Thẻ được cho sẽ vào túi khi bạn mở game hoặc mở lại Hội chợ.</div></div>`;
  }
}
