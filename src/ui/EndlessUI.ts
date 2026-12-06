// Vô Tận Dạ Hành: screens (menu, rules, rewards, result) and the in-battle DOM layer (top strip, blessing / boss reward /
// deck adjustment popups). Game logic stays in src/endless/*; this file only reads the controller and calls its choice methods.
import { getCard, CARDS } from '../data/cards';
import { cardRoles, ROLES, ROLE_BY_ID, type RoleId } from '../cards/Roles';
import { activeDeck, load, owns } from '../core/storage';
import { cardArtUrl } from './cardArt';
import { CHESTS } from '../data/config';
import { chestChip } from './rewardUi';
import { COIN } from './icons';
import { generateWave, themeNames } from '../endless/waves';
import { BLESSING_MAP, RARITY_LABEL, maxStacks, type BlessingDef } from '../endless/blessings';
import { ENDLESS } from '../endless/config';
import { endlessSave, nextMilestone, goldFor, type Payout } from '../endless/store';
import type { EndlessController } from '../endless/controller';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const nm = (id: string) => { try { return getCard(id).name; } catch { return id; } };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const TYPES: Record<string, string> = { shikigami: 'Thức Thần', totem: 'Đại Linh', spell: 'Phép Thuật' };

export interface EndlessActions {
  start(): void;
  resume(): void;
  chooseDeck(): void;
  rank(): void;
  back(): void;
  leave(): void;
}

export class EndlessUI {
  private modal: '' | 'rules' | 'rewards' | 'confirm' | 'stats' = '';
  /** result screen data */
  result: { sum: ReturnType<EndlessController['summary']>; pay: Payout; submitted: boolean | null; rank: string } | null = null;
  private ctl: EndlessController | null = null;
  private hud: HTMLElement | null = null;
  private host: HTMLElement | null = null;
  private timer = 0;
  private offs: (() => void)[] = [];
  // deck adjustment working state
  private work: string[] = [];
  private pick = -1;
  private filt = { type: '', role: '', rar: '', cost: 0 };
  private awakePick = '';
  private shown = '';

  constructor(private root: HTMLElement, private act: EndlessActions, private rerender: () => void) {
    document.addEventListener('click', (e) => this.onClick(e));
  }

  // ================================================================== main screen
  screen(header: string) {
    const e = endlessSave();
    const d = load();
    const best = e.best?.waves ?? 0;
    const next = nextMilestone(best);
    const run = e.run;
    const cap = ENDLESS.reward.dailyGoldCap;
    const deck = activeDeck().cards;
    return `<div class="screen en-screen">${header}<div class="scroll pad">
      <div class="panel en-hero"><h2>Vô Tận Dạ Hành</h2>
        <p>Bảo vệ Đền Chính trước những đợt Bách Quỷ không ngừng, phá hủy Quỷ Môn và xây dựng đội hình sinh tồn mạnh nhất.</p>
        <div class="en-stats">
          <div><span>Kỷ lục</span><b class="num">${best ? `${best} đợt` : '—'}</b></div>
          <div><span>Tuần này</span><b class="num">${e.weekly.best ? `${e.weekly.best.waves} đợt` : '—'}</b></div>
          <div><span>Mốc kế</span><b class="num">${next ? `Đợt ${next.wave}` : 'Đã đủ'}</b>${next ? `<i>${esc(CHESTS[next.chest].name)}</i>` : ''}</div>
          <div><span>Vàng hôm nay</span><b class="num">${e.daily.gold}/${cap}</b></div>
        </div>
        <div class="muted small center">Bản đồ thử thách: Bình An Kinh (cố định) · Phiên bản cân bằng ${ENDLESS.version}</div>
      </div>
      <div class="panel">
        <b>Bộ bài hiện tại</b>
        <div class="en-deck">${deck.map((id) => `<span class="en-chip r-${getCard(id).rarity}"><img src="${cardArtUrl(id)}" alt=""/><b>${getCard(id).cost}</b></span>`).join('')}</div>
      </div>
      ${run ? `<div class="panel en-save"><b>Tiến trình đang lưu</b><div>Đang ở đợt <b class="num">${run.wave}</b> · đã qua <b class="num">${run.stats.waves}</b> đợt · ${run.ranked ? 'tính xếp hạng' : '<span class="muted">không tính xếp hạng</span>'}</div></div>` : ''}
      <div class="en-btns">
        ${run ? '<button class="btn primary" data-en="resume"><span>Tiếp tục</span></button>' : ''}
        <button class="btn ${run ? '' : 'primary'}" data-en="start"><span>${run ? 'Bắt đầu mới' : 'Bắt đầu'}</span></button>
        <button class="btn" data-en="deck"><span>Chọn bộ bài</span></button>
        <button class="btn" data-en="rank"><span>Bảng xếp hạng</span></button>
        <button class="btn" data-en="rules"><span>Luật chơi</span></button>
        <button class="btn" data-en="rewards"><span>Phần thưởng</span></button>
      </div>
      <div class="muted small center">Không tốn vé hay vật phẩm. Cường hóa chỉ có tác dụng trong lượt chơi, không đổi thẻ của bạn. Vàng hôm nay: ${d.gold}</div>
    </div>${this.screenModal()}</div>`;
  }

  private screenModal() {
    const m = this.modal;
    if (!m || m === 'stats') return '';
    let body = '';
    if (m === 'rules') {
      body = `<h2>Luật chơi</h2><div class="en-text">
        <p>• Bảo vệ <b>Đền Chính</b>. Lượt chơi kết thúc khi Đền Chính bị phá. Không giới hạn số đợt.</p>
        <p>• AI không có đền: nó có hai <b>Cổng Quỷ Môn</b> triệu hồi quân. Phá cổng để gián đoạn triệu hồi (cổng tái tạo sau ${ENDLESS.portal.respawnSecs}s, bảo hộ ${ENDLESS.portal.protectSecs}s). Không cần phá cổng để qua đợt; sau ${ENDLESS.portal.lockAfter}s cổng không thể bị phá thêm.</p>
        <p>• Qua đợt khi AI đã triệu hồi hết và bạn diệt sạch quân (kể cả Tinh Anh, Boss và công trình phụ trợ). Sau ${ENDLESS.rage.after}s địch Cuồng Bạo: +${Math.round(ENDLESS.rage.step * 100)}% ATK mỗi ${ENDLESS.rage.every}s.</p>
        <p>• Mỗi 5 đợt có Tinh Anh (trừ đợt Boss), mỗi 10 đợt có Boss. HP đền, Thức Thần còn sống và Quỷ Hỏa được giữ qua các đợt.</p>
        <p>• Sau mỗi ${ENDLESS.blessingEvery} đợt chọn 1 trong 3 <b>Phúc Linh</b>. Sau mỗi 10 đợt chọn phần thưởng Boss (đợt Boss) và được <b>Chỉnh Đốn Đội Hình</b>: đổi tối đa ${ENDLESS.maxCardReplacements} thẻ.</p>
        <p>• Sau mỗi 5 đợt có ${Math.round(ENDLESS.eventChance * 100)}% xuất hiện một biến cố cho đợt kế tiếp.</p>
        <p>• Phúc Linh, biến cố và thức tỉnh chỉ có hiệu lực trong lượt chơi này, không đổi dữ liệu thẻ.</p>
        <p>• Xếp hạng: nhiều đợt hơn &gt; thời gian chiến đấu ngắn hơn &gt; HP Đền Chính cao hơn &gt; đạt sớm hơn. Tải lại giữa đợt sẽ không tính xếp hạng.</p></div>`;
    } else if (m === 'rewards') {
      const R = ENDLESS.reward;
      body = `<h2>Phần thưởng</h2><div class="en-text">
        <p><b>Vàng mỗi lượt:</b> tăng theo số đợt, Tinh Anh và Boss (ví dụ 10 đợt ≈ ${goldFor(10, 1, 1)}, 30 đợt ≈ ${goldFor(30, 6, 3)}). Tối đa ${R.dailyGoldCap}/ngày, reset 00:00 giờ Việt Nam. Hết giới hạn vẫn chơi và lên bảng xếp hạng.</p>
        <p><b>Mốc lần đầu</b> (mỗi tài khoản một lần):</p>
        <div class="en-ms">${ENDLESS.milestones.map((x) => `<span class="${endlessSave().claimed.includes(x.wave) ? 'done' : ''}">Đợt ${x.wave}: ${esc(CHESTS[x.chest].name)}</span>`).join('')}</div>
        <p><b>Bảng xếp hạng tuần</b> (cần ≥ ${R.minWavesWeekly} đợt):</p>
        <div class="en-ms"><span>Top 1: Rương kim cương + danh hiệu tuần (chưa có khung đại diện, sẽ bổ sung)</span><span>Top 2–3: Rương kim cương</span><span>Top 4–10: Rương vàng</span><span>Top 11–50: Rương bạc</span><span>Top 51–100: Rương đồng</span></div>
        <p class="muted small">Phần thưởng tuần được nhận ở màn Bảng xếp hạng Vô Tận sau khi tuần kết thúc.</p></div>`;
    } else if (m === 'confirm') {
      body = `<h2>Bắt đầu lượt mới?</h2><p>Tiến trình đang lưu sẽ bị bỏ.</p><div class="en-row"><button class="btn primary" data-en="start-yes"><span>Bắt đầu mới</span></button><button class="btn" data-en="close"><span>Hủy</span></button></div>`;
    }
    return `<div class="modal enter" data-en="close"><div class="sheet" data-stop="1">${body}<button class="btn sm" data-en="close"><span>Đóng</span></button></div></div>`;
  }

  // ================================================================== result screen
  resultScreen() {
    const r = this.result;
    if (!r) return '<div class="screen"></div>';
    const s = r.sum, st = s.stats, p = r.pay;
    const cards = Object.entries(st.byCard).sort((a, b) => (b[1].dmg + b[1].kills * 50) - (a[1].dmg + a[1].kills * 50));
    const stat = (k: string, v: string | number) => `<div><span>${k}</span><b class="num">${v}</b></div>`;
    const bl = Object.entries(s.blessings).filter(([, n]) => n > 0).map(([id, n]) => `<span class="en-bl ${BLESSING_MAP[id]?.rarity}" data-tip="${esc(BLESSING_MAP[id]?.desc ?? '')}">${BLESSING_MAP[id]?.icon ?? '?'} ${esc(BLESSING_MAP[id]?.name ?? id)}${n > 1 ? ` ×${n}` : ''}</span>`).join('') || '<span class="muted small">Chưa có.</span>';
    const aw = Object.entries(s.awake).filter(([, n]) => n > 0).map(([id, n]) => `<span class="en-bl legend">✨ ${esc(nm(id))}${n > 1 ? ` ×${n}` : ''}</span>`).join('');
    return `<div class="screen en-screen"><div class="scroll pad">
      <div class="panel en-hero"><h2>Kết thúc lượt</h2>
        <div class="en-big"><b class="num">${s.waves}</b><span>đợt hoàn thành</span></div>
        <div class="center">${s.waves > 0 ? `Thất bại ở đợt ${s.failedWave}` : 'Chưa qua được đợt nào'}${p.record ? ' · <b class="en-new">Kỷ lục mới!</b>' : ''}${p.weeklyRecord ? ' · <b class="en-new">Kỷ lục tuần!</b>' : ''}</div>
        <div class="en-stats">
          ${stat('Kỷ lục cá nhân', endlessSave().best?.waves ?? 0)}${stat('Thứ hạng', esc(r.rank))}${stat('Thời gian chiến đấu', mmss(s.time))}${stat('Boss đã hạ', s.bosses)}${stat('Cổng Quỷ Môn đã phá', s.portals)}${stat('Tinh Anh đã hạ', s.elites)}
        </div></div>
      <div class="panel"><b>Phần thưởng</b>
        <div class="en-pay"><span>${COIN} <b class="num">+${p.gold}</b> vàng${p.capped ? ` <i class="muted small">(chạm giới hạn ngày, lẽ ra ${p.goldRaw})</i>` : ''}</span>
        ${p.chests.map((c) => `<span>${chestChip(c.chest)} Mốc đợt ${c.wave}</span>`).join('')}</div>
        ${s.ranked ? '' : '<div class="muted small">Lượt này không tính xếp hạng (đã tải lại giữa đợt).</div>'}
        ${r.submitted === false && s.ranked ? '<div class="muted small">Chưa gửi được thành tích lên bảng xếp hạng (cần đăng nhập và chạy phase14-endless.sql).</div>' : ''}</div>
      <div class="panel"><b>Phúc Linh đã nhận</b><div class="en-bls">${bl}</div>${aw ? `<b>Thẻ đã Thức Tỉnh</b><div class="en-bls">${aw}</div>` : ''}
        ${s.history.length ? `<b>Chỉnh Đốn Đội Hình</b>${s.history.map((h) => `<div class="small">Sau đợt ${h.wave}: thay ${h.replaced} thẻ${h.replaced ? ` (${h.before.filter((id) => !h.after.includes(id)).map(nm).join(', ')} → ${h.after.filter((id) => !h.before.includes(id)).map(nm).join(', ')})` : ''}</div>`).join('')}` : ''}</div>
      <div class="panel"><b>Đóng góp từng thẻ</b>
        <div class="en-cards">${cards.map(([id, c]) => `<div class="en-crow"><img src="${cardArtUrl(id)}" alt=""/><span>${esc(nm(id))}</span><i class="num">Dùng ${c.plays}</i><i class="num">ST ${Math.round(c.dmg)}</i><i class="num">Công trình ${Math.round(c.bld)}</i><i class="num">Hạ ${c.kills}</i></div>`).join('') || '<span class="muted small">Chưa có dữ liệu.</span>'}</div>
        <div class="en-stats">${stat('Tổng sát thương', Math.round(st.damage))}${stat('Sát thương công trình AI', Math.round(st.bldDamage))}${stat('Tổng hồi phục', Math.round(st.healed))}${stat('Khiên hấp thụ', Math.round(st.shieldAbsorbed))}${stat('Thời gian khống chế', `${Math.round(st.ccSecs)}s`)}${stat('Quỷ Hỏa đã dùng', Math.round(st.elixirSpent))}${stat('Đại Linh AI đã phá', st.totemKills)}${stat('Công trình Boss đã phá', st.structKills)}${stat('Tổng thời gian cổng bị vô hiệu', `${Math.round(st.portalDownSecs)}s`)}</div>
        <div class="muted small">Hồi phục, khiên và khống chế được ghi theo tổng cả trận (chưa tách theo từng thẻ).</div></div>
      <div class="en-btns">
        <button class="btn primary" data-en="again"><span>Chơi lại</span></button>
        <button class="btn" data-en="deck"><span>Đổi bộ bài</span></button>
        <button class="btn" data-en="rank"><span>Bảng xếp hạng</span></button>
        <button class="btn" data-en="back"><span>Quay về</span></button>
      </div>
    </div></div>`;
  }

  // ================================================================== in battle
  attach(ctl: EndlessController, best: number) {
    this.detach();
    this.ctl = ctl;
    this.shown = '';
    const hud = document.createElement('div');
    hud.id = 'en-hud';
    hud.innerHTML = `<div class="l1"><b class="wv"></b><span class="th"></span><span class="left"></span><span class="tm"></span><span class="bs"></span><button class="nx" data-en="next">Đợt tiếp theo ▶</button></div>
      <div class="l2"><span class="pt p0"><i></i><em></em></span><span class="pt p1"><i></i><em></em></span><span class="ev"></span><span class="bls"></span></div>
      <div class="l3"><span class="bn"></span><span class="bb"><i></i></span></div>`;
    document.body.appendChild(hud);
    const bb = document.createElement('button');
    bb.id = 'en-bl'; bb.dataset.en = 'bl-list';
    document.body.appendChild(bb);
    const bn = document.createElement('div');
    bn.id = 'en-banner';
    document.body.appendChild(bn);
    this.bl = bb; this.banner = bn;
    const host = document.createElement('div');
    host.id = 'en-modal';
    document.body.appendChild(host);
    this.hud = hud; this.host = host;
    let bestNow = best;
    this.offs.push(ctl.on('onModal', () => this.syncModal()));
    this.offs.push(ctl.on('onWaveCompleted', (e: { n: number }) => this.showBanner(`<b>Hoàn thành đợt ${e.n}!</b><span>Chuẩn bị đợt ${e.n + 1}: ${esc(themeNames(generateWave({ seed: ctl.run.seed, n: e.n + 1 }).themes))}</span>`, 3200)));
    this.offs.push(ctl.on('onWaveStarted', (e: { n: number }) => this.showBanner(`<b>Đợt ${e.n} bắt đầu</b>`, 1800)));
    this.offs.push(ctl.on('onWaveCompleted', (e: { n: number }) => { if (e.n > bestNow) { if (bestNow > 0) ctl.note(`Kỷ lục mới: ${e.n} đợt!`, true); bestNow = e.n; } }));
    this.timer = window.setInterval(() => this.updateHud(best), 160);
    this.updateHud(best);
    this.syncModal();
  }

  detach() {
    clearInterval(this.timer);
    for (const o of this.offs) o();
    this.offs = [];
    this.hud?.remove(); this.host?.remove(); this.bl?.remove(); this.banner?.remove();
    this.bl = null; this.banner = null;
    this.hud = null; this.host = null; this.ctl = null;
  }

  private bl: HTMLElement | null = null;
  private banner: HTMLElement | null = null;
  private bannerT = 0;
  private showBanner(html: string, ms: number) {
    const b = this.banner;
    if (!b) return;
    b.innerHTML = html; b.classList.add('on');
    clearTimeout(this.bannerT);
    this.bannerT = window.setTimeout(() => b.classList.remove('on'), ms);
  }

  private blessingList() {
    const c = this.ctl!;
    const ids = Object.entries(c.run.stacks).filter(([, n]) => n > 0);
    const rows = ids.map(([id, n]) => { const b = BLESSING_MAP[id]; return b ? `<div class="en-brow ${b.rarity}"><span class="ic">${b.icon}</span><div><b>${esc(b.name)}${n > 1 ? ` ×${n}` : ''}</b><p>${esc(b.desc)}</p></div></div>` : ''; }).join('') || '<p class="muted">Chưa có Phúc Linh nào. Cứ vài đợt sẽ được chọn 1 trong 3.</p>';
    return `<div class="en-pop" data-en="bl-close"><div class="en-sheet" data-stop="1"><h2>Phúc Linh đang có</h2><div class="en-bl-list">${rows}</div><button class="btn sm" data-en="bl-close"><span>Đóng</span></button></div></div>`;
  }

  private updateHud(best: number) {
    const c = this.ctl, h = this.hud;
    if (!c || !h) return;
    const q = (s: string) => h.querySelector<HTMLElement>(s)!;
    const nb = Object.values(c.run.stacks).reduce((a, n) => a + (n > 0 ? 1 : 0), 0);
    if (this.bl) { this.bl.textContent = `✨ ${nb}`; this.bl.title = 'Phúc Linh đang có'; }
    const wave = c.run.wave;
    q('.wv').textContent = `Đợt ${wave}`;
    q('.th').textContent = c.themeText();
    const pp = c.planProgress;
    q('.left').textContent = c.phase === 'WAVE_ACTIVE' ? `Còn ${c.enemiesLeft} · triệu hồi ${pp.done}/${pp.total}` : c.countdown > 0 ? `Nghỉ ${Math.ceil(c.countdown)}s` : '';
    q('.tm').textContent = `⏱ ${mmss(c.run.battleTime)}`;
    q('.bs').textContent = `Kỷ lục ${Math.max(best, c.run.stats.waves)}`;
    const nx = q('.nx') as HTMLButtonElement;
    nx.style.display = c.phase === 'INTERMISSION' || c.phase === 'PREPARATION' ? '' : 'none';
    const rage = c.rageLevel;
    h.classList.toggle('rage', rage > 0);
    ps(h, c);
    const ev = c.eventNow ?? c.eventNext;
    q('.ev').textContent = ev ? `${ev.icon} ${ev.name}${c.eventNow ? '' : ' (đợt sau)'}` : '';
    q('.ev').title = ev?.desc ?? '';
    const ids = Object.entries(c.run.stacks).filter(([, n]) => n > 0);
    q('.bls').innerHTML = ids.slice(0, 16).map(([id, n]) => `<span class="${BLESSING_MAP[id]?.rarity}" title="${esc(`${BLESSING_MAP[id]?.name}${n > 1 ? ` ×${n}` : ''}: ${BLESSING_MAP[id]?.desc}`)}">${BLESSING_MAP[id]?.icon}${n > 1 ? `<sub>${n}</sub>` : ''}</span>`).join('') + (ids.length > 16 ? `<span>+${ids.length - 16}</span>` : '');
    const b = c.bossUnit;
    h.classList.toggle('boss', !!b);
    if (b) { q('.bn').textContent = b.name; (q('.bb i') as HTMLElement).style.width = `${Math.max(0, b.hp / b.maxHp) * 100}%`; }
  }

  // ------------------------------------------------------------------ popups
  private syncModal() {
    const c = this.ctl, host = this.host;
    if (!c || !host) return;
    const p = c.modal;
    const key = p ? `${p.kind}:${JSON.stringify(p)}:${c.run.wave}` : '';
    if (key === this.shown) return;
    this.shown = key;
    if (!p) { host.innerHTML = ''; return; }
    this.work = c.run.deck.slice(); this.pick = -1; this.awakePick = '';
    this.drawModal();
  }

  private drawModal() {
    const c = this.ctl, host = this.host;
    if (!c || !host || !c.modal) return;
    const p = c.modal;
    if (p.kind === 'blessing') host.innerHTML = this.blessingHtml(p.options);
    else if (p.kind === 'boss') host.innerHTML = this.bossHtml(p.legend);
    else host.innerHTML = this.deckHtml();
  }

  private ctxLine() {
    const c = this.ctl!;
    return `<div class="en-ctx muted small">Đã qua ${c.run.stats.waves} đợt · đợt kế: ${esc(c.themeText())}${c.eventNext ? ` · biến cố: ${esc(c.eventNext.name)}` : ''}</div>`;
  }

  private blessingCard(b: BlessingDef, stacks: number, i: number) {
    const max = maxStacks(b);
    const lvl = b.instant ? '<i>Hiệu ứng tức thời</i>' : b.rarity === 'legend' ? '<i>Không cộng dồn</i>' : `<i>Cấp ${stacks} → ${stacks + 1}${Number.isFinite(max) ? `/${max}` : ''}</i>`;
    return `<button class="en-b ${b.rarity}" data-en="bless" data-id="${b.id}"><span class="ic">${b.icon}</span><b>${esc(b.name)}</b><em>${RARITY_LABEL[b.rarity]}</em><p>${esc(b.desc)}</p>${lvl}<small>${i + 1}</small></button>`;
  }
  private blessingHtml(opts: string[]) {
    const c = this.ctl!;
    return `<div class="en-pop"><div class="en-sheet"><h2>Chọn Phúc Linh</h2>${this.ctxLine()}<div class="en-bs">${opts.map((id, i) => this.blessingCard(BLESSING_MAP[id], c.run.stacks[id] ?? 0, i)).join('') || '<p class="muted">Không còn Phúc Linh phù hợp.</p>'}</div>${opts.length ? '' : '<button class="btn" data-en="bless-skip"><span>Tiếp tục</span></button>'}</div></div>`;
  }

  private bossHtml(legend: string | null) {
    const c = this.ctl!;
    const aw = c.awakeable();
    const lg = legend ? BLESSING_MAP[legend] : null;
    const sel = this.awakePick;
    const cardsHtml = aw.length ? `<div class="en-aw">${aw.map((id) => { const d = getCard(id); const n = c.run.awake[id] ?? 0; return `<button class="en-card r-${d.rarity} ${sel === id ? 'on' : ''}" data-en="awpick" data-id="${id}"><img src="${cardArtUrl(id)}" alt=""/><b>${d.cost}</b><span>${esc(d.name)}</span>${n ? `<i>✨${n}/2</i>` : ''}</button>`; }).join('')}</div>` : '<p class="muted small">Mọi thẻ trong bộ bài đã Thức Tỉnh tối đa.</p>';
    const sd = sel ? getCard(sel) : null;
    const bonus = sd ? (sd.type === 'shikigami' ? '+20% HP, +15% ATK' : sd.type === 'totem' ? '+20% HP, +20% thời gian tồn tại' : '+20% giá trị hiệu ứng') : '';
    return `<div class="en-pop"><div class="en-sheet"><h2>Phần thưởng Boss</h2>${this.ctxLine()}
      <div class="en-bs">
        <button class="en-b common" data-en="boss-heal"><span class="ic">🧪</span><b>Linh Dược</b><p>Hồi 20% HP tối đa cho toàn bộ Đền còn tồn tại.</p></button>
        <button class="en-b legend ${lg ? '' : 'off'}" data-en="boss-legend" ${lg ? '' : 'disabled'}><span class="ic">${lg ? lg.icon : '🚫'}</span><b>Thiên Phúc</b><p>${lg ? `Nhận Phúc Linh huyền thoại: <b>${esc(lg.name)}</b> – ${esc(lg.desc)}` : 'Không còn Phúc Linh huyền thoại phù hợp để nhận.'}</p></button>
        <div class="en-b rare ${aw.length ? '' : 'off'}"><span class="ic">✨</span><b>Thức Tỉnh</b><p>Chọn một thẻ để cường hóa đến hết lượt chơi (tối đa 2 lần mỗi thẻ). ${bonus ? `<b>${bonus}</b>` : ''}</p>${cardsHtml}
          <button class="btn sm primary" data-en="boss-awake" ${sel ? '' : 'disabled'}><span>${sel ? `Thức Tỉnh ${esc(nm(sel))}` : 'Chọn một thẻ'}</span></button></div>
      </div></div></div>`;
  }

  private deckHtml() {
    const c = this.ctl!;
    const before = c.run.deck;
    const left = c.run.changesLeft;
    const used = before.filter((id) => !this.work.includes(id)).length;
    const avg = (a: string[]) => (a.reduce((s, id) => s + getCard(id).cost, 0) / Math.max(1, a.length)).toFixed(1);
    const err = used ? c.checkDeck(this.work, owns) : '';
    const f = this.filt;
    const coll = CARDS.filter((d) => owns(d.id) && (!f.type || d.type === f.type) && (!f.role || cardRoles(d).includes(f.role as RoleId)) && (!f.rar || d.rarity === f.rar) && (!f.cost || (f.cost >= 7 ? d.cost >= 7 : d.cost === f.cost)))
      .sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id));
    const slot = (id: string, i: number) => {
      const d = getCard(id);
      const ch = !before.includes(id);
      const aw = c.run.awake[id] ?? 0;
      return `<button class="en-card r-${d.rarity} ${this.pick === i ? 'on' : ''} ${ch ? 'chg' : ''}" data-en="slot" data-i="${i}"><img src="${cardArtUrl(id)}" alt=""/><b>${d.cost}</b><span>${esc(d.name)}</span>${aw ? `<i>✨${aw}</i>` : ''}</button>`;
    };
    const bl = Object.entries(c.run.stacks).filter(([, n]) => n > 0).map(([id, n]) => `<span class="${BLESSING_MAP[id]?.rarity}" title="${esc(BLESSING_MAP[id]?.desc ?? '')}">${BLESSING_MAP[id]?.icon}${n > 1 ? `<sub>${n}</sub>` : ''}</span>`).join('');
    const awk = Object.entries(c.run.awake).filter(([, n]) => n > 0).map(([id, n]) => `<span title="${esc(nm(id))}">✨${esc(nm(id))} ×${n}</span>`).join(' ');
    const opt = <T extends string | number>(cur: T, val: T, label: string, key: string) => `<button class="${cur === val ? 'on' : ''}" data-en="filt" data-k="${key}" data-v="${val}">${label}</button>`;
    return `<div class="en-pop"><div class="en-sheet wide"><h2>Chỉnh Đốn Đội Hình</h2>${this.ctxLine()}
      <div class="en-dk-head"><b>Lượt đổi còn lại: <span class="num">${Math.max(0, left - used)}/${ENDLESS.maxCardReplacements}</span></b><span>Cost trung bình: <b class="num">${avg(before)}</b> → <b class="num">${avg(this.work)}</b></span></div>
      <div class="en-dk-owned">${bl ? `<span>Phúc Linh: ${bl}</span>` : ''}${awk ? `<span>${awk}</span>` : ''}</div>
      <div class="en-sub">Bộ bài đang dùng — chạm một thẻ để đổi, rồi chọn thẻ thay thế bên dưới</div>
      <div class="en-grid">${this.work.map(slot).join('')}</div>
      <div class="en-sub">Bộ sưu tập</div>
      <div class="en-filt">
        ${opt(f.type, '', 'Mọi loại', 'type')}${Object.entries(TYPES).map(([k, v]) => opt(f.type, k, v, 'type')).join('')}
        <select data-en="role">${`<option value="">Mọi vai trò</option>${ROLES.map((r) => `<option value="${r.id}" ${f.role === r.id ? 'selected' : ''}>${ROLE_BY_ID[r.id].label}</option>`).join('')}`}</select>
        <select data-en="rar"><option value="">Mọi độ hiếm</option>${['N', 'R', 'SR', 'SSR'].map((r) => `<option ${f.rar === r ? 'selected' : ''}>${r}</option>`).join('')}</select>
        <select data-en="cost"><option value="0">Mọi cost</option>${[1, 2, 3, 4, 5, 6, 7].map((n) => `<option value="${n}" ${f.cost === n ? 'selected' : ''}>${n === 7 ? '7+' : n}</option>`).join('')}</select>
      </div>
      <div class="en-grid coll">${coll.map((d) => { const inDeck = this.work.includes(d.id); return `<button class="en-card r-${d.rarity} ${inDeck ? 'used' : ''}" data-en="coll" data-id="${d.id}" ${inDeck ? 'disabled' : ''}><img src="${cardArtUrl(d.id)}" alt=""/><b>${d.cost}</b><span>${esc(d.name)}</span></button>`; }).join('')}</div>
      ${err ? `<div class="en-err">${esc(err)}</div>` : ''}
      <div class="en-row"><button class="btn" data-en="undo" ${used ? '' : 'disabled'}><span>Hoàn tác</span></button><button class="btn" data-en="keep"><span>Giữ nguyên đội hình</span></button><button class="btn primary" data-en="confirm" ${used && !err ? '' : 'disabled'}><span>Xác nhận thay đổi</span></button></div>
    </div></div>`;
  }

  // ================================================================== clicks
  private onClick(e: Event) {
    const t = e.target as HTMLElement;
    const el = t.closest('[data-en]') as HTMLElement | null;
    if (!el || (el.tagName === 'SELECT')) return;
    if (t.closest('[data-stop]') && !el.closest('[data-stop]')) return;
    const a = el.dataset.en!;
    const c = this.ctl;
    switch (a) {
      case 'start': if (endlessSave().run) { this.modal = 'confirm'; this.rerender(); } else this.act.start(); break;
      case 'start-yes': this.modal = ''; this.act.start(); break;
      case 'resume': this.act.resume(); break;
      case 'deck': this.act.chooseDeck(); break;
      case 'rank': this.act.rank(); break;
      case 'again': this.act.start(); break;
      case 'back': this.act.back(); break;
      case 'rules': case 'rewards': this.modal = a; this.rerender(); break;
      case 'close': this.modal = ''; this.rerender(); break;
      case 'next': c?.skipIntermission(); break;
      case 'bl-list': if (this.host && !c?.modal) this.host.innerHTML = this.blessingList(); break;
      case 'bl-close': if (this.host && !c?.modal) this.host.innerHTML = ''; break;
      case 'bless': if (c?.pickBlessing(el.dataset.id!)) this.afterChoice(); break;
      case 'bless-skip': if (c) { c.skipEmpty(); this.afterChoice(); } break;
      case 'boss-heal': if (c?.pickBossReward('heal')) this.afterChoice(); break;
      case 'boss-legend': if (c?.pickBossReward('legend')) this.afterChoice(); break;
      case 'awpick': this.awakePick = el.dataset.id!; this.drawModal(); break;
      case 'boss-awake': if (c && this.awakePick && c.pickBossReward('awake', this.awakePick)) this.afterChoice(); break;
      case 'slot': this.pick = this.pick === Number(el.dataset.i) ? -1 : Number(el.dataset.i); this.drawModal(); break;
      case 'coll': if (this.pick >= 0 && !this.work.includes(el.dataset.id!)) { this.work[this.pick] = el.dataset.id!; this.pick = -1; this.drawModal(); } break;
      case 'undo': if (c) { this.work = c.run.deck.slice(); this.pick = -1; this.drawModal(); } break;
      case 'keep': if (c) { c.skipDeck(); this.afterChoice(); } break;
      case 'confirm': if (c) { const lv = Object.fromEntries(this.work.map((id) => [id, load().collection[id]?.level ?? 1])); const err = c.confirmDeck(this.work, lv, owns); if (!err) this.afterChoice(); else this.drawModal(); } break;
      case 'filt': { const k = el.dataset.k as 'type'; (this.filt as any)[k] = el.dataset.v; this.drawModal(); break; }
      default: break;
    }
  }

  private afterChoice() { this.shown = '\u0000'; this.syncModal(); }

  /** selects in the deck popup (change events do not bubble as clicks) */
  bindChange() {
    document.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      const a = el.dataset?.en;
      if (a !== 'role' && a !== 'rar' && a !== 'cost') return;
      (this.filt as any)[a] = a === 'cost' ? Number(el.value) : el.value;
      this.drawModal();
    });
  }
}

function ps(h: HTMLElement, c: EndlessController) {
  const st = c.portalState;
  st.forEach((p, i) => {
    const el = h.querySelector<HTMLElement>(`.p${i}`)!;
    (el.querySelector('i') as HTMLElement).style.width = `${p.hp * 100}%`;
    el.classList.toggle('down', p.down);
    el.classList.toggle('prot', p.protectIn > 0);
    el.classList.toggle('lock', p.locked);
    el.querySelector('em')!.textContent = `${i === 0 ? 'Cổng T' : 'Cổng P'}${p.down ? ` ⟳${Math.ceil(p.respawnIn)}s` : p.protectIn > 0 ? ' 🛡' : p.locked ? ' 🔒' : ''}${p.queued ? ` ·${p.queued}` : ''}`;
  });
}

