import { roleImg } from './roleIcons';
import { guideHtml } from './Guide';
import { describeAt } from '../cards/Describe';
// Out-of-battle screens (HTML + CSS): Main Menu, Deck Builder, Card Collection, Card Detail,
// Settings and the Victory / Defeat result screen. Battle itself runs in the Phaser canvas.
import type Phaser from 'phaser';
import { CARDS, PRESET_DECKS, getCard } from '../data/cards';
import type { CardDef } from '../data/types';
import { load, save, activeDeck, levelsMap, resetSave } from '../core/storage';
import { richHtml } from '../core/richText';
import * as cloud from '../core/cloud';
import { OnlinePanel, avatarHtml } from './OnlinePanel';
import * as online from '../core/online';
import * as pvp from '../core/pvp';
import { PVP_MISSIONS, pvpSchedule, type PvpMissionId, type PvpMissionStatus } from '../core/pvpSchedule';
import { AdminPanel } from './AdminScreen';
import { applyLive, liveStamp, storeBalance } from '../data/liveBalance';
import { statIcon } from './statIcons';
import { canUpgrade, upgrade, upgradeCost, grantRewards, openChest, type Reward, type ChestLoot } from '../cards/Collection';
import { unitStatsAt, spellDamageAt, spellDurationAt, spellDurMul, unitCount } from '../cards/CardStats';
import { LEVELS, CHESTS, CHEST_KINDS, startLevel, type ChestKind, type Difficulty } from '../data/config';
import { cardArtUrl, preloadArt } from './cardArt';
import { CHEST_ART } from '../assets/chestArt';
import { FIRE, COIN, CHEST, SEC_ICON } from './icons';
import { CHAPTERS, stageById, requirementText, meetsRequirement, starText, STAR_MILESTONES, type Stage } from '../data/explore';
import {
  prog, stageOpen, chapterOpen, chapterStars, milestoneClaimed, milestoneReady, claimMilestone, exploreReady, recordStage, recordMatchQuests, questDef, claimQuest, claimQuestBonus, questsReady, DAILY_BONUS, WEEKLY_BONUS, QUEST_CHEST, stageStarChests,
  ACHIEVEMENTS, achClaimed, claimAch, achReady, barrierState, refreshBarriers, injectRealOpponents, recordBarrier, BARRIER, type StageResult, type BarrierOutcome,
} from '../core/progress';
import { playerInfo, playerLevel, towerLevelFor, addXp, matchXp, type PlayerInfo } from '../core/player';
import type { BattleConfig } from '../scenes/BattleScene';
import type { MatchResult, World } from '../combat/World';
import { Rng } from '../core/rng';
import { installTips, goldChip, chestChip, goldTile, chestTile, cardRewardTile, rewardGrid, celebrateRewards, burstAt, floatText, type Tile } from './rewardUi';
import { cardRoles, ROLES, ROLE_BY_ID, type RoleId } from '../cards/Roles';
import { suggestDeck, deckHints } from '../cards/Suggest';
import { Tutorial, welcomeHtml } from './Tutorial';
import { EndlessUI } from './EndlessUI';
import { EndlessController } from '../endless/controller';
import { savedRun, storeRun, settleRun, submitRun, fetchBoard as fetchEndlessBoard, claimWeekly, endlessSave } from '../endless/store';
import { vnWeek } from '../endless/config';
import { setLayout, setPerspective, wantsDesktop, GAME_W, GAME_H } from '../scenes/layout';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Rarity tag: a small enamel plaque, gold and shining for SSR. */
const rarTag = (r: string, cls = '') => `<span class="rar rt-${r} ${cls}"><i><b>${r}</b></i></span>`;
/** Green upgrade arrow shown in a card's corner when it can level up. */
const UP_ARROW = '<span class="uparrow"><svg viewBox="0 0 20 22" aria-hidden="true"><path d="M10 1.5 18.5 11H13.5v9h-7v-9H1.5z" fill="#5fd36a" stroke="#143a17" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 4.5 15 10" stroke="#d9ffd9" stroke-width="1.4" stroke-linecap="round" opacity=".8"/></svg></span>';
import tShik from '../assets/types/shikigami.webp'; import tTotem from '../assets/types/totem.webp'; import tSpell from '../assets/types/spell.webp';
const TYPE_ICON: Record<string, string> = { shikigami: tShik, totem: tTotem, spell: tSpell };
const BLESS_ENABLED = true;
const TYPE_LABEL: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật' };
const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Dễ', normal: 'Thường', hard: 'Khó', tutorial: 'Hướng dẫn' };
const RARITY_ORDER = ['N', 'R', 'SR', 'SSR', 'SP'];
const TARGET_LABEL: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', tower: 'Đền' };
const LAYER_LABEL: Record<string, string> = { ground: 'Mặt đất', air: 'Trên không', water: 'Nước' };
const MOVE_LABEL: Record<string, string> = { ground: 'Mặt đất', air: 'Bay', water: 'Dưới nước (qua sông)', burrow: 'Đào đất', none: 'Cố định' };

type Screen = 'menu' | 'deck' | 'settings' | 'result' | 'battle' | 'bag' | 'test' | 'profile' | 'wip' | 'explore' | 'quest' | 'barrier' | 'account' | 'admin' | 'rank' | 'market' | 'pvp' | 'guide' | 'endless' | 'endlessres';
type Mode = { kind: 'test' } | { kind: 'explore'; stage: string } | { kind: 'barrier'; entry: string } | { kind: 'pvp'; oppName: string } | { kind: 'tutorial' };

/** Main-menu sections (Toàn's spec, 2026-11-29). `ready` ones open a screen, the rest say "coming soon". */
const SECTIONS: { id: string; label: string; to: Screen }[] = [
  { id: 'explore', label: 'Thám hiểm', to: 'explore' },
  { id: 'barrier', label: 'Phá kết giới', to: 'barrier' },
  { id: 'endless', label: 'Vô Tận Dạ Hành', to: 'endless' },
  { id: 'pvp', label: 'PvP', to: 'pvp' },
  { id: 'test', label: 'Thử nghiệm', to: 'test' },
  { id: 'deck', label: 'Bộ bài', to: 'deck' }, // deck builder + collection in one screen (Toàn 2026-11-29)
  { id: 'bag', label: 'Túi đồ', to: 'bag' },
  { id: 'profile', label: 'Cá nhân', to: 'profile' },
  { id: 'quest', label: 'Nhiệm vụ', to: 'quest' },
  { id: 'market', label: 'Hội chợ', to: 'market' },
  { id: 'rank', label: 'Xếp hạng', to: 'rank' },
  { id: 'guide', label: 'Sách hướng dẫn', to: 'guide' },
  { id: 'settings', label: 'Cài đặt', to: 'settings' },
];

const CARD_IDS = new Set(CARDS.map((c) => c.id));

export class App {
  private screen: Screen = 'menu';
  private deckSel: { slot: number | null; pick: string | null; swap?: boolean } = { slot: null, pick: null };
  /** card ids that just changed place in the deck: their tiles play a short pop animation once */
  private swapFx = new Set<string>();
  /** card filter shared by the deck builder pool and the collection */
  private filt: { q: string; type: string; rar: string; cost: string; sort: 'cost' | 'rarity' | 'name'; role: string } = { q: '', type: 'all', rar: 'all', cost: 'all', sort: 'cost', role: 'all' };
  private lastResult: { result: MatchResult; reward: Reward; world: World; mode: Mode; stage?: StageResult; barrier?: BarrierOutcome | null; pvpBonus?: string; xp?: { gained: number; from: number; to: number } } | null = null;
  private mode: Mode = { kind: 'test' };
  private endlessUi!: EndlessUI;
  private endlessCtl: EndlessController | null = null;

  constructor(private game: Phaser.Game, private root: HTMLElement, private gameEl: HTMLElement) {
    root.addEventListener('click', (e) => this.onClick(e));
    this.endlessUi = new EndlessUI(root, {
      start: () => this.startEndless(false), resume: () => this.startEndless(true), chooseDeck: () => { this.stopBattle(); this.show('deck'); },
      rank: () => { this.stopBattle(); this.show('rank'); this.online.openRank(); }, back: () => { this.stopBattle(); setPerspective(0); this.show('endless'); }, leave: () => this.leaveEndless(),
    }, () => this.rerender());
    this.endlessUi.bindChange();
    this.initDeckDrag();
    installTips();
    setTimeout(() => preloadArt(Object.values(CHEST_ART).flatMap((c) => [c.closed, c.open])), 400);
    cloud.onPulled(() => { if (this.screen !== 'battle' && this.screen !== 'result') this.rerender(); });
    cloud.onCloudChange(() => this.onCloudChange());
    cloud.onAdminGift((d) => { this.flash = '🎁 Quản trị viên tặng: ' + d.join(', '); setTimeout(() => { this.flash = ''; if (this.screen !== 'battle') this.rerender(); }, 6000); if (this.screen !== 'battle') this.rerender(); });
    void cloud.initCloud();
    const refreshStatus = () => {
      if (document.hidden) return;
      void cloud.refreshGameStatus();
      if (this.screen !== 'battle') void cloud.pollAdminOps();
      if (this.screen === 'admin') void this.admin.refreshPresence(this.root);
      if (this.screen === 'pvp' && this.pv.phase === 'idle') void this.refreshPvpMissions();
    };
    refreshStatus();
    window.setInterval(refreshStatus, 10000);
    window.setInterval(() => void this.pollSocial(), 4000);
    window.setInterval(() => {
      const clock = this.root.querySelector('[data-pvp-clock]');
      if (clock && !document.hidden) clock.innerHTML = this.pvpClock();
    }, 1000);
    document.addEventListener('visibilitychange', refreshStatus);
    void this.refreshBalance();
    root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.dataset?.action === 'acc-u') { this.acc.u = el.value.toLowerCase().trim(); return; }
      if (el.dataset?.action === 'mk-f') { this.online.setField(el.dataset.k!, el.value); return; }
      if (el.dataset?.action === 'mk-q') { this.online.setField('q', el.value); const l = this.root.querySelector('#mk-list'); if (l) l.innerHTML = this.online.giveList(); return; }
      if (el.dataset?.action === 'adm-f') { this.admin.setField(el.dataset.k!, el.value); if (el.dataset.k === 'ann') { const l = this.root.querySelector('#ann-live'); if (l) l.innerHTML = richHtml(el.value); } return; }
      if (el.dataset?.action === 'adm-ce-chk') { this.admin.setChk(el.dataset.path!, el.dataset.v!, el.checked); return; }
      if (el.dataset?.action === 'adm-ce') { this.admin.setCe(el.dataset.path!, el.value); return; }
      if (el.dataset?.action === 'acc-p') { this.acc.p = el.value; return; }
      if (el.dataset?.action === 'pvp-partner') { this.pvPartner = el.value.toLowerCase().trim(); this.pvFound = null; return; }
      if (el.dataset?.action !== 'search') return;
      this.filt.q = el.value;
      this.refreshGrid();
    });
    root.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      if (el.dataset?.action === 'pf-avatar') { const f = (el as unknown as HTMLInputElement).files?.[0]; if (f) void this.setAvatar(f); return; }
      if (el.dataset?.action === 'adm-ce-pick') { void this.admin.handle('adm-ce-pick', el); return; }
      if (el.dataset?.action === 'sort') { this.filt.sort = el.value as any; this.refreshGrid(); return; }
      if (el.dataset?.action !== 'preset' || el.value === '') return;
      const d = load();
      const p = PRESET_DECKS[Number(el.value)];
      d.decks[d.activeDeck] = { name: p.name, cards: p.cards.slice() };
      save();
      this.deckSel = { slot: null, pick: null };
      this.rerender();
    });
  }

  /** Fetch the live card data admins edited; apply it at once unless a battle is running. */
  async refreshBalance() {
    const r = await cloud.fetchBalance();
    if (!r || r.at === liveStamp()) return;
    if (this.screen === 'battle') return;
    applyLive(r.cards, r.at);
    storeBalance(r.cards, r.at);
    if (this.screen !== 'result') this.rerender();
  }

  start() {
    // login gate: an account is required (no guest, no offline skip); a leftover guest session is asked to upgrade
    if (cloud.cloudState().status !== 'user') { this.acc.gate = true; this.show('account'); return; }
    this.show('menu');
    this.checkTutorial();
    setTimeout(() => void online.claim(), 4000);
  }

  private maintenanceShown = false;

  private maintenanceBlocked() {
    const { maintenance, isAdmin, status } = cloud.cloudState();
    return maintenance === true && !isAdmin && status !== 'out';
  }

  private onCloudChange() {
    const blocked = this.maintenanceBlocked();
    if (blocked !== this.maintenanceShown) {
      this.maintenanceShown = blocked;
      if (blocked) {
        clearTimeout(this.pvTimer);
        if (this.pv.phase === 'search') { void pvp.leave(); void pvp.leave2(); }
        this.pv.phase = 'idle';
        this.tutDone();
        this.cancelDrag();
        this.stopBattle();
        setPerspective(0);
        this.detailId = null;
        this.pfModal = null;
        this.loot = null;
      }
      const needsLogin = !blocked && cloud.cloudState().status !== 'user';
      if (needsLogin) this.acc.gate = true;
      this.show(needsLogin ? 'account' : 'menu');
      if (!blocked && !needsLogin) this.checkTutorial();
      return;
    }
    if (!blocked && ['account', 'profile', 'menu', 'admin'].includes(this.screen)) this.rerender();
  }

  // ------------------------------------------------------------------ tutorial
  private tut: Tutorial | null = null;
  private tutAsked = false;
  /** First login of an account with no matches played: welcome popup, then the guided match. Waits for the cloud save so old accounts are not bothered. */
  private checkTutorial() {
    if (this.tutAsked) return;
    this.tutAsked = true;
    const t0 = Date.now();
    const tick = () => {
      if (this.maintenanceBlocked() || (this.screen !== 'menu' && this.screen !== 'account')) { this.tutAsked = false; return; }
      const synced = !!cloud.cloudState().syncedAt || Date.now() - t0 > 4000;
      if (!synced) { setTimeout(tick, 250); return; }
      const s = load();
      if (s.tutorialDone || s.stats.wins + s.stats.losses + s.stats.draws > 0) return;
      if (this.screen !== 'menu') { this.tutAsked = false; return; }
      this.root.insertAdjacentHTML('beforeend', welcomeHtml());
    };
    tick();
  }

  private beginTutorial() {
    this.tutDone();
    this.startBattle({ kind: 'tutorial' });
    const sc = () => this.game.scene.getScene('Battle') as unknown as { setHold(on: boolean): void; currentWorld: World | null } | null;
    const q = (f: () => void) => setTimeout(f, 350);
    this.tut = new Tutorial({
      world: () => sc()?.currentWorld ?? null,
      hold: (on) => sc()?.setHold(on),
      skip: () => { this.tutDone(); const s = load(); s.tutorialDone = true; save(); this.stopBattle(); setPerspective(0); this.show('menu'); },
    });
    q(() => this.tut?.start());
  }

  private tutDone() { this.tut?.destroy(); this.tut = null; }

  // ------------------------------------------------------------------ deck builder drag & drop
  // Drag a card onto another to swap: deck <-> deck swaps places, pool <-> deck replaces the deck card.
  // Mouse: drag after a few px. Touch: hold ~0.3s, then drag (a quick swipe still scrolls the page).
  private drag: { id: string; ctx: string; i: number; el: HTMLElement; x0: number; y0: number; ghost?: HTMLElement; timer?: number; over?: HTMLElement | null; touch: boolean; px?: number; py?: number; raf?: number; gw?: number; gh?: number } | null = null;
  private justDragged = false;

  private initDeckDrag() {
    const root = this.root;
    root.addEventListener('pointerdown', (e) => {
      if (this.screen !== 'deck' || this.detailId) return;
      const el = (e.target as HTMLElement).closest('.card[data-ctx]') as HTMLElement | null;
      if (!el) return;
      const touch = e.pointerType !== 'mouse';
      this.drag = { id: el.dataset.id!, ctx: el.dataset.ctx!, i: Number(el.dataset.i ?? -1), el, x0: e.clientX, y0: e.clientY, touch };
      if (touch) this.drag.timer = window.setTimeout(() => this.drag && this.beginDrag(this.drag.x0, this.drag.y0), 300);
    });
    window.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d) return;
      if (!d.ghost) {
        const moved = Math.hypot(e.clientX - d.x0, e.clientY - d.y0);
        if (d.touch) { if (moved > 8) this.cancelDrag(); return; }
        if (moved < 6) return;
        this.beginDrag(e.clientX, e.clientY);
      }
      // at most one layout/hit-test per frame: touch pointers fire far faster than the screen refreshes
      d.px = e.clientX; d.py = e.clientY;
      if (d.raf) return;
      d.raf = requestAnimationFrame(() => { d.raf = 0; if (this.drag === d) this.moveDrag(d.px!, d.py!); });
    });
    // stop the page from scrolling while a touch drag is active
    // Touch drag keeps working through touch events even if the browser cancels the pointer (it does so when it decides to scroll)
    window.addEventListener('touchmove', (e) => {
      const d = this.drag;
      if (!d?.ghost) return;
      if (e.cancelable) e.preventDefault();
      const t = e.touches[0];
      if (!t) return;
      d.px = t.clientX; d.py = t.clientY;
      if (!d.raf) d.raf = requestAnimationFrame(() => { d.raf = 0; if (this.drag === d) this.moveDrag(d.px!, d.py!); });
    }, { passive: false });
    window.addEventListener('touchend', (e) => { if (this.drag?.ghost) { const t = e.changedTouches[0]; this.endDrag(t?.clientX ?? this.drag.px ?? 0, t?.clientY ?? this.drag.py ?? 0); } });
    window.addEventListener('touchcancel', () => this.cancelDrag());
    window.addEventListener('pointerup', (e) => this.endDrag(e.clientX, e.clientY));
    window.addEventListener('pointercancel', () => { if (!this.drag?.ghost) this.cancelDrag(); });
  }

  private beginDrag(x: number, y: number) {
    const d = this.drag!;
    document.querySelectorAll('.drag-ghost').forEach((g) => g.remove()); // never leave a stuck copy behind
    const r = d.el.getBoundingClientRect();
    // the ghost is a copy of the whole card tile (frame, cost, rarity, name), not just its picture
    const g = d.el.cloneNode(true) as HTMLElement;
    g.classList.remove('sel', 'target', 'drop', 'up');
    g.classList.add('drag-ghost');
    g.removeAttribute('data-action');
    g.style.width = `${r.width}px`;
    g.style.height = `${r.height}px`;
    document.body.appendChild(g);
    d.ghost = g;
    d.gw = r.width; d.gh = r.height;
    d.el.classList.add('dragging');
    this.moveDrag(x, y);
  }

  private moveDrag(x: number, y: number) {
    const d = this.drag!;
    if (!d.ghost) return;
    d.ghost.style.transform = `translate3d(${x - (d.gw ?? 60) / 2}px, ${y - (d.gh ?? 80) / 2}px, 0) scale(1.06)`;
    const over = this.dropTarget(x, y);
    if (over !== d.over) {
      d.over?.classList.remove('drop');
      over?.classList.add('drop');
      d.over = over;
    }
  }

  private dropTarget(x: number, y: number): HTMLElement | null {
    const d = this.drag!;
    const t = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest('.card[data-ctx]') as HTMLElement | null;
    if (!t || t === d.el) return null;
    if (d.ctx === 'pick' && t.dataset.ctx === 'pick') return null; // pool to pool means nothing
    return t;
  }

  private endDrag(x: number, y: number) {
    const d = this.drag;
    if (!d) return;
    if (!d.ghost) return this.cancelDrag();
    const t = this.dropTarget(x, y);
    this.cancelDrag();
    this.justDragged = true;
    setTimeout(() => (this.justDragged = false), 60);
    if (!t) return;
    const save0 = load();
    const cards = save0.decks[save0.activeDeck].cards;
    if (d.ctx === 'slot' && t.dataset.ctx === 'slot') {
      const j = Number(t.dataset.i);
      this.swapFx.add(cards[d.i]); this.swapFx.add(cards[j]);
      [cards[d.i], cards[j]] = [cards[j], cards[d.i]];
    } else if (d.ctx === 'pick' && t.dataset.ctx === 'slot') { cards[Number(t.dataset.i)] = d.id; this.swapFx.add(d.id); }
    else if (d.ctx === 'slot' && t.dataset.ctx === 'pick') { cards[d.i] = t.dataset.id!; this.swapFx.add(t.dataset.id!); }
    save();
    this.deckSel = { slot: null, pick: null };
    this.rerender();
    this.swapFx.clear();
  }

  private cancelDrag() {
    const d = this.drag;
    if (!d) return;
    clearTimeout(d.timer);
    d.ghost?.remove();
    d.el.classList.remove('dragging');
    d.over?.classList.remove('drop');
    this.drag = null;
  }

  private show(s: Screen) {
    if (this.maintenanceBlocked()) s = 'menu';
    this.screen = s;
    const inBattle = s === 'battle';
    this.gameEl.classList.toggle('hidden', !inBattle && s !== 'result' && s !== 'endlessres');
    this.root.classList.toggle('overlay', s === 'result' || s === 'endlessres');
    this.root.classList.toggle('hidden', inBattle);
    if (inBattle) return;
    this.root.innerHTML = this.render();
    this.modalAnim = false;
    this.root.scrollTop = 0;
    if (this.maintenanceBlocked()) this.root.querySelector<HTMLElement>('.maintenance-dialog')?.focus();
    if (s === 'result') requestAnimationFrame(() => celebrateRewards(this.root));
  }

  private rerender() {
    const maintenanceFocused = this.root.querySelector('.maintenance-dialog') === document.activeElement;
    const y = this.root.querySelector('.scroll')?.scrollTop ?? 0;
    const ry = this.root.scrollTop, wy = window.scrollY, by = document.scrollingElement?.scrollTop ?? 0;
    if (!this.drag?.ghost) document.querySelectorAll('.drag-ghost').forEach((g) => g.remove());
    this.root.innerHTML = this.render();
    if (maintenanceFocused) this.root.querySelector<HTMLElement>('.maintenance-dialog')?.focus();
    this.modalAnim = false;
    const sc = this.root.querySelector('.scroll');
    if (sc) sc.scrollTop = y;
    this.root.scrollTop = ry;
    if (document.scrollingElement) document.scrollingElement.scrollTop = by;
    if (window.scrollY !== wy) window.scrollTo(0, wy);
  }

  /** true for the one render that opens a popup, so it fades in once (not on every re-render) */
  private modalAnim = false;
  /** Fade the open popup out, then run `done` (which clears it and re-renders). */
  private closeModal(done: () => void) {
    const m = this.root.querySelector('.modal');
    if (!m || m.classList.contains('closing')) return done();
    m.classList.add('closing');
    setTimeout(done, 170);
  }

  private render(): string {
    if (this.maintenanceBlocked()) return `<div class="maintenance-menu" inert>${this.menu()}</div>
      <div class="modal maintenance-overlay"><section class="sheet maintenance-dialog" role="alertdialog" aria-modal="true" aria-labelledby="maintenance-title" aria-describedby="maintenance-message" tabindex="-1">
        <h2 id="maintenance-title">Đang bảo trì</h2><p id="maintenance-message">Game sẽ tự mở lại khi kết thúc bảo trì.</p>
      </section></div>`;
    switch (this.screen) {
      case 'menu': return this.menu();
      case 'deck': return this.deckBuilder();
      case 'settings': return this.settings();
      case 'result': return this.resultScreen();
      case 'bag': return this.bag();
      case 'test': return this.testScreen();
      case 'profile': return this.profile();
      case 'wip': return this.wip();
      case 'explore': return this.explore();
      case 'quest': return this.questScreen();
      case 'barrier': return this.barrierScreen();
      case 'account': return this.accountScreen();
      case 'admin': return this.admin.render(this.header('Quản trị'));
      case 'pvp': return this.pvpScreen();
      case 'guide': return guideHtml(this.header('Sách hướng dẫn'));
      case 'endless': return this.endlessUi.screen(this.header('Vô Tận Dạ Hành'));
      case 'endlessres': return this.endlessUi.resultScreen();
      case 'rank': return this.online.renderRank(this.header('Xếp hạng'));
      case 'market': return this.online.renderMarket(this.header('Hội chợ'));
      default: return '';
    }
  }

  // ------------------------------------------------------------------ components
  private cardTile(id: string, opts: { cls?: string; action?: string; showLevel?: boolean; showName?: boolean; data?: string } = {}) {
    const d = getCard(id);
    const p = load().collection[id];
    const cost = upgradeCost(id, p.level);
    const prog = cost ? Math.min(1, p.copies / cost.copies) : 1;
    const locked = !p.owned;
    if (locked) opts = { ...opts, showLevel: false };
    const roles = cardRoles(d).slice(0, 2).map((r) => `<span class="rico" data-tip="${ROLE_BY_ID[r].label}">${roleImg(r)}</span>`).join('');
    const tico = `<span class="tico" data-tip="${TYPE_LABEL[d.type]}"><img src="${TYPE_ICON[d.type]}" alt="" draggable="false"/></span>`;
    return `<button class="card r-${d.rarity} t-${d.type} ${this.swapFx.has(id) ? 'swapfx' : ''} ${locked ? 'locked' : ''} ${opts.showLevel === false ? 'nolv' : ''} ${opts.cls ?? ''}" data-action="${opts.action ?? 'detail'}" data-id="${id}" ${opts.data ?? ''}>
      ${locked ? `<span class="lockico">${SEC_ICON.lock}</span>` : ''}
      <span class="cost">${FIRE}<b>${d.cost}</b></span>
      ${rarTag(d.rarity)}
      ${roles ? `<span class="roles">${roles}</span>` : ''}
      ${tico}
      <img src="${cardArtUrl(id)}" alt="" draggable="false"/>
      ${opts.showName !== false ? `<span class="nm">${esc(d.name)}</span>` : ''}
      ${opts.showLevel !== false ? `<span class="foot"><span class="lv">Lv<b class="num">${p.level}</b></span><span class="cp ${prog >= 1 ? 'full' : ''}"><i style="width:${prog * 100}%"></i><b class="num">${cost ? `${p.copies}/${cost.copies}` : 'MAX'}</b></span></span>${canUpgrade(id) ? UP_ARROW : ''}` : ''}
    </button>`;
  }

  private header(title: string) {
    const d = load();
    return `<header class="bar"><button class="back" data-action="go" data-to="menu">‹</button><h2>${title}</h2><span class="gold">${COIN} ${d.gold}</span></header>`;
  }

  // ------------------------------------------------------------------ main menu
  private ann: { id: number; body: string }[] = [];
  private annAt = 0;
  private annIdx = 0;
  private annTimer = 0;
  private annHidden = () => localStorage.getItem('zomj-ann-hide') === '1';
  private annHtml() {
    if (Date.now() - this.annAt > 60000) { this.annAt = Date.now(); void cloud.fetchAnnouncements().then((a) => { if (JSON.stringify(a) !== JSON.stringify(this.ann)) { this.ann = a; this.annIdx = 0; if (this.screen === 'menu') this.rerender(); } }); }
    if (!this.ann.length) return '';
    if (this.annIdx >= this.ann.length) this.annIdx = 0;
    const n = this.ann.length, min = this.annHidden();
    const nav = n > 1 ? `<button class="btn sm" data-action="ann-go" data-d="-1">‹</button><span class="muted small">${this.annIdx + 1}/${n}</span><button class="btn sm" data-action="ann-go" data-d="1">›</button>` : '';
    const dots = n > 1 ? `<div class="ann-dots">${this.ann.map((_, i) => `<i class="${i === this.annIdx ? 'on' : ''}" data-action="ann-go" data-i="${i}"></i>`).join('')}</div>` : '';
    clearTimeout(this.annTimer);
    if (n > 1 && !min) this.annTimer = window.setTimeout(() => { if (this.screen === 'menu') { this.annIdx = (this.annIdx + 1) % n; this.rerender(); } }, 8000);
    return `<div class="panel ann ${min ? 'min' : ''}"><div class="row"><b class="grow">Thông báo${min ? ` (${n})` : ''}</b>${min ? '' : nav}<button class="btn sm" data-action="ann-toggle">${min ? 'Mở' : 'Thu'}</button></div>${min ? '' : `<div class="ann-body">${richHtml(this.ann[this.annIdx].body)}</div>${dots}`}</div>`;
  }
  private menu() {
    const d = load();
    return `<div class="screen menu">
      <div class="title"><div class="torii"></div><h1>ZOMJ <span>Combat</span></h1></div>
      <div class="panel menu-plv" data-action="go" data-to="profile" data-label="Cá nhân">${this.levelBar()}</div>
      <div class="panel pvp-event-clock" data-pvp-clock>${this.pvpClock()}</div>
      ${this.annHtml()}
      ${cloud.cloudState().notices.length ? `<div class="panel notice"><b>Thông báo</b>${cloud.cloudState().notices.map((n) => `<div class="small">• ${esc(n)}</div>`).join('')}<button class="btn sm" data-action="notice-ok">OK</button></div>` : ''}
      <div class="sections">${(cloud.cloudState().isAdmin ? [...SECTIONS, { id: 'admin', label: 'Quản trị', to: 'admin' as Screen }] : SECTIONS).map((sec) => {
        const badge = sec.id === 'bag' ? CHEST_KINDS.reduce((n, k) => n + (d.chests[k] ?? 0), 0)
          : sec.id === 'quest' ? questsReady() : sec.id === 'profile' ? achReady() : 0;
        return `<button class="sec" data-action="go" data-to="${sec.to}" data-label="${sec.label}">
          <span class="ic">${SEC_ICON[sec.id]}</span><span class="lb">${sec.label}</span>${badge ? `<b class="badge num">${badge}</b>` : ''}</button>`;
      }).join('')}</div>
    </div>`;
  }

  /** Sections whose game mode is not built yet: header only, one line. */
  private wipLabel = '';
  private wip() {
    return `<div class="screen">${this.header(esc(this.wipLabel))}
      <div class="scroll pad"><div class="panel center muted">Đang xây dựng.</div></div></div>`;
  }

  // ------------------------------------------------------------------ practice vs AI
  /** Thử nghiệm deck slot being replaced (opens the all-cards picker) */
  private testSlot: number | null = null;
  private testDeck(): string[] {
    const s = load().settings;
    if (!s.testDeck || s.testDeck.length !== 10 || !s.testDeck.every((id) => CARD_IDS.has(id))) { s.testDeck = activeDeck().cards.slice(); save(); }
    return s.testDeck;
  }
  /** test level for one side; defaults to the player's average deck level */
  private testLv(k: 'testLevel' | 'testAiLevel'): number {
    const s = load().settings;
    if (!s[k]) {
      const lv = levelsMap(), deck = activeDeck().cards;
      s[k] = Math.round(deck.reduce((a, id) => a + (lv[id] ?? startLevel(getCard(id).rarity)), 0) / deck.length);
    }
    return Math.min(LEVELS.max, Math.max(1, s[k]!));
  }
  /** Thử nghiệm level of one of the player's cards: set per card, else the card's own level (or its rarity start). */
  private testLvCard(id: string): number {
    const d = load();
    const v = d.settings.testLevels?.[id] ?? (d.collection[id]?.owned ? d.collection[id].level : startLevel(getCard(id).rarity));
    return Math.min(LEVELS.max, Math.max(1, v));
  }
  private setTestLv(id: string, v: number) {
    const s = load().settings;
    (s.testLevels ??= {})[id] = Math.min(LEVELS.max, Math.max(1, v));
  }
  private stepper(label: string, k: 'testLevel' | 'testAiLevel') {
    const v = this.testLv(k);
    return `<div class="stepper"><span>${label}</span><button class="btn sm" data-action="lv-step" data-k="${k}" data-d="-1" ${v <= 1 ? 'disabled' : ''}><span>−</span></button>
      <b class="num">${v}</b><button class="btn sm" data-action="lv-step" data-k="${k}" data-d="1" ${v >= LEVELS.max ? 'disabled' : ''}><span>+</span></button></div>`;
  }
  private testPicker() {
    if (this.testSlot === null) return '';
    const deck = this.testDeck(), cur = deck[this.testSlot];
    const list = CARDS.slice().sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
    return `<div class="modal ${this.modalAnim ? 'enter' : ''}" data-action="close-pick">
      <div class="sheet picker" data-stop="1"><button class="x" data-action="close-pick">✕</button>
        <div class="pick-head"><img src="${cardArtUrl(cur)}" alt=""/><div class="grow"><h2>${esc(getCard(cur).name)}</h2>
          <div class="stepper"><span>Cấp</span><button class="btn sm" data-action="lv-card" data-d="-1" ${this.testLvCard(cur) <= 1 ? 'disabled' : ''}><span>−</span></button>
          <b class="num">${this.testLvCard(cur)}</b><button class="btn sm" data-action="lv-card" data-d="1" ${this.testLvCard(cur) >= LEVELS.max ? 'disabled' : ''}><span>+</span></button></div></div></div>
        <div class="muted small">Hoặc chọn thẻ khác để thay vào:</div>
        <div class="pick-grid">${list.map((c) => `<button class="pk r-${c.rarity} ${c.id === cur ? 'cur' : deck.includes(c.id) ? 'in' : ''}" data-action="test-pick" data-id="${c.id}">
          <img src="${cardArtUrl(c.id)}" alt=""/><span class="pc num">${c.cost}</span><span class="pn">${esc(c.name)}</span></button>`).join('')}</div>
      </div></div>`;
  }
  private testScreen() {
    const d = load();
    const tdeck = this.testDeck();
    const opp = d.settings.testOpp ?? -1;
    const oppDeck = opp >= 0 ? PRESET_DECKS[opp] : null;
    const mini = (ids: string[]) => `<div class="mini-deck">${ids.map((id) => `<button class="mini" data-action="detail" data-id="${id}"><img src="${cardArtUrl(id)}" alt=""/></button>`).join('')}</div>`;
    const avg = (ids: string[]) => (ids.reduce((s, id) => s + getCard(id).cost, 0) / ids.length).toFixed(1);
    return `<div class="screen">${this.header('Thử nghiệm')}
      <div class="scroll pad test">
        <div class="panel"><div class="muted small">Độ khó</div>
          <div class="seg">${(['easy', 'normal', 'hard'] as Difficulty[]).map((k) => `<button class="${d.settings.difficulty === k ? 'on' : ''}" data-action="diff" data-v="${k}">${DIFF_LABEL[k]}</button>`).join('')}</div></div>
        <div class="panel"><div class="muted small">Bộ bài đối thủ</div>
          <div class="chips-row opp">
            <button class="${opp < 0 ? 'on' : ''}" data-action="opp" data-v="-1">Ngẫu nhiên</button>
            ${PRESET_DECKS.map((p, i) => `<button class="${opp === i ? 'on' : ''}" data-action="opp" data-v="${i}">${esc(p.name)}</button>`).join('')}
          </div>
          ${oppDeck ? `<div class="row between"><span class="muted small">${esc(oppDeck.name)}</span><span class="muted avg"><b class="num">${avg(oppDeck.cards)}</b> ${FIRE}</span></div>${mini(oppDeck.cards)}` : ''}
        </div>
        <div class="panel"><div class="muted small">Cấp thẻ</div>
          ${(() => {
            const avgLv = Math.round(tdeck.reduce((a, id) => a + this.testLvCard(id), 0) / tdeck.length);
            return `<div class="stepper"><span>Cả bộ của bạn</span><button class="btn sm" data-action="lv-all" data-d="-1" ${avgLv <= 1 ? 'disabled' : ''}><span>−</span></button>
              <b class="num">${avgLv}</b><button class="btn sm" data-action="lv-all" data-d="1" ${avgLv >= LEVELS.max ? 'disabled' : ''}><span>+</span></button></div>`;
          })()}${this.stepper('Đối thủ', 'testAiLevel')}
          <div class="muted small">Chạm một thẻ trong bộ để chỉnh cấp riêng thẻ đó.</div></div>
        <div class="panel"><div class="row between"><b>Bộ thử nghiệm</b><span class="elx-avg" title="Quỷ hỏa trung bình">${FIRE}<b class="num">${avg(tdeck)}</b></span></div>
          <div class="muted small">Chạm một thẻ để chỉnh cấp hoặc đổi thẻ. Dùng được mọi thẻ, kể cả thẻ chưa có.</div>
          <div class="mini-deck">${tdeck.map((id, i) => `<button class="mini ${this.testSlot === i ? 'sel' : ''}" data-action="test-slot" data-i="${i}"><img src="${cardArtUrl(id)}" alt=""/><b class="mlv num">${this.testLvCard(id)}</b></button>`).join('')}</div>
          <div class="row"><button class="btn sm" data-action="test-copy"><span>Chép từ bộ bài đang dùng</span></button></div></div>
        <button class="btn primary big" data-action="battle"><i class="end l"></i><span>Bắt đầu</span><i class="end r"></i></button>
      </div>
      ${this.testPicker()}
      ${this.detailModal()}
    </div>`;
  }


  // ------------------------------------------------------------------ Thám hiểm
  private chapterSel = 0;
  private stageSel: string | null = null;
  private stars(n: number, of = 3) {
    return `<span class="stars">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'on' : ''}">★</i>`).join('')}</span>`;
  }
  private explore() {
    const ch = CHAPTERS[this.chapterSel];
    const p = prog();
    const got = chapterStars(ch.id);
    const max = ch.stages.length * 3;
    const ms = STAR_MILESTONES.map((m) => {
      const done = milestoneClaimed(ch.id, m.stars), ready = milestoneReady(ch.id, m.stars);
      return `<button class="ms ${done ? 'done' : ready ? 'ready' : ''}" data-action="ms-claim" data-ch="${ch.id}" data-stars="${m.stars}" ${ready ? '' : 'disabled'}>
        ${chestChip(m.chest)}<b class="num">${m.stars}★</b><span class="small">${done ? 'Đã nhận' : ready ? 'Nhận' : esc(CHESTS[m.chest].name)}</span></button>`;
    }).join('');
    return `<div class="screen">${this.header('Thám hiểm')}
      <div class="tabs chapters">${CHAPTERS.map((c, i) => `<button class="${i === this.chapterSel ? 'on' : ''} ${chapterOpen(i) ? '' : 'locked'}" data-action="chapter" data-i="${i}" ${chapterOpen(i) ? '' : 'disabled'}>${chapterOpen(i) ? '' : SEC_ICON.lock}${esc(c.name)}</button>`).join('')}</div>
      <div class="scroll pad explore">
        <div class="panel chapter-head"><div class="row between"><b class="ttl">${esc(ch.name)}</b><span class="num">${got}/${max} ★</span></div>
          <div class="rule">${esc(ch.theme)}</div>
          <div class="ms-bar"><i style="width:${Math.min(100, (got / max) * 100)}%"></i></div>
          <div class="ms-row">${ms}</div></div>
        <div class="stage-path">${ch.stages.map((st) => {
          const open = stageOpen(st.id), n = p.explore.stars[st.id] ?? 0;
          return `<button class="stage ${st.boss ? 'boss' : ''} ${open ? '' : 'locked'} ${n ? 'done' : ''}" data-action="stage" data-id="${st.id}" ${open ? '' : 'disabled'}>
            <span class="no num">${ch.id + 1}-${st.index + 1}</span>
            ${st.boss ? `<img src="${cardArtUrl(st.bossCard!)}" alt=""/>` : ''}
            <span class="nm">${esc(st.name)}</span>
            ${open ? this.stars(n) : SEC_ICON.lock}
            ${st.require ? '<i class="req">!</i>' : ''}
          </button>`;
        }).join('')}</div>
      </div>
      ${this.stageModal()}
      ${this.detailModal()}
    </div>`;
  }

  private stageModal() {
    if (!this.stageSel) return '';
    const st = stageById(this.stageSel)!;
    const p = prog();
    const deck = activeDeck().cards;
    const ok = meetsRequirement(st.require, deck);
    const n = p.explore.stars[st.id] ?? 0;
    const best = p.explore.best[st.id];
    return `<div class="modal ${this.modalAnim ? 'enter' : ''}" data-action="close-stage">
      <div class="sheet stage-sheet" data-stop="1">
        <button class="x" data-action="close-stage">✕</button>
        <div class="muted small">${esc(CHAPTERS[st.chapter].name)} · màn ${st.index + 1}${st.boss ? ' · Trùm' : ''}</div>
        <h2>${esc(st.name)}</h2>
        <div class="chips"><span class="chip">Cấp đối thủ <b class="num">${st.level}</b></span><span class="chip">${DIFF_LABEL[st.difficulty]}</span>${best ? `<span class="chip">Nhanh nhất <b class="num">${best}</b>s</span>` : ''}</div>
        <div class="rule">${esc(st.rule)}</div>
        ${st.require ? `<div class="req-line ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✕'} ${esc(requirementText(st.require))}</div>` : ''}
        <div class="mini-deck">${st.aiDeck.map((id) => `<button class="mini" data-action="detail" data-id="${id}"><img src="${cardArtUrl(id)}" alt=""/><b class="mlv">Lv${st.level}</b></button>`).join('')}</div>
        <div class="star-goals">${starText(st).map((t, i) => `<div class="${i < n ? 'on' : ''}"><i>★</i>${t} ${chestChip(stageStarChests(st)[i])}</div>`).join('')}</div>
        <div class="row between small"><span>Lần đầu thắng: ${goldChip(st.gold)}</span>${n ? '<span class="muted">Đã nhận</span>' : ''}</div>
        <button class="btn primary" data-action="stage-go" data-id="${st.id}" ${ok ? '' : 'disabled'}><span>${ok ? 'Chiến đấu' : 'Bộ bài chưa đạt yêu cầu'}</span></button>
      </div>
    </div>`;
  }

  // ------------------------------------------------------------------ Nhiệm vụ
  private questScreen() {
    const p = prog();
    const list = (title: string, qs: typeof p.quests.daily, which: 'daily' | 'weekly', bonusDone: boolean, chest: ChestKind) => {
      const all = qs.every((q) => q.claimed);
      return `<div class="panel"><div class="row between"><b>${title}</b><span class="muted small">${qs.filter((q) => q.claimed).length}/${qs.length}</span></div>
        ${qs.map((q) => {
          const def = questDef(q.id), done = q.progress >= def.target;
          return `<div class="quest ${q.claimed ? 'claimed' : ''}"><div class="grow"><b class="qt">${esc(def.text)}</b>
            <div class="qbar ${done ? 'full' : ''}"><i style="width:${(q.progress / def.target) * 100}%"></i><b class="num">${q.progress}/${def.target}</b></div></div>
            <span class="qr">${chestChip(qs === p.quests.daily ? QUEST_CHEST.daily : QUEST_CHEST.weekly)}</span>
            <button class="btn sm ${done && !q.claimed ? 'primary' : ''}" data-action="claim-q" data-id="${q.id}" ${done && !q.claimed ? '' : 'disabled'}><span>${q.claimed ? 'Đã nhận' : 'Nhận'}</span></button></div>`;
        }).join('')}
        <div class="quest bonus"><div class="grow"><b class="qt">Hoàn thành tất cả</b></div>${chestChip(chest)}
          <button class="btn sm ${all && !bonusDone ? 'primary' : ''}" data-action="claim-qb" data-w="${which}" ${all && !bonusDone ? '' : 'disabled'}><span>${bonusDone ? 'Đã nhận' : 'Nhận'}</span></button></div>
      </div>`;
    };
    return `<div class="screen">${this.header('Nhiệm vụ')}
      <div class="scroll pad quests">
        ${list('Hằng ngày', p.quests.daily, 'daily', p.quests.dailyBonus, DAILY_BONUS)}
        ${list('Hằng tuần', p.quests.weekly, 'weekly', p.quests.weeklyBonus, WEEKLY_BONUS)}
      </div></div>`;
  }

  // ------------------------------------------------------------------ Phá kết giới (offline)
  /** Mix real players' defence decks into the barrier list (needs an account and phase1d.sql). */
  private async fillReal() {
    if (cloud.cloudState().status !== 'user') return;
    const opps = await cloud.barrierOpponents(barrierState().points);
    if (opps.length && injectRealOpponents(opps) && this.screen === 'barrier') this.rerender();
  }

  private barrierScreen() {
    const b = barrierState();
    const d = load();
    const left = BARRIER.perDay - b.attempts;
    const tile = (lab: string, chest: Parameters<typeof chestChip>[0], tip: string) => `<div class="bz-rw" data-tip="${esc(tip)}"><div class="bz-ico">${chestChip(chest)}</div><span>${lab}</span></div>`;
    const pct = Math.round((left / BARRIER.perDay) * 100);
    const defI = b.defense ?? 0;
    const defDeck = d.decks[defI] ?? d.decks[0];
    return `<div class="screen">${this.header('Phá kết giới')}
      <div class="scroll pad barrier">
        <div class="bz-hero">
          <div class="bz-seal"><svg viewBox="0 0 48 48" width="52" height="52"><path d="M24 3 42 10v13c0 11-7.5 18-18 22C13.500 41 6 34 6 23V10z" fill="#9f3434" stroke="#22120f" stroke-width="2"/><path d="M24 8 37 13v10c0 8.500-5.500 14-13 17.500C16.500 37 11 31.500 11 23V13z" fill="none" stroke="#e1b486" stroke-width="1.5"/><path d="M24 15l3 6 6 .8-4.500 4.200 1.200 6L24 29l-5.700 3 1.200-6L15 21.800 21 21z" fill="#f2d1b5"/></svg></div>
          <div class="bz-pts"><span>Điểm kết giới</span><b class="num">${b.points}</b></div>
          <div class="bz-left"><span>Lượt hôm nay</span><b class="num">${left}<small>/${BARRIER.perDay}</small></b><div class="bz-meter"><i style="width:${pct}%"></i></div></div>
        </div>
        <div class="bz-rewards">
          <div class="bz-rtitle">Phần thưởng</div>
          <div class="bz-rgrid">
            ${tile('Thắng', BARRIER.winChest, 'Mỗi kết giới thắng')}
            ${tile('Thua', BARRIER.loseChest, 'Mỗi kết giới thua')}
            ${tile('Thắng 3/5', BARRIER.bonus3, 'Thưởng thêm khi thắng 3 trong 5 kết giới')}
            ${tile('Thắng 5/5', BARRIER.bonus5, 'Thưởng thêm khi thắng cả 5 kết giới')}
          </div>
        </div>
        <div class="bar-list">${b.list.map((e, n) => `<div class="bar-card ${e.done ?? ''}">
          <div class="bar-head"><span class="bar-no num">${n + 1}</span><b class="ttl">${esc(e.name)}${e.real ? ' <span class="bar-real">Người chơi</span>' : ''}</b><span class="bar-pts"><span class="muted small">Cấp ${e.level}</span><b class="num">${e.points}</b></span></div>
          <div class="bar-deck">${e.deck.map((id) => `<img src="${cardArtUrl(id)}" alt=""/>`).join('')}</div>
          ${e.done ? `<div class="bar-done">${e.done === 'win' ? 'Đã phá' : 'Thất bại'}</div>` : `<button class="btn primary sm" data-action="bar-go" data-id="${e.id}" ${left > 0 ? '' : 'disabled'}><span>Phá</span></button>`}
        </div>`).join('')}</div>
        <button class="btn" data-action="bar-refresh"><span>Làm mới danh sách</span></button>
        <div class="panel"><b>Kết giới thủ dùng</b>
          <div class="seg">${d.decks.map((dk, i) => `<button class="${defI === i ? 'on' : ''}" data-action="bar-def" data-i="${i}">${i + 1}</button>`).join('')}</div>
          <div class="bar-deck def">${defDeck.cards.map((id) => `<img src="${cardArtUrl(id)}" alt="" data-tip="${esc(getCard(id).name)}"/>`).join('')}</div>
          <div class="muted small">Người chơi khác sẽ phá bộ này khi bật chơi trực tuyến.</div></div>
        <div class="panel"><b>Lịch sử phá</b>${b.history.length ? b.history.map((h) => `<div class="hist ${h.win ? 'win' : 'lose'}"><span>${esc(h.name)}</span><span>${h.win ? 'Thắng' : 'Thua'}</span><b class="num">${h.delta >= 0 ? '+' : ''}${h.delta}</b></div>`).join('') : '<div class="muted small">Chưa có.</div>'}</div>
      </div></div>`;
  }

  // ------------------------------------------------------------------ result extras per mode
  private resultExtra() {
    const r = this.lastResult!;
    if (r.stage) {
      const st = stageById((r.mode as { stage: string }).stage)!;
      return `<div class="rpanel"><h3>${esc(st.name)}</h3>${this.stars(r.stage.stars)}<div class="muted small">${r.stage.time} giây${r.stage.newStars ? ` · +${r.stage.newStars} sao mới` : ''}</div></div>`;
    }
    if (r.mode.kind === 'pvp') return `<div class="rpanel"><div class="rstats"><div><span>Điểm PvP</span><b class="num">${esc(this.pvpNote)}</b></div></div>${r.pvpBonus ? `<div class="muted small">${esc(r.pvpBonus)}</div>` : ''}</div>`;
    if (r.barrier) return `<div class="rpanel"><div class="rstats"><div><span>Điểm kết giới</span><b class="num">${r.barrier.delta >= 0 ? '+' : ''}${r.barrier.delta}</b></div></div></div>`;
    return '';
  }

  /** Player level bar: compact (menu) or full (profile / result) */
  private levelBar(info: PlayerInfo = playerInfo(), extra = '') {
    const pct = info.max ? 100 : Math.round((info.into / info.need) * 100);
    return `<div class="plv"><span class="plv-badge num">${info.level}</span><div class="plv-main"><div class="plv-top"><b>Cấp ${info.level}${info.max ? ' (tối đa)' : ''}</b><span class="num small">${info.max ? 'MAX' : `EXP ${info.into} / ${info.need}`}</span></div><div class="plv-track"><i style="width:${pct}%"></i></div>${extra}</div></div>`;
  }

  private achievementsPanel() {
    return `<div class="panel"><b>Thành tựu</b>${ACHIEVEMENTS.map((a) => {
      const t = achClaimed(a.id), maxed = t >= a.tiers.length;
      const goal = a.tiers[Math.min(t, a.tiers.length - 1)], v = a.value(), ready = !maxed && v >= goal;
      return `<div class="quest ${maxed ? 'claimed' : ''}"><div class="grow"><b class="qt">${esc(a.text(goal))}</b> <span class="muted small">bậc ${Math.min(t + 1, a.tiers.length)}/${a.tiers.length}</span>
        <div class="qbar ${ready || maxed ? 'full' : ''}"><i style="width:${Math.min(1, v / goal) * 100}%"></i><b class="num">${Math.min(v, goal)}/${goal}</b></div></div>
        ${maxed ? '' : chestChip(a.chests[t])}
        <button class="btn sm ${ready ? 'primary' : ''}" data-action="claim-ach" data-id="${a.id}" ${ready ? '' : 'disabled'}><span>${maxed ? 'Xong' : 'Nhận'}</span></button></div>`;
    }).join('')}</div>`;
  }

  // ------------------------------------------------------------------ profile: per-card statistics
  private pfModal: null | 'uses' | 'win' = null;
  /** Every card that has been played at least once, with its use count and win rate. */
  private cardRows() {
    const st = load().stats, games = st.cardGames ?? {}, wins = st.cardWins ?? {};
    return Object.entries(st.cardUses ?? {}).filter(([id, n]) => n > 0 && CARDS.some((c) => c.id === id)).map(([id, uses]) => {
      // "used" = in how many matches the card was played at least once (not how many times it was summoned)
      const g = games[id] ?? 0, w = wins[id] ?? 0;
      return { id, uses, games: g, wins: w, rate: g ? w / g : -1 };
    });
  }
  private cardStatPanels() {
    const rows = this.cardRows();
    const byUse = rows.filter((r) => r.games > 0).sort((a, b) => b.games - a.games || b.uses - a.uses).slice(0, 5);
    const byWin = rows.filter((r) => r.games >= 3).sort((a, b) => b.rate - a.rate || b.games - a.games).slice(0, 5);
    const tile = (r: (typeof rows)[number], val: string, sub: string) => `<button class="cs" data-action="detail" data-id="${r.id}"><img src="${cardArtUrl(r.id)}" alt=""/><span class="nm">${esc(getCard(r.id).name)}</span><b class="val num">${val}</b><span class="sub">${sub}</span></button>`;
    const head = (t: string, k: string) => `<div class="cstitle"><b>${t}</b><button class="btn sm" data-action="pf-open" data-k="${k}"><span>Xem tất cả</span></button></div>`;
    return `<div class="panel">${head('Thẻ dùng nhiều nhất', 'uses')}${byUse.length ? `<div class="cstats">${byUse.map((r) => tile(r, String(r.games), 'trận đã dùng')).join('')}</div>` : '<div class="cs-empty">Chưa có dữ liệu.</div>'}</div>
      <div class="panel">${head('Thẻ tỉ lệ thắng cao nhất', 'win')}${byWin.length ? `<div class="cstats">${byWin.map((r) => tile(r, `${Math.round(r.rate * 100)}%`, `${r.wins}/${r.games} trận`)).join('')}</div>` : '<div class="cs-empty">Cần dùng một thẻ ít nhất 3 trận để có tỉ lệ thắng.</div>'}</div>`;
  }
  private cardStatModal() {
    const k = this.pfModal!, rows = this.cardRows();
    const list = k === 'uses' ? rows.filter((r) => r.games > 0).sort((a, b) => b.games - a.games || b.uses - a.uses) : rows.filter((r) => r.games > 0).sort((a, b) => b.rate - a.rate || b.games - a.games);
    const max = Math.max(1, ...list.map((r) => (k === 'uses' ? r.games : 1)));
    return `<div class="modal enter" data-action="pf-close"><div class="sheet" data-stop="1">
      <button class="x" data-action="pf-close">✕</button>
      <h2>Thống kê thẻ</h2>
      <div class="cs-tabs"><button class="${k === 'uses' ? 'on' : ''}" data-action="pf-open" data-k="uses">Dùng nhiều nhất</button><button class="${k === 'win' ? 'on' : ''}" data-action="pf-open" data-k="win">Tỉ lệ thắng</button></div>
      <div class="cs-table">${list.length ? list.map((r) => {
        const pct = k === 'uses' ? r.games / max : Math.max(0, r.rate);
        const val = k === 'uses' ? String(r.games) : `${Math.round(r.rate * 100)}%`;
        const sub = k === 'uses' ? `dùng trong ${r.games} trận · thắng ${r.wins}` : `${r.wins} thắng / ${r.games} trận`;
        return `<button class="cs-row" data-action="detail" data-id="${r.id}"><img src="${cardArtUrl(r.id)}" alt=""/><div><div class="nm">${esc(getCard(r.id).name)}</div><div class="sub">${sub}</div><div class="pbar"><i style="width:${Math.round(pct * 100)}%"></i></div></div><b class="val num">${val}</b></button>`;
      }).join('') : '<div class="cs-empty">Chưa có dữ liệu.</div>'}</div>
    </div></div>`;
  }

  // ------------------------------------------------------------------ profile
  private favOpen = false;
  private avatarPanel() {
    const d = load(), pr = d.profile ?? {}, favs = (pr.favs ?? []).filter((id) => CARD_IDS.has(id));
    const name = cloud.cloudState().username || 'Bạn';
    const owned = CARDS.filter((c) => d.collection[c.id].owned);
    const slot = (id: string) => `<span class="ct r-${getCard(id).rarity}" data-tip="${esc(getCard(id).name)}"><img src="${cardArtUrl(id)}" alt=""/></span>`;
    return `<div class="panel pf-hero"><div class="pf-main">
        <div class="pf-avatar">${avatarHtml(pr.avatar, name, 'lg')}<div class="grow"><b class="pf-name">${esc(name)}</b>
          <div class="row"><label class="btn sm"><span>Tải avatar</span><input type="file" accept="image/*" data-action="pf-avatar" hidden/></label>${pr.avatar ? '<button class="btn sm" data-action="pf-avatar-clear"><span>Xóa</span></button>' : ''}</div></div></div>
        <div class="pf-lv">${this.levelBar(playerInfo())}</div></div>
      <div class="pf-favs"><div class="pf-favttl">★ Thẻ yêu thích</div>
        <div class="pf-fav">${favs.map(slot).join('') || '<span class="muted small">Chưa chọn</span>'}</div>
        <button class="btn sm" data-action="pf-fav-open"><span>${this.favOpen ? 'Xong' : 'Chọn'}</span></button></div></div>
      ${this.favOpen ? `<div class="panel ct-grid pf-pick">${owned.map((c) => `<button class="ctb ${favs.includes(c.id) ? 'on' : ''}" data-action="pf-fav" data-id="${c.id}"><span class="ct r-${c.rarity}"><img src="${cardArtUrl(c.id)}" alt=""/></span><small>${esc(c.name)}</small></button>`).join('')}</div>` : ''}`;
  }

  /** crop the picked image to a 96px square jpeg (~4 KB) so it fits in the save and on the leaderboard */
  private async setAvatar(file: File) {
    try {
      const img = new Image();
      const url = URL.createObjectURL(file);
      await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error('img')); img.src = url; });
      const s = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = 96;
      c.getContext('2d')!.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 96, 96);
      URL.revokeObjectURL(url);
      const d = load();
      (d.profile ??= {}).avatar = c.toDataURL('image/jpeg', 0.72);
      save();
      void online.pushRank(true);
      this.rerender();
    } catch { /* not an image */ }
  }

  // Xăm cầu phúc (cờ BLESS_ENABLED)
  private blessSel = new Set<string>();
  private blessToday: Record<string, string> | null = null;
  private blessMsg = '';
  private blessBusy = false;
  private loadBless() {
    if (this.blessToday || cloud.cloudState().status !== 'user') return;
    this.blessToday = {};
    void cloud.blessToday().then((rows) => { this.blessToday = Object.fromEntries(rows.map((r) => [r.item, r.status])); if (this.screen === 'profile') this.rerender(); }).catch(() => { this.blessToday = null; });
  }
  private blessingPanel() {
    if (!BLESS_ENABLED || cloud.cloudState().status !== 'user') return '';
    this.loadBless();
    const sent = this.blessToday ?? {};
    const ST: Record<string, string> = { pending: 'Đã gửi, chờ duyệt', approved: 'Đã được duyệt', rejected: 'Bị từ chối' };
    return `<div class="panel bless"><b>Xăm cầu phúc</b>
      <div class="muted small">Tick các mục bạn đã hoàn thành rồi gửi cho admin duyệt. Mỗi mục chỉ gửi được 1 lần mỗi ngày.</div>
      ${cloud.BLESS_ITEMS.map((b) => { const st = sent[b.id]; return `<label class="bless-row ${st ? 'sent' : ''}"><input type="checkbox" data-action="bless-toggle" data-id="${b.id}" ${st ? 'disabled' : ''} ${this.blessSel.has(b.id) ? 'checked' : ''}/><span class="grow">${b.label}</span><span class="muted small">${st ? ST[st] : b.reward}</span></label>`; }).join('')}
      <button class="btn primary" data-action="bless-send" ${this.blessSel.size && !this.blessBusy ? '' : 'disabled'}><span>${this.blessBusy ? 'Đang gửi...' : 'Gửi cho admin'}</span></button>
      ${this.blessMsg ? `<div class="small">${esc(this.blessMsg)}</div>` : ''}</div>`;
  }

  private profile() {
    const d = load();
    const st = d.stats;
    const games = st.wins + st.losses + st.draws;
    const owned = CARDS.filter((c) => d.collection[c.id].owned).length;
    const cell = (k: string, v: string) => `<div class="pf"><span class="muted small">${k}</span><b class="num">${v}</b></div>`;
    return `<div class="screen">${this.header('Cá nhân')}
      <div class="scroll pad profile">
        ${this.avatarPanel()}
        <div class="panel pfgrid">
          ${cell('Vàng', `${COIN} ${d.gold}`)}
          ${cell('Số trận', String(games))}
          ${cell('Thắng / Thua / Hòa', `${st.wins} / ${st.losses} / ${st.draws}`)}
          ${cell('Tỉ lệ thắng', games ? `${Math.round((st.wins / games) * 100)}%` : '-')}
          ${cell('Thẻ đã mở', `${owned} / ${CARDS.length}`)}
          ${cell('Rương đã mở', String(st.chestsOpened ?? 0))}
          ${cell('Sao Thám hiểm', String(Object.values(prog().explore.stars).reduce((a, n) => a + n, 0)))}
          ${cell('Điểm kết giới', String(prog().barrier.points))}
          ${cell('Điểm PvP', this.pv.rating && this.pv.rating.games ? String(this.pv.rating.rating) : 'Chưa có')}
        </div>
        ${this.blessingPanel()}
        ${this.achievementsPanel()}
        ${this.cardStatPanels()}
        ${this.accountChip()}
      </div>
      ${this.detailModal()}${this.pfModal && !this.detailId ? this.cardStatModal() : ''}
    </div>`;
  }

  // ------------------------------------------------------------------ card filter
  private static norm(t: string) {
    return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  }

  private filtered(list: CardDef[]) {
    const f = this.filt, q = App.norm(f.q.trim());
    const out = list.filter((c) =>
      (f.type === 'all' || c.type === f.type) &&
      (f.rar === 'all' || c.rarity === f.rar) &&
      (f.role === 'all' || cardRoles(c).includes(f.role as RoleId)) &&
      (f.cost === 'all' || (f.cost === '6' ? c.cost >= 6 : c.cost === Number(f.cost))) &&
      (!q || App.norm(c.name).includes(q) || App.norm(c.short ?? '').includes(q)));
    const ro = (c: CardDef) => RARITY_ORDER.indexOf(c.rarity);
    return out.sort((a, b) =>
      f.sort === 'name' ? a.name.localeCompare(b.name, 'vi')
        : f.sort === 'rarity' ? ro(b) - ro(a) || a.cost - b.cost
          : a.cost - b.cost || ro(a) - ro(b));
  }

  private filterBar() {
    const f = this.filt;
    const chip = (group: string, v: string, label: string) => `<button class="${(f as any)[group] === v ? 'on' : ''}" data-action="filt" data-g="${group}" data-v="${v}">${label}</button>`;
    const active = f.q || f.type !== 'all' || f.rar !== 'all' || f.cost !== 'all' || f.role !== 'all';
    return `<div class="filters">
      <div class="row"><input class="search" type="search" placeholder="Tìm theo tên hoặc kỹ năng…" value="${esc(f.q)}" data-action="search"/>
        <select data-action="sort" title="Sắp xếp">${([['cost', 'Quỷ hỏa'], ['rarity', 'Độ hiếm'], ['name', 'Tên']] as const).map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="chips-row">${chip('type', 'all', 'Tất cả')}${chip('type', 'shikigami', 'Thức thần')}${chip('type', 'totem', 'Đại linh')}${chip('type', 'spell', 'Phép')}</div>
      <div class="chips-row role-chips">${chip('role', 'all', 'Mọi vai trò')}${ROLES.map((r) => chip('role', r.id, `<span class="rico">${roleImg(r.id)}</span>${r.label}`)).join('')}</div>
      <div class="chips-row">${chip('rar', 'all', 'Mọi độ hiếm')}${RARITY_ORDER.map((r) => chip('rar', r, r)).join('')}</div>
      <div class="chips-row">${chip('cost', 'all', 'Mọi quỷ hỏa')}${['1', '2', '3', '4', '5'].map((c) => chip('cost', c, `${FIRE}${c}`)).join('')}${chip('cost', '6', `${FIRE}6+`)}
        ${active ? '<button class="clear" data-action="filt-clear">✕ Bỏ lọc</button>' : ''}</div>
    </div>`;
  }

  /** Re-render only the filtered grid (keeps the search box focused while typing). */
  private refreshGrid() {
    const grid = this.root.querySelector('[data-grid]') as HTMLElement | null;
    if (!grid) return this.rerender();
    grid.innerHTML = this.poolGrid();
    const cnt = this.root.querySelector('[data-count]');
    if (cnt) cnt.textContent = String(grid.querySelectorAll('.card').length);
  }

  // ------------------------------------------------------------------ deck builder
  // Tap a card to select it, then tap another to swap: deck card + deck card swaps places,
  // deck card + pool card (either order) puts the pool card in. Drag & drop still works.
  private deckBuilder() {
    const d = load();
    const deck = d.decks[d.activeDeck];
    const avg = deck.cards.reduce((s, id) => s + getCard(id).cost, 0) / 10;
    const sel = this.deckSel;
    const selId = sel.slot !== null ? deck.cards[sel.slot] : sel.pick;
    const bar = selId
      ? `<div class="selbar r-${getCard(selId).rarity}">
          <img src="${cardArtUrl(selId)}" alt=""/>
          <div class="grow"><b>${esc(getCard(selId).name)}</b></div>
          <button class="btn sm" data-action="sel-detail">ⓘ Chi tiết</button>
          <button class="btn sm primary ${sel.swap ? 'on' : ''}" data-action="deck-swap"><span>${sel.swap ? 'Chọn thẻ để đổi…' : '⇄ Đổi chỗ'}</span></button>
          <button class="btn sm" data-action="cancel-swap">Hủy</button>
        </div>`
      : '';
    return `<div class="screen">${this.header('Bộ bài')}
      <div class="tabs decktabs">${d.decks.map((_dk, i) => `<button class="${i === d.activeDeck ? 'on' : ''}" data-action="deck-tab" data-i="${i}"><span class="num">${i + 1}</span></button>`).join('')}</div>
      <div class="scroll deck-cols"><section class="deck-col">
        <div class="row between pad"><span class="elx-avg" title="Quỷ hỏa trung bình">${FIRE}<b class="num">${avg.toFixed(1)}</b></span>
          <button class="btn sm suggest" data-action="deck-suggest"><span>Gợi ý bộ bài</span></button>
          ${(() => {
            const ok = PRESET_DECKS.map((p, i) => ({ p, i })).filter(({ p }) => p.cards.every((id) => d.collection[id]?.owned));
            return ok.length ? `<select data-action="preset">${['<option value="">Nạp bộ mẫu…</option>', ...ok.map(({ p, i }) => `<option value="${i}">${esc(p.name)}</option>`)].join('')}</select>` : '';
          })()}</div>
        ${(() => { const h = deckHints(deck.cards); return `<div class="deck-hint ${h.length ? '' : 'ok'}">${h.length ? `Gợi ý nhẹ: bộ bài đang thiếu ${h.join(', ')}.` : 'Bộ bài khá cân đối.'}</div>`; })()}
        <div class="deck-grid">${deck.cards.map((id, i) => `<div class="slotwrap">${this.cardTile(id, { action: 'deck-tap', showName: true, cls: `${sel.slot === i ? 'sel' : selId && sel.swap ? 'target' : ''} ${canUpgrade(id) ? 'up' : ''}`, data: `data-i="${i}" data-ctx="slot"` })}</div>`).join('')}</div>
        </section><section class="pool-col">
        <h3 class="pad">Bộ sưu tập <span class="muted small"><span data-count hidden>${this.poolList().length}</span>${CARDS.filter((c) => d.collection[c.id].owned).length}/${CARDS.length} loại</span></h3>
        ${this.filterBar()}
        <div class="card-grid" data-grid="pool">${this.poolGrid()}</div>
      </section></div>
      ${bar}
      ${this.detailModal()}
    </div>`;
  }

  private poolList() {
    const d = load();
    const inDeck = new Set(d.decks[d.activeDeck].cards);
    // every card: owned & free first, then those already in the deck (shown as 'in use'), locked ones last (view only)
    return this.filtered(CARDS.slice()).sort((a, b) => Number(!d.collection[a.id].owned) - Number(!d.collection[b.id].owned) || Number(inDeck.has(a.id)) - Number(inDeck.has(b.id)));
  }

  private poolGrid() {
    const sel = this.deckSel;
    const list = this.poolList();
    if (!list.length) return '<p class="muted pad">Không có thẻ nào khớp bộ lọc.</p>';
    const d0 = load(), col = d0.collection, inDeck = new Set(d0.decks[d0.activeDeck].cards);
    return list.map((c) => `<div class="slotwrap">${inDeck.has(c.id)
      ? this.cardTile(c.id, { action: 'detail', showName: true, cls: 'inuse' })
      : col[c.id].owned
      ? this.cardTile(c.id, { action: 'deck-tap', showName: true, cls: `${sel.pick === c.id ? 'sel' : sel.swap ? 'target' : ''} ${canUpgrade(c.id) ? 'up' : ''}`, data: 'data-ctx="pick"' })
      : this.cardTile(c.id, { action: 'detail', showName: true })}</div>`).join('');
  }

  // ------------------------------------------------------------------ card detail
  private detailId: string | null = null;
  private detailCtx: { slot?: number; pick?: boolean } = {};
  private flash = '';
  private detailModal() {
    if (!this.detailId) return '';
    const d = getCard(this.detailId);
    const save0 = load();
    const p = save0.collection[d.id];
    const cost = upgradeCost(d.id, p.level);
    const rows = this.statRows(d, p.level, Math.min(LEVELS.max, p.level + 1));
    const prog = cost ? Math.min(1, p.copies / cost.copies) : 1;
    const needCopies = cost ? Math.max(0, cost.copies - p.copies) : 0;
    const needGold = cost ? Math.max(0, cost.gold - save0.gold) : 0;
    const inDeck = this.screen === 'deck' && this.detailCtx.slot !== undefined;
    const inPool = this.screen === 'deck' && this.detailCtx.pick;
    const deckBtn = inDeck
      ? `<button class="btn" data-action="swap-from-slot" data-i="${this.detailCtx.slot}">⇄ Đổi thẻ này</button>`
      : inPool ? `<button class="btn" data-action="use-card" data-id="${d.id}">＋ Đưa vào bộ bài</button>` : '';
    return `<div class="modal ${this.modalAnim ? 'enter' : ''}" data-action="close-detail">
      <div class="sheet r-${d.rarity}" data-stop="1">
        <button class="x" data-action="close-detail">✕</button>
        <div class="detail-top">
          <img src="${cardArtUrl(d.id)}"/>
          <div>
            <div class="chips">${rarTag(d.rarity, 'big')}<span class="chip">${TYPE_LABEL[d.type]}</span><span class="chip flame">${FIRE} <b class="num">${d.cost}</b></span></div>
            <h2>${esc(d.name)}</h2>
            ${p.owned ? `<div class="lvl"><span class="lvbadge">Cấp <b class="num">${p.level}</b></span><span class="muted small">/ ${LEVELS.max}</span></div>` : ''}
          </div>
        </div>
        ${this.flash ? `<div class="toast">${this.flash}</div>` : ''}
        <div class="chips role-line">${cardRoles(d).map((r) => `<span class="chip role" title="${esc(ROLE_BY_ID[r].desc)}"><span class="rico">${roleImg(r)}</span>${ROLE_BY_ID[r].label}</span>`).join('')}</div>
        <p class="desc">${describeAt(d, p.level, esc, true)}</p>
        <div class="statgrid">
          ${rows.map(([k, v]) => `<div class="st">${statIcon(k)}<span class="k">${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}
        </div>
        <div class="upbox">
          ${!p.owned ? `<div class="center locked-note">${SEC_ICON.lock}<span>Chưa mở khóa. Mở rương trong Túi đồ để nhận thẻ này.</span></div>` : cost
            ? `<div class="row between small"><span>Nâng cấp lên cấp ${p.level + 1}</span><span>${COIN} <b class="num">${cost.gold}</b> <span class="muted">(có ${save0.gold})</span></span></div>
               <div class="upbar ${prog >= 1 ? 'full' : ''}"><i style="width:${prog * 100}%"></i><b>${p.copies}/${cost.copies} thẻ</b></div>
               ${needGold && !needCopies ? `<div class="muted small">Thiếu ${COIN} ${needGold} vàng.</div>` : ''}
               <button class="btn primary" data-action="upgrade" data-id="${d.id}" ${canUpgrade(d.id) ? '' : 'disabled'}>Nâng cấp · ${COIN} ${cost.gold}</button>`
            : '<div class="center muted">Đã đạt cấp tối đa</div>'}
          ${deckBtn}
        </div>
      </div>
    </div>`;
  }

  private statRows(d: CardDef, lv: number, lv2: number): [string, string, string][] {
    const rows: [string, string, string][] = [];
    const same = (k: string, v: string) => rows.push([k, v, v]);
    if (d.type === 'spell') {
      const s = d.spell!;
      const a = spellDamageAt(d, lv), b = spellDamageAt(d, lv2);
      if (s.damage) rows.push(['Sát thương', String(a.damage), String(b.damage)]);
      if (s.damage) rows.push(['Sát thương công trình', String(a.towerDamage), String(b.towerDamage)]);
      same('Phạm vi', `${s.radius} ô`);
      if (s.duration) rows.push(['Thời gian hiệu lực', `${spellDurationAt(d, lv)} giây`, `${spellDurationAt(d, lv2)} giây`]);
      if (s.effect === 'purify') rows.push(['Tăng tốc chạy', `${Math.round(2.5 * spellDurMul(d, lv) * 10) / 10} giây`, `${Math.round(2.5 * spellDurMul(d, lv2) * 10) / 10} giây`]);
      if (s.effect === 'war_song') rows.push(['Choáng đợt 3', `${Math.round(0.8 * spellDurMul(d, lv) * 100) / 100} giây`, `${Math.round(0.8 * spellDurMul(d, lv2) * 100) / 100} giây`]);
      if (s.projectileSpeed) same('Tốc độ vật thể', `${s.projectileSpeed} ô/giây`);
      if (s.params.value) same('Hiệu lực', `${Math.round(s.params.value * 100)}%`);
      if (s.params.shield) same('Khiên', String(s.params.shield));
      return rows;
    }
    const members = (d.spawn ? d.spawn.map((sp) => ({ def: getCard(sp.unit), scale: sp.scale })) : [{ def: d, scale: 1 }])
      .filter((m, i, arr) => arr.findIndex((o) => o.def.id === m.def.id && o.scale === m.scale) === i);
    for (const m of members) {
      const A = unitStatsAt(m.def, lv, m.scale), B = unitStatsAt(m.def, lv2, m.scale);
      const pre = members.length > 1 ? `${m.def.name}: ` : '';
      rows.push([pre + 'Máu', String(A.hp), String(B.hp)]);
      rows.push([pre + 'Công', String(A.damage), String(B.damage)]);
      if (members.length > 1) continue;
      same('Tốc đánh', `${A.hitSpeed} giây`);
      if (A.buildingMul && A.buildingMul !== 1) rows.push(['Sát thương công trình', String(Math.round(A.damage * A.buildingMul)), String(Math.round(B.damage * A.buildingMul))]);
      same('Chờ đánh lần đầu', `${A.firstHitDelay} giây`);
      same('Phạm vi đánh', A.attackShape === 'cone' ? `Hình quạt ${A.aoeRadius} ô` : A.aoeRadius ? `${A.aoeRadius} ô` : 'Đơn mục tiêu');
      same('Tầm đánh', A.range < 1 ? 'Cận chiến' : `${A.range} ô`);
      if (d.type !== 'totem') same('Tốc chạy', `${A.speed} ô/giây`);
      same('Mục tiêu', A.targets.length >= 3 ? 'Tất cả đơn vị' : A.targets.map((t) => TARGET_LABEL[t]).join(', '));
      same('Vùng mục tiêu', A.targetLayers.includes('air') ? 'Tất cả' : 'Mặt đất');
      same('Di chuyển', MOVE_LABEL[A.movement]);
      if (d.type !== 'totem') same('Số lượng đơn vị', String(unitCount(d)));
      if (A.lifetime) same('Thời gian tồn tại', `${A.lifetime} giây`);
      same('Chờ triệu hồi', `${A.deployTime} giây`);
    }
    if (members.length > 1) {
      same('Số lượng đơn vị', String(unitCount(d)));
      same('Chờ triệu hồi', '1 giây');
    }
    return rows;
  }

  // ------------------------------------------------------------------ bag (chests)
  private loot: ChestLoot | null = null;
  /** selected item in the bag grid */
  private bagSel: ChestKind | null = null;
  private bag() {
    const d = load();
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    // every item is one grid cell; chests are the only item kind for now
    const items = CHEST_KINDS.filter((k) => (d.chests[k] ?? 0) > 0).map((k) => ({ kind: k, n: d.chests[k] ?? 0 }));
    if (!this.bagSel || !items.some((it) => it.kind === this.bagSel)) this.bagSel = items[0]?.kind ?? null;
    const cols = 5, cells = Math.max(20, Math.ceil(items.length / cols) * cols);
    const sel = this.bagSel;
    const info = sel ? (() => {
      const c = CHESTS[sel], n = d.chests[sel] ?? 0;
      return `<div class="panel item-info">
        <div class="ii-top"><div class="ii-img">${CHEST(sel)}</div>
          <div class="grow"><b class="ttl">${c.name}</b><div class="muted small">Đang có <b class="num">${n}</b></div>
            <div class="desc-t">Mở ra nhận <b class="num">${c.cards}</b> thẻ ngẫu nhiên và ${COIN} <b class="num">${c.gold}</b> vàng.</div></div></div>
        <div class="odds">${(['N', 'R', 'SR', 'SSR'] as const).filter((r) => c.odds[r] > 0).map((r) => `<span class="chip r-${r}">${r} <b class="num">${pct(c.odds[r])}</b></span>`).join('')}</div>
        <button class="btn primary" data-action="open-chest" data-k="${sel}"><span>Mở</span></button>
      </div>`;
    })() : `<div class="panel item-info center muted">Túi đồ trống. Thắng trận, làm nhiệm vụ và thành tựu để nhận rương.</div>`;
    const grid = Array.from({ length: cells }, (_, i) => {
      const it = items[i];
      if (!it) return '<div class="slot empty"></div>';
      return `<button class="slot item k-${it.kind} ${it.kind === sel ? 'on' : ''}" data-action="bag-sel" data-k="${it.kind}" title="${CHESTS[it.kind].name}">
        ${CHEST(it.kind)}<b class="cnt num">${it.n}</b></button>`;
    }).join('');
    return `<div class="screen">${this.header('Túi đồ')}
      <div class="scroll pad bag">
        ${info}
        <div class="panel"><div class="item-grid">${grid}</div></div>
      </div>
      ${this.lootModal()}
    </div>`;
  }

  /** Sparkles when a chest opens: a gold burst from the chest, then a burst on every new / high-rarity card as it pops in. */
  private celebrateLoot() {
    requestAnimationFrame(() => {
      burstAt(this.root.querySelector('.loot-head .ico.chest'), 30);
      this.root.querySelectorAll<HTMLElement>('.lcard').forEach((el, i) => {
        const hot = el.classList.contains('new') || el.classList.contains('r-SSR') || el.classList.contains('r-SR');
        if (!hot || i > 24) return;
        window.setTimeout(() => burstAt(el, el.classList.contains('r-SSR') ? 22 : 12, el.classList.contains('r-SSR') ? 'gold' : 'rose'), 120 + Math.min(i, 30) * 45);
      });
    });
  }

  private lootModal() {
    const L = this.loot;
    if (!L) return '';
    const fresh = L.cards.filter((c) => c.isNew).length;
    // group duplicates: one tile per card with a ×N count, new cards first, then by rarity
    const grouped = new Map<string, { id: string; n: number; isNew: boolean }>();
    for (const c of L.cards) {
      const g = grouped.get(c.id);
      if (g) { g.n++; g.isNew ||= c.isNew; } else grouped.set(c.id, { id: c.id, n: 1, isNew: c.isNew });
    }
    const list = [...grouped.values()].sort((a, b) => Number(b.isNew) - Number(a.isNew) ||
      RARITY_ORDER.indexOf(getCard(b.id).rarity) - RARITY_ORDER.indexOf(getCard(a.id).rarity));
    const left = load().chests[L.kind] ?? 0;
    return `<div class="modal loot ${this.modalAnim ? 'enter' : ''}">
      <div class="sheet" data-stop="1">
        <div class="loot-head">${CHEST(L.kind, 'open')}<div><h2>${CHESTS[L.kind].name}</h2>
          <div class="muted small">${L.cards.length} thẻ${fresh ? ` · <b class="new-t">${fresh} thẻ mới</b>` : ''} · ${COIN} +${L.gold}</div></div></div>
        <div class="loot-grid">${list.map((g, i) => {
          const c = getCard(g.id);
          return `<div class="lcard r-${c.rarity} ${g.isNew ? 'new' : ''}" style="animation-delay:${Math.min(i, 30) * 45}ms">
            <img src="${cardArtUrl(g.id)}" alt=""/>${rarTag(c.rarity)}
            ${g.isNew ? '<span class="newtag">Mới</span>' : ''}${g.n > 1 || !g.isNew ? `<b class="cnt num">+${g.isNew ? g.n - 1 : g.n}</b>` : ''}
            <span class="nm">${esc(c.name)}</span></div>`;
        }).join('')}</div>
        <div class="grid2">${left ? `<button class="btn primary" data-action="open-chest" data-k="${L.kind}"><span>Mở tiếp (${left})</span></button>` : ''}
          <button class="btn" data-action="close-loot"><span>Xong</span></button></div>
      </div>
    </div>`;
  }

  private online = new OnlinePanel(() => { if (this.screen === 'rank' || this.screen === 'market') this.rerender(); });
  private admin = new AdminPanel(() => { if (this.screen === 'admin') this.rerender(); });

  // ------------------------------------------------------------------ account / cloud save
  private acc = { tab: 'login' as 'login' | 'reg', u: '', p: '', confirmOut: false, gate: false };

  private accountChip() {
    const c = cloud.cloudState();
    const label = c.status === 'user' ? esc(c.username) : c.status === 'guest' ? 'Khách (chưa có tài khoản)' : 'Chưa đăng nhập';
    const sub = c.status === 'out' ? 'Đăng nhập để lưu tiến trình lên mạng' : c.conflict ? 'Cần chọn dữ liệu' : 'Đã bật lưu trên mạng';
    return `<div class="panel row accchip"><div><b>${label}</b><div class="muted small">${sub}</div></div>
      <button class="btn sm" data-action="go" data-to="account">${c.status === 'out' ? 'Đăng nhập' : 'Tài khoản'}</button></div>`;
  }

  private accountScreen() {
    const c = cloud.cloudState();
    const form = (btn: string, act: string) => `
      <input class="search" id="acc-u" type="text" autocomplete="username" autocapitalize="none" maxlength="16" placeholder="Tên đăng nhập (a-z, 0-9, _)" value="${esc(this.acc.u)}" data-action="acc-u"/>
      <input class="search" id="acc-p" type="password" autocomplete="${act === 'acc-login' ? 'current-password' : 'new-password'}" placeholder="Mật khẩu (từ 6 ký tự)" value="${esc(this.acc.p)}" data-action="acc-p"/>
      <button class="btn primary" data-action="${act}" ${c.busy ? 'disabled' : ''}>${btn}</button>`;
    let body = '';
    if (c.conflict) {
      const t = new Date(c.conflict.cloudAt).toLocaleString('vi-VN');
      body = `<div class="panel"><b>Dữ liệu trên máy và trên mạng khác nhau</b>
        <div class="muted small">Bản trên mạng lưu lúc ${esc(t)}. Chọn bản muốn giữ, bản còn lại sẽ bị ghi đè.</div>
        <button class="btn" data-action="acc-cloud" ${c.busy ? 'disabled' : ''}>Dùng dữ liệu trên mạng</button>
        <button class="btn primary" data-action="acc-local" ${c.busy ? 'disabled' : ''}>Dùng dữ liệu máy này</button></div>`;
    } else if (c.status === 'out') {
      body = `<div class="panel"><div class="seg"><button class="${this.acc.tab === 'login' ? 'on' : ''}" data-action="acc-tab" data-v="login">Đăng nhập</button><button class="${this.acc.tab === 'reg' ? 'on' : ''}" data-action="acc-tab" data-v="reg">Tạo tài khoản</button></div>
        ${this.acc.tab === 'login' ? form('Đăng nhập', 'acc-login') : form('Tạo tài khoản', 'acc-reg')}
        <div class="muted small">Dữ liệu chơi trên máy này sẽ được đưa lên tài khoản mới.</div></div>`;
    } else if (c.status === 'guest') {
      body = `<div class="panel"><b>Cần đăng ký tài khoản để chơi tiếp</b><div class="muted small">Tiến trình khách hiện tại được giữ nguyên.</div>${form('Tạo tài khoản', 'acc-up')}</div>${this.accSession(c)}`;
    } else {
      body = `<div class="panel"><b>${esc(c.username)}</b><div class="muted small">${c.syncedAt ? `Đồng bộ lúc ${new Date(c.syncedAt).toLocaleTimeString('vi-VN')}` : 'Chưa đồng bộ trong lần mở này'}</div>
        <button class="btn" data-action="acc-sync" ${c.busy ? 'disabled' : ''}>Đồng bộ ngay</button></div>${this.accSession(c)}`;
    }
    const top = this.acc.gate ? '<div class="title"><div class="torii"></div><h1>ZOMJ <span>Combat</span></h1></div>' : this.header('Tài khoản');
    return `<div class="screen">${top}
      <div class="scroll pad profile">${body}${c.msg ? `<div class="panel accmsg">${esc(c.msg)}</div>` : ''}${c.busy ? '<div class="muted small" style="text-align:center">Đang xử lý…</div>' : ''}</div></div>`;
  }

  private accSession(c: cloud.CloudState) {
    return `<div class="panel">${this.acc.confirmOut
      ? `<b>Đăng xuất?</b><div class="muted small">${c.status === 'guest' ? 'Tài khoản khách sẽ không đăng nhập lại được.' : 'Dữ liệu vẫn nằm trên mạng, đăng nhập lại để lấy.'}</div>
         <button class="btn danger" data-action="acc-out" ${c.busy ? 'disabled' : ''}>Đăng xuất</button><button class="btn" data-action="acc-out-no">Hủy</button>`
      : `<button class="btn" data-action="acc-out-ask">Đăng xuất</button>`}</div>`;
  }

  private async accDo(a: string) {
    const { u, p } = this.acc;
    const need = () => {
      if (!cloud.validUsername(u)) { this.accErr('Tên gồm 3-16 ký tự: chữ thường không dấu, số hoặc _.'); return false; }
      if (p.length < 6) { this.accErr('Mật khẩu tối thiểu 6 ký tự.'); return false; }
      return true;
    };
    if (a === 'acc-login' && need()) await cloud.signIn(u, p);
    else if (a === 'acc-reg' && need()) await cloud.signUp(u, p);
    else if (a === 'acc-up' && need()) await cloud.upgradeGuest(u, p);
    else if (a === 'acc-sync') await cloud.syncNow();
    else if (a === 'acc-cloud') await cloud.resolveConflict(true);
    else if (a === 'acc-local') await cloud.resolveConflict(false);
    else if (a === 'acc-out') { await cloud.signOut(); this.acc.confirmOut = false; this.acc.p = ''; this.acc.gate = true; this.show('account'); return; }
    if (cloud.cloudState().status !== 'out' && !cloud.cloudState().msg) this.acc.p = '';
    if (a === 'acc-login' || a === 'acc-reg' || a === 'acc-up') void cloud.refreshGameStatus();
    if (this.acc.gate && cloud.cloudState().status !== 'out' && !cloud.cloudState().conflict) { this.acc.gate = false; this.show('menu'); this.checkTutorial(); return; }
    this.rerender();
  }
  private accErr(m: string) { cloud.cloudState().msg = m; this.rerender(); }

  // ------------------------------------------------------------------ settings
  private settings() {
    const s = load().settings;
    const tog = (k: 'showDamageNumbers' | 'reducedEffects', label: string) =>
      `<label class="toggle"><input type="checkbox" data-action="toggle" data-k="${k}" ${s[k] ? 'checked' : ''}/> <span>${label}</span></label>`;
    return `<div class="screen">${this.header('Cài đặt')}
      <div class="scroll pad">
        <div class="panel">${tog('showDamageNumbers', 'Hiện số sát thương')}${tog('reducedEffects', 'Giảm hiệu ứng (máy yếu)')}</div>
        <div class="panel"><b>Hướng dẫn</b><button class="btn" data-action="tut-replay"><span>Xem lại hướng dẫn chơi</span></button></div>
        <div class="panel"><b>Dữ liệu</b>
          <button class="btn danger" data-action="reset">Xóa dữ liệu và chơi lại từ đầu</button></div>
      </div></div>`;
  }

  // ------------------------------------------------------------------ result
  private resultScreen() {
    const r = this.lastResult;
    if (!r) return '';
    const { result, reward, world } = r;
    const win = result.winner === 0, draw = result.winner === -1;
    const opponent = r.mode.kind === 'pvp' ? r.mode.oppName || 'Đối thủ' : 'AI';
    const reason: Record<string, string> = {
      king: win ? 'Đã phá hủy đền chính của đối thủ!' : 'Đền chính của bạn đã bị phá hủy.',
      defend: 'Bạn đã giữ vững đền chính đến hết giờ!',
      crowns: 'Hết giờ: bên phá nhiều đền hơn thắng.',
      overtime: 'Hiệp phụ: bên phá đền trước thắng.',
      hp: 'Hết hiệp phụ: so sánh máu các đền còn lại.',
      draw: 'Hai bên bất phân thắng bại.',
      surrender: win ? 'Đối thủ đã đầu hàng.' : 'Bạn đã đầu hàng.',
    };
    const crowns = (n: number, side: number) => [0, 1, 2].map((i) => `<i class="crown ${i < n ? `on s${side}` : ''}"></i>`).join('');
    // rewards: every kind is a same-size tile with its amount underneath
    const tiles: Tile[] = [];
    if (r.mode.kind !== 'test' && r.mode.kind !== 'tutorial') {
      const gold = reward.gold + (r.stage?.gold ?? 0);
      if (gold > 0) tiles.push(goldTile(gold));
      for (const k of [...(r.stage?.chests ?? []), r.barrier?.chest, r.barrier?.bonus, reward.chest]) if (k) tiles.push(chestTile(k));
      const cnt = new Map<string, number>();
      for (const id of reward.cards) cnt.set(id, (cnt.get(id) ?? 0) + 1);
      for (const [id, n] of cnt) tiles.push(cardRewardTile(id, n));
    }
    return `<div class="result ${win ? 'win' : draw ? 'draw' : 'lose'}"><div class="rcard">
      <div class="rtitle"><h1>${win ? 'CHIẾN THẮNG' : draw ? 'HÒA' : 'THẤT BẠI'}</h1></div>
      <p class="rreason">${reason[result.reason]}</p>
      <div class="score"><div><span class="muted">Bạn</span><div>${crowns(result.crowns[0], 0)}</div></div><div class="vs">${result.crowns[0]} - ${result.crowns[1]}</div><div><span class="muted">${esc(opponent)}</span><div>${crowns(result.crowns[1], 1)}</div></div></div>
      ${this.resultExtra()}
      ${r.xp ? `<div class="rpanel"><h3>EXP</h3>${this.levelBar(playerInfo(), `<div class="small">+${r.xp.gained} EXP${r.xp.to > r.xp.from ? ` · <b>Lên cấp ${r.xp.to}!</b>` : ''}</div>`)}${r.xp.to > r.xp.from ? `<div class="small">Đền của bạn mạnh hơn.</div>` : ''}</div>` : ''}
      <div class="rpanel"><h3>Phần thưởng</h3>${tiles.length ? rewardGrid(tiles) : `<div class="muted">${r.mode.kind === 'tutorial' ? 'Trận tập không có phần thưởng. Giờ hãy vào Thám hiểm để chơi thật!' : r.mode.kind === 'test' ? 'Trận thử nghiệm không có phần thưởng.' : 'Không có phần thưởng.'}</div>`}</div>
      <div class="rpanel"><div class="rstats"><div><span>Thẻ đã dùng</span><b class="num">${world.sides[0].cardsPlayed}</b></div><div><span>Quỷ hỏa đã tiêu</span><b class="num">${world.sides[0].elixirSpent}</b></div></div></div>
      <div class="rbtns">${r.mode.kind === 'barrier' || r.mode.kind === 'pvp' || r.mode.kind === 'tutorial' ? '' : '<button class="btn primary" data-action="battle"><span>Chơi lại</span></button>'}<button class="btn" data-action="go" data-to="${r.mode.kind === 'tutorial' ? 'menu' : r.mode.kind}"><span>Thoát</span></button></div>
    </div></div>`;
  }

  // ------------------------------------------------------------------ PvP
  private pvpNote = '';
  private pvpMissions: PvpMissionStatus | null = null;
  private pvpClaiming = false;
  private pv: { phase: 'idle' | 'search' | 'found'; since: number; msg: string; rating: { rating: number; games: number; wins: number } | null; opp?: string } = { phase: 'idle', since: 0, msg: '', rating: null };
  private pvTimer = 0;
  private pvTab: 'solo' | 'duo' = 'solo';
  private pvPartner = '';
  private pvPByName = false;
  private pvSocial: pvp.Social | null = null;
  private pvInviting = false;
  private pvFound: { state: 'loading' | 'none' | 'ok'; p?: pvp.PlayerFound } | null = null;

  private pvpClock() {
    const now = Date.now(), event = pvpSchedule(now);
    const seconds = Math.max(0, Math.ceil((event.until - now) / 1000));
    const clock = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((n) => String(n).padStart(2, '0')).join(':');
    const window = event.active ?? event.next;
    return `<div class="row between"><b>Giờ vàng PvP</b><b class="num">${clock}</b></div>
      <div class="muted small">${event.active ? 'Còn lại' : 'Bắt đầu sau'} · ${window.time} giờ Việt Nam · ${window.label}</div>
      ${event.weekend ? '<div class="small">Cuối tuần · +1 mảnh Thức thần mỗi trận hoàn thành</div>' : ''}`;
  }

  private pvpMissionPanel() {
    const progress = this.pvpMissions;
    const rows = PVP_MISSIONS.map((mission) => {
      const count = mission.id === 'week10' ? progress?.weekGames
        : mission.id.startsWith('win') ? progress?.dayWins : progress?.dayGames;
      const claimed = progress?.claimed.includes(mission.id);
      return `<div class="pvp-mission"><span>${mission.label}<small>${mission.reward} · ${count === undefined ? '–' : Math.min(count, mission.target)}/${mission.target}</small></span>
        <button class="btn sm" data-action="pvp-mission" data-id="${mission.id}" ${this.pvpClaiming || claimed || (count ?? 0) < mission.target ? 'disabled' : ''}>${claimed ? 'Đã nhận' : 'Nhận'}</button></div>`;
    }).join('');
    return `<div class="panel"><b>Nhiệm vụ PvP</b><div class="muted small">Trận người thật đã xác nhận và trận AI hoàn thành đều được tính.</div>${rows}</div>`;
  }

  private async refreshPvpMissions() {
    const uid = cloud.myUid();
    if (!uid) return;
    try {
      const status = await pvp.missions();
      if (uid !== cloud.myUid()) return;
      if (JSON.stringify(status) === JSON.stringify(this.pvpMissions)) return;
      this.pvpMissions = status;
      if (this.screen === 'pvp' || this.screen === 'result') this.rerender();
    } catch { /* leave the existing view available */ }
  }

  private async receivePvpMission(id: PvpMissionId) {
    if (this.pvpClaiming) return;
    this.pvpClaiming = true;
    this.rerender();
    try {
      const ok = await pvp.claimMission(id);
      if (ok) await cloud.syncNow();
      this.pv.msg = ok ? 'Đã gửi phần thưởng nhiệm vụ.' : 'Nhiệm vụ chưa đủ tiến độ hoặc đã nhận.';
      await this.refreshPvpMissions();
    } catch {
      this.pv.msg = 'Chưa nhận được phần thưởng. Hãy thử lại.';
    } finally {
      this.pvpClaiming = false;
      if (this.screen === 'pvp') this.rerender();
    }
  }

  private pvpScreen() {
    const d = load(), pv = this.pv;
    const deck = d.decks[d.activeDeck];
    const lvl = playerLevel();
    const secs = Math.floor((Date.now() - pv.since) / 1000);
    const body = !cloud.cloudState().username ? '<div class="panel center muted">Cần đăng nhập tài khoản để chơi PvP.</div>' : `
      <div class="panel"><b>Điểm PvP</b><div class="rstats"><div><span>Điểm</span><b class="num">${pv.rating?.rating ?? '…'}</b></div><div><span>Trận</span><b class="num">${pv.rating?.games ?? 0}</b></div><div><span>Thắng</span><b class="num">${pv.rating?.wins ?? 0}</b></div></div>
      </div>
      <div class="seg pvp-tabs" role="tablist"><button type="button" class="${this.pvTab === 'solo' ? 'on' : ''}" data-action="pvp-tab" data-t="solo" ${pv.phase === 'idle' ? '' : 'disabled'}>Đánh đơn</button><button type="button" class="${this.pvTab === 'duo' ? 'on' : ''}" data-action="pvp-tab" data-t="duo" ${pv.phase === 'idle' ? '' : 'disabled'}>Đánh đôi</button></div>
      ${this.pvTab === 'duo' ? this.duoPanel() : ''}
      <div class="panel"><b>Bộ bài: ${esc(deck.name)}</b>
        <div class="seg pvp-deck-picker" role="group" aria-label="Chọn bộ bài PvP">${d.decks.map((_deck, i) => `<button type="button" class="${i === d.activeDeck ? 'on' : ''}" data-action="pvp-deck" data-i="${i}" aria-label="Bộ bài ${i + 1}" aria-pressed="${i === d.activeDeck}" ${pv.phase === 'idle' ? '' : 'disabled'}>${i + 1}</button>`).join('')}</div>
        <div class="deck-grid pvp-deck">${deck.cards.map((id) => `<div class="slotwrap">${this.cardTile(id, { action: 'detail', showName: true })}</div>`).join('')}</div>
      </div>
      ${pv.phase === 'idle' ? (this.pvTab === 'duo' && this.pvPByName && !this.pvSocial?.party ? '' : `<button class="btn primary" data-action="pvp-find"><span>${this.pvTab === 'duo' ? (this.pvSocial?.party ? 'Tìm trận cùng ' + esc(this.pvSocial.party.name) : 'Tìm đồng đội &amp; đối thủ') : 'Tìm đối thủ'}</span></button>`)
        : pv.phase === 'search' && this.pvTab === 'duo' ? `<div class="panel center"><b>${this.pvSocial?.party ? 'Đang tìm đối thủ cho cặp đôi' : 'Đang ghép đồng đội và đối thủ (ưu tiên cặp người chơi, thiếu thì AI bù)'}… ${secs}s</b></div><button class="btn" data-action="pvp-cancel"><span>Hủy</span></button>`
        : pv.phase === 'search' ? `<div class="panel center"><b>${secs < 10 ? 'Tìm người chơi cùng trình độ' : secs < 20 ? 'Đang mở rộng ghép trận' : 'Tìm người chơi hoặc AI'}… ${secs}s</b></div><button class="btn" data-action="pvp-cancel"><span>Hủy</span></button>`
        : `<div class="panel center"><b>Đã tìm thấy: ${esc(pv.opp ?? '')}</b></div>`}
      ${pv.msg ? `<div class="panel accmsg">${esc(pv.msg)}</div>` : ''}
      <div class="panel pvp-event-clock" data-pvp-clock>${this.pvpClock()}</div>${this.pvpMissionPanel()}`;
    return `<div class="screen">${this.header('PvP')}<div class="scroll pad profile">${body}</div>${this.detailModal()}</div>`;
  }

  private openPvp() {
    this.pv = { phase: 'idle', since: 0, msg: '', rating: this.pv.rating };
    if (cloud.cloudState().username) void pvp.myRating().then((r) => { this.pv.rating = r; if (this.screen === 'pvp') this.rerender(); });
    this.pvpMissions = null;
    void this.refreshPvpMissions();
  }

  private pvpFind() {
    if (this.screen !== 'pvp' || this.pv.phase !== 'idle') return;
    void this.refreshBalance();
    const d = load(), deck = activeDeck().cards.slice();
    if (deck.length !== 10) { this.pv.msg = 'Bộ bài phải đủ 10 thẻ.'; this.rerender(); return; }
    const lv = deck.map((id) => d.collection[id].level);
    const searchId = crypto.randomUUID();
    const level = playerLevel();
    this.pv = { ...this.pv, phase: 'search', since: Date.now(), msg: '' };
    this.rerender();
    const search = this.pv;
    const searching = () => this.pv === search && search.phase === 'search' && this.screen === 'pvp';
    let failures = 0;
    const tick = async () => {
      if (!searching()) return;
      try {
        const m = await pvp.poll(deck, lv, level, searchId, this.pv.rating?.rating);
        failures = 0;
        if (!searching()) return;
        if (m) {
          const found = this.pv = { ...this.pv, phase: 'found', opp: `${m.botStyle ? '' : 'Người chơi · '}${m.oppName} (cấp ${m.oppLevel})` };
          this.rerender();
          this.pvTimer = window.setTimeout(() => {
            if (this.screen === 'pvp' && this.pv === found) this.startPvp(m);
          }, 1400);
          return;
        }
      } catch {
        if (!searching()) return;
        if (++failures >= 3) {
          search.msg = 'Chưa kết nối được với ghép trận PvP. Hãy thử lại.';
          search.phase = 'idle';
          this.rerender();
          return;
        }
      }
      this.rerender();
      this.pvTimer = window.setTimeout(tick, 2000);
    };
    void tick();
  }

  private duoPanel() {
    const sc = this.pvSocial, idle = this.pv.phase === 'idle';
    const head = '<b>Đánh đôi 2 vs 2</b><div class="muted small">Hai người một phe dùng chung đền và khu vực; thẻ và quỷ hỏa riêng. Máu đền = tổng máu theo cấp của hai người. Ưu tiên ghép với một cặp người chơi khác, thiếu người sẽ có AI bù vào.</div>';
    if (sc?.party) return `<div class="panel">${head}<div class="row between"><span>Đồng đội: <b>${esc(sc.party.name)}</b>${sc.party.searching ? '<small class="muted"> · đang tìm trận</small>' : ''}</span>${idle ? '<button class="btn sm" data-action="pvp-leave-party"><span>Rời đội</span></button>' : ''}</div></div>`;
    const out = sc?.outgoing;
    const outHtml = out?.status === 'pending' ? `<div class="row between"><span class="muted small">Đã gửi lời mời cho ${esc(out.to_name)}, đang chờ trả lời…</span><button class="btn sm" data-action="pvp-invite-cancel"><span>Hủy</span></button></div>` : '';
    return `<div class="panel">${head}
      <div class="seg"><button type="button" class="${this.pvPByName ? '' : 'on'}" data-action="pvp-pmode" data-m="rand" ${idle ? '' : 'disabled'}>Đồng đội ngẫu nhiên</button><button type="button" class="${this.pvPByName ? 'on' : ''}" data-action="pvp-pmode" data-m="name" ${idle ? '' : 'disabled'}>Mời bạn hợp tác</button></div>
      ${this.pvPByName && idle ? `<div class="row"><input class="search grow" type="text" autocapitalize="none" maxlength="16" placeholder="Tên người chơi" value="${esc(this.pvPartner)}" data-action="pvp-partner"/><button class="btn sm" data-action="pvp-lookup"><span>Tìm</span></button></div>${this.pvpFoundHtml()}${outHtml}` : ''}</div>`;
  }

  private pvpFoundHtml() {
    const f = this.pvFound;
    if (!f) return '';
    if (f.state === 'loading') return '<div class="muted small">Đang tìm…</div>';
    if (f.state === 'none' || !f.p) return '<div class="muted small">Không tìm thấy người chơi này.</div>';
    const p = f.p;
    return `<div class="panel"><div class="row between"><span><b>${esc(p.name)}</b><small class="muted"> · cấp ${p.level} · ${p.rating} điểm${p.searching ? ' · đang tìm trận' : ''}</small></span>
      ${p.self ? '<span class="muted small">Đây là bạn</span>' : `<button class="btn primary sm" data-action="pvp-coop" ${this.pvInviting || this.pvSocial?.outgoing?.status === 'pending' ? 'disabled' : ''}><span>Mời hợp tác</span></button>`}</div></div>`;
  }

  private async sendInvite(name: string) {
    this.pvInviting = true;
    try { await pvp.invite(name); this.pv.msg = ''; }
    catch (err) {
      const m = String((err as Error)?.message ?? err);
      this.pv.msg = /dang trong doi/.test(m) ? 'Bạn đang trong một đội, hãy rời đội trước.' : /da co doi/.test(m) ? 'Người đó đã có đồng đội.' : /function|pvp2_invite/i.test(m) ? 'Máy chủ chưa có tính năng mời (cần chạy SQL phase16).' : 'Không gửi được lời mời.';
    }
    this.pvInviting = false;
    await this.pollSocial();
    if (this.screen === 'pvp') this.rerender();
  }

  private partnerPing = false;
  private lastParty = '';
  private lastOutStatus = '';
  private popup(title: string, text: string, buttons: { label: string; primary?: boolean; fn: () => void }[]) {
    document.getElementById('zomj-popup')?.remove();
    const el = document.createElement('div');
    el.id = 'zomj-popup'; el.className = 'modal'; el.style.alignItems = 'center'; el.style.zIndex = '200';
    el.innerHTML = `<div class="sheet" style="max-width:420px;width:92%;border-radius:18px;padding:18px;text-align:center"><b style="font-size:1.1em">${esc(title)}</b><p>${esc(text)}</p><div class="row" style="justify-content:center;gap:10px"></div></div>`;
    const row = el.querySelector('.row')!;
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = 'btn' + (b.primary ? ' primary' : ''); btn.innerHTML = `<span>${esc(b.label)}</span>`;
      btn.onclick = () => { el.remove(); b.fn(); };
      row.appendChild(btn);
    }
    document.body.appendChild(el);
  }
  private async pollSocial() {
    if (document.hidden || !cloud.cloudState().username) return;
    let sc: pvp.Social | null = null;
    try { sc = await pvp.social(); } catch { return; }
    if (!sc) return;
    const prevParty = this.lastParty, prevOut = this.lastOutStatus;
    const changed = JSON.stringify(sc) !== JSON.stringify(this.pvSocial);
    this.pvSocial = sc;
    this.lastParty = sc.party?.name ?? '';
    this.lastOutStatus = sc.outgoing ? `${sc.outgoing.id}:${sc.outgoing.status}` : '';
    const inBattle = this.screen === 'battle';
    if (!inBattle && !document.getElementById('zomj-popup')) {
      const inv = sc.incoming[0];
      if (inv && !sc.party) {
        this.popup('Lời mời hợp tác', `${inv.from_name} (cấp ${inv.level}) mời bạn hợp tác đánh đôi PvP.`, [
          { label: 'Từ chối', fn: () => void pvp.answer(inv.id, false).then(() => this.pollSocial()) },
          { label: 'Hợp tác', primary: true, fn: () => void pvp.answer(inv.id, true).then((r) => {
            void this.pollSocial();
            if (r.ok && r.accepted) this.popup('Hợp tác thành công', `Bạn đã hợp tác với ${r.name}. Vào PvP > Đánh đôi để bắt đầu trận.`, [
              { label: 'Vào PvP', primary: true, fn: () => { this.pvTab = 'duo'; this.show('pvp'); this.openPvp(); } }, { label: 'Đóng', fn: () => {} }]);
            else this.popup('Không thể hợp tác', 'Lời mời đã hết hạn hoặc một trong hai đã có đội.', [{ label: 'Đóng', fn: () => {} }]);
          }) },
        ]);
      } else if (sc.outgoing && `${sc.outgoing.id}:${sc.outgoing.status}` !== prevOut) {
        if (sc.outgoing.status === 'declined') this.popup('Lời mời bị từ chối', `${sc.outgoing.to_name} đã từ chối hợp tác.`, [{ label: 'Đóng', fn: () => {} }]);
        else if (sc.outgoing.status === 'accepted' && sc.party && !prevParty) this.popup('Hợp tác thành công', `${sc.party.name} đã đồng ý hợp tác. Bạn có thể bắt đầu trận đánh đôi.`, [
          { label: 'Vào PvP', primary: true, fn: () => { this.pvTab = 'duo'; this.show('pvp'); this.openPvp(); } }, { label: 'Đóng', fn: () => {} }]);
      }
    }
    // partner started searching: join the search from the PvP duo screen
    if (sc.party?.searching && this.screen === 'pvp' && this.pvTab === 'duo' && this.pv.phase === 'idle') this.pvpFind2();
    else if (sc.party?.searching && !this.partnerPing && !inBattle && this.screen !== 'pvp' && !document.getElementById('zomj-popup') && this.screen !== 'result')
      this.popup('Đồng đội đang tìm trận', `${sc.party.name} đang tìm trận đánh đôi.`, [{ label: 'Vào tìm trận', primary: true, fn: () => { this.pvTab = 'duo'; this.show('pvp'); this.openPvp(); this.pvpFind2(); } }, { label: 'Để sau', fn: () => {} }]);
    if (sc.party?.searching) { if (this.screen !== 'pvp') this.partnerPing = true; } else this.partnerPing = false;
    if (changed && this.screen === 'pvp' && this.pv.phase === 'idle') this.rerender();
  }

  private async pvpLookup() {
    const name = this.pvPartner;
    if (!name) { this.pvFound = null; this.pv.msg = 'Hãy nhập tên người chơi.'; this.rerender(); return; }
    this.pv.msg = '';
    this.pvFound = { state: 'loading' };
    this.rerender();
    try {
      const p = await pvp.lookup(name);
      if (this.pvPartner !== name) return;
      this.pvFound = p ? { state: 'ok', p } : { state: 'none' };
    } catch { this.pvFound = { state: 'none' }; this.pv.msg = 'Không tìm được lúc này (có thể chưa chạy SQL phase15 mới).'; }
    if (this.screen === 'pvp') this.rerender();
  }

  private pvpFind2() {
    if (this.screen !== 'pvp' || this.pv.phase !== 'idle') return;
    const d = load(), deck = activeDeck().cards.slice();
    if (deck.length !== 10) { this.pv.msg = 'Bộ bài phải đủ 10 thẻ.'; this.rerender(); return; }
    const partner = this.pvSocial?.party?.name ?? '';
    if (this.pvPByName && !partner) { this.pv.msg = 'Hãy mời một người chơi và chờ họ chấp nhận.'; this.rerender(); return; }
    const lv = deck.map((id) => d.collection[id].level);
    const searchId = crypto.randomUUID();
    const level = playerLevel();
    this.pv = { ...this.pv, phase: 'search', since: Date.now(), msg: '' };
    this.rerender();
    const search = this.pv;
    const searching = () => this.pv === search && search.phase === 'search' && this.screen === 'pvp';
    let failures = 0;
    const tick = async () => {
      if (!searching()) return;
      try {
        const m = await pvp.poll2(deck, lv, level, searchId, partner);
        failures = 0;
        if (!searching()) return;
        if (m) {
          const me = m.slot >> 1;
          const mates = m.names.filter((_, i) => i >> 1 === me && i !== m.slot), foes = m.names.filter((_, i) => i >> 1 !== me);
          const found = this.pv = { ...this.pv, phase: 'found', opp: `${foes.join(' + ')} · đồng đội: ${mates.join(', ')}` };
          this.rerender();
          this.pvTimer = window.setTimeout(() => { if (this.screen === 'pvp' && this.pv === found) this.startPvp2(m); }, 1400);
          return;
        }
      } catch (err) {
        if (!searching()) return;
        const msg = String((err as Error)?.message ?? err);
        if (/function|pvp2/i.test(msg) || ++failures >= 3) {
          search.msg = /function|pvp2/i.test(msg) ? 'Máy chủ chưa có chế độ đánh đôi (cần chạy file SQL phase15).' : 'Chưa kết nối được với ghép trận PvP. Hãy thử lại.';
          search.phase = 'idle';
          this.rerender();
          return;
        }
      }
      this.rerender();
      this.pvTimer = window.setTimeout(tick, 2000);
    };
    void tick();
  }

  private startPvp2(m: pvp.Pvp2Match) {
    if (this.maintenanceBlocked()) return;
    const me = (m.slot >> 1) as 0 | 1, pl = m.slot & 1, d = load();
    const foes = m.names.filter((_, i) => i >> 1 !== me).join(' + ');
    const mode: Mode = { kind: 'pvp', oppName: foes };
    this.mode = mode;
    setPerspective(me, foes, pl);
    const deck = m.decks[m.slot];
    const event = pvpSchedule(Number.isFinite(m.startedAt) ? m.startedAt! : Date.now());
    const rewardRng = new Rng(m.seed ^ (1234 + m.slot));
    const cfg: BattleConfig = {
      playerDeck: deck, aiDeck: m.decks[0], playerLevels: {}, aiLevels: {}, difficulty: 'normal', pvp2: { match: m }, seed: m.seed,
      showDamageNumbers: d.settings.showDamageNumbers, reducedEffects: d.settings.reducedEffects,
      onAbort: () => { this.stopBattle(); setPerspective(0); this.pv = { ...this.pv, phase: 'idle', msg: 'Các máy bị lệch trận, trận đấu bị hủy (không tính điểm).' }; this.show('pvp'); },
      onEnd: (r0, world0) => {
        const result = { ...r0, winner: (r0.winner === -1 ? -1 : r0.winner === me ? 0 : 1) as 0 | 1 | -1, crowns: [r0.crowns[me], r0.crowns[1 - me]] as [number, number] };
        const mine = world0.ps(me, pl);
        const world = Object.create(world0, { sides: { value: [mine, world0.sides[1 - me]] } });
        const outcome = result.winner === 0 ? 'win' : result.winner === 1 ? 'lose' : 'draw';
        const completed = world0.time >= 20;
        const reward = completed ? grantRewards(outcome, deck, rewardRng, mine.cardUses, false, undefined, event) : { gold: 0, cards: [], chest: null };
        if (completed) recordMatchQuests(result, world);
        void cloud.logMatch({ mode: `pvp2|${foes}`, deck, opp: m.decks[(1 - me) * 2], result: outcome, secs: world0.time });
        const xp = completed ? addXp(matchXp(outcome) * event.rewards) : undefined;
        const pvpBonus = completed ? [event.active?.label, event.weekend ? 'Thêm mảnh Thức thần cuối tuần' : ''].filter(Boolean).join(' · ') : '';
        this.pvpNote = completed ? '…' : 'Trận chưa hoàn thành';
        const update = (note: string) => {
          if (this.lastResult?.result !== result) return;
          this.pvpNote = note;
          if (this.screen === 'result') this.rerender();
        };
        this.lastResult = { result, reward, world, mode, xp, pvpBonus };
        this.show('result');
        if (completed) {
          void pvp.report2(m.id, r0.winner, r0.reason === 'surrender' && r0.winner === me ? 'timeout' : '').then((r) => {
            update(r.void ? 'Không tính (các máy báo khác nhau)' : r.solo ? 'Đánh với AI · 0 điểm xếp hạng' : r.delta !== undefined ? `${r.delta >= 0 ? '+' : ''}${r.delta}` : 'Chờ xác nhận từ người chơi khác');
          }).catch(() => update('Không gửi được kết quả'));
          void online.pushRank();
        }
      },
    };
    this.show('battle');
    const sm = this.game.scene;
    if (sm.isActive('Battle') || sm.isPaused('Battle')) sm.stop('Battle');
    setLayout(wantsDesktop());
    if (this.game.scale.gameSize.width !== GAME_W || this.game.scale.gameSize.height !== GAME_H) this.game.scale.setGameSize(GAME_W, GAME_H);
    sm.start('Battle', cfg);
    requestAnimationFrame(() => this.game.scale.refresh());
    setTimeout(() => this.game.scale.refresh(), 100);
  }

  private startPvp(m: pvp.PvpMatch) {
    if (this.maintenanceBlocked()) return;
    const mode: Mode = { kind: 'pvp', oppName: m.oppName };
    this.mode = mode;
    const me = m.side, d = load();
    setPerspective(me, m.oppName);
    const deck = m.decks[me];
    const isBot = !!m.botStyle;
    const [playerLevels, aiLevels] = isBot ? pvp.matchLevels(m) : [{}, {}];
    const event = pvpSchedule(Number.isFinite(m.startedAt) ? m.startedAt! : Date.now());
    const rewardRng = new Rng(m.seed ^ (1234 + me));
    const cfg: BattleConfig = {
      playerDeck: deck, aiDeck: m.decks[1 - me], playerLevels, aiLevels,
      difficulty: 'normal', pvp: isBot ? undefined : { match: m },
      aiStyle: m.botStyle, aiSkill: m.botSkill, seed: m.seed, playerTowerLevel: m.plv[me], aiTowerLevel: m.plv[1 - me],
      showDamageNumbers: d.settings.showDamageNumbers, reducedEffects: d.settings.reducedEffects,
      onAbort: () => { this.stopBattle(); setPerspective(0); this.pv = { ...this.pv, phase: 'idle', msg: 'Hai máy bị lệch trận, trận đấu bị hủy (không tính điểm).' }; this.show('pvp'); },
      onEnd: (r0, world0) => {
        // present the result from my side: me = side 0
        const result = { ...r0, winner: (r0.winner === -1 ? -1 : r0.winner === me ? 0 : 1) as 0 | 1 | -1, crowns: [r0.crowns[me], r0.crowns[1 - me]] as [number, number] };
        const world = Object.create(world0, { sides: { value: [world0.sides[me], world0.sides[1 - me]] } });
        const outcome = result.winner === 0 ? 'win' : result.winner === 1 ? 'lose' : 'draw';
        const completed = !isBot || (result.reason !== 'surrender' && world0.time >= 20);
        const reward = completed ? grantRewards(outcome, deck, rewardRng, world.sides[0].cardUses, false, undefined, event)
          : { gold: 0, cards: [], chest: null };
        if (completed) recordMatchQuests(result, world);
        void cloud.logMatch({ mode: `pvp|${m.oppName}|Lv${m.oppLevel}`, deck, opp: m.decks[1 - me], result: outcome, secs: world0.time });
        const xp = completed ? addXp(matchXp(outcome) * event.rewards) : undefined;
        const pvpBonus = completed ? [event.active?.label, event.weekend ? 'Thêm mảnh Thức thần cuối tuần' : ''].filter(Boolean).join(' · ') : '';
        this.pvpNote = isBot ? (completed ? 'AI · 0 điểm xếp hạng' : 'AI · Trận chưa hoàn thành') : '…';
        const update = (note: string) => {
          if (this.lastResult?.result !== result) return;
          this.pvpNote = note;
          if (this.screen === 'result') this.rerender();
        };
        this.lastResult = { result, reward, world, mode, xp, pvpBonus };
        this.show('result');
        if (isBot) {
          if (completed) void pvp.finishAi(m.id, result.winner)
            .then((ok) => { if (!ok) update('AI · Chưa ghi nhận nhiệm vụ'); })
            .catch(() => update('AI · Chưa đồng bộ nhiệm vụ'));
        } else {
          void pvp.report(m.id, r0.winner, r0.reason === 'surrender' && r0.winner === me ? 'timeout' : '').then((r) => {
            update(r.void ? 'Không tính (hai máy báo khác nhau)' : r.delta !== undefined ? `${r.delta >= 0 ? '+' : ''}${r.delta}` : 'Chờ đối thủ xác nhận');
          }).catch(() => update('Không gửi được kết quả'));
        }
        if (completed) void online.pushRank();
      },
    };
    this.show('battle');
    const sm = this.game.scene;
    if (sm.isActive('Battle') || sm.isPaused('Battle')) sm.stop('Battle');
    setLayout(wantsDesktop());
    if (this.game.scale.gameSize.width !== GAME_W || this.game.scale.gameSize.height !== GAME_H) this.game.scale.setGameSize(GAME_W, GAME_H);
    sm.start('Battle', cfg);
    requestAnimationFrame(() => this.game.scale.refresh());
    setTimeout(() => this.game.scale.refresh(), 100);
  }

  // ------------------------------------------------------------------ battle
  private startBattle(mode: Mode = this.mode) {
    if (this.maintenanceBlocked()) return;
    this.mode = mode;
    setPerspective(0);
    const d = load();
    const isTut = mode.kind === 'tutorial';
    const isTest = mode.kind === 'test' || isTut;
    const deck = mode.kind === 'test' ? this.testDeck().slice() : activeDeck().cards.slice();
    const lv = mode.kind === 'test' ? Object.fromEntries(CARDS.map((c) => [c.id, this.testLvCard(c.id)])) : levelsMap();
    // Practice is fair: every AI card plays at the player's average deck level (rarity start levels ignored for the AI),
    // so a fresh N/R deck does not face level-7 SSRs. Towers follow the same average on both sides.
    const avgLv = Math.round(deck.reduce((s, id) => s + (lv[id] ?? startLevel(getCard(id).rarity)), 0) / deck.length);
    const rng = new Rng();
    const towerLv = mode.kind === 'test' ? undefined : towerLevelFor(playerLevel());
    let aiDeck: string[], aiLevel = avgLv, difficulty = d.settings.difficulty, rules, mapTheme: number | undefined;
    if (mode.kind === 'explore') {
      const st = stageById(mode.stage)!;
      aiDeck = st.aiDeck.slice();
      aiLevel = st.level;
      difficulty = st.difficulty;
      rules = st.rules;
      mapTheme = st.chapter + 1;
    } else if (isTut) {
      aiDeck = ['xich', 'luc', 'kim', 'lam', 'daomo', 'kysinh', 'tanyeu', 'dobich', 'danglung', 'huynhthao'];
      aiLevel = 1;
      difficulty = 'tutorial';
    } else if (mode.kind === 'barrier') {
      const e = barrierState().list.find((x) => x.id === mode.entry)!;
      aiDeck = e.deck.slice();
      aiLevel = e.level;
      difficulty = 'hard';
    } else {
      const opp = d.settings.testOpp ?? -1;
      const options = PRESET_DECKS.filter((p) => p.cards.join() !== deck.join());
      aiDeck = (opp >= 0 && PRESET_DECKS[opp] ? PRESET_DECKS[opp] : rng.pick(options)).cards.slice();
      aiLevel = this.testLv('testAiLevel');
    }
    const aiLevels = Object.fromEntries(CARDS.map((c) => [c.id, Math.min(LEVELS.max, Math.max(1, aiLevel))]));
    const cfg: BattleConfig = {
      playerDeck: deck, aiDeck, playerLevels: lv, aiLevels, difficulty, rules, mapTheme, playerTowerLevel: towerLv,
      showDamageNumbers: d.settings.showDamageNumbers, reducedEffects: d.settings.reducedEffects,
      onEnd: (result, world) => {
        const outcome = result.winner === 0 ? 'win' : result.winner === 1 ? 'lose' : 'draw';
        // Thử nghiệm uses any card at any level, so it gives no rewards and does not count for quests
        const reward = isTest ? { gold: 0, cards: [], chest: null } : grantRewards(outcome, deck, rng, world.sides[0].cardUses, false, mode.kind === 'explore' && outcome !== 'win' ? 0 : undefined);
        if (!isTest) recordMatchQuests(result, world);
        if (!isTest) void cloud.logMatch({ mode: mode.kind === 'explore' ? `explore|${mode.stage}` : mode.kind === 'barrier' ? (() => { const e = barrierState().list.find((x) => x.id === mode.entry); return `barrier|${e?.name ?? mode.entry}|${e?.points ?? ''}|${e?.real ? 'real' : 'bot'}`; })() : mode.kind, deck, opp: aiDeck, result: outcome, secs: world.time });
        const stage = mode.kind === 'explore' ? recordStage(mode.stage, result, world) : undefined;
        const barrier = mode.kind === 'barrier' ? recordBarrier(mode.entry, result) : undefined;
        if (barrier && !barrier.win && mode.kind === 'barrier' && mode.entry.startsWith('real-')) online.reportDefended(mode.entry.slice(5, 41));
        if (barrier) void cloud.publishDefense();
        const xp = isTest ? undefined : addXp(matchXp(outcome));
        if (isTut) { this.tutDone(); const sv = load(); sv.tutorialDone = true; save(); }
        if (!isTest) void online.pushRank();
        this.lastResult = { result, reward, world, mode, stage, barrier, xp };
        this.show('result');
      },
    };
    this.show('battle');
    const sm = this.game.scene;
    if (sm.isActive('Battle') || sm.isPaused('Battle')) sm.stop('Battle');
    // Pick the portrait (phone) or landscape (desktop) battle layout for the current window.
    setLayout(wantsDesktop());
    if (this.game.scale.gameSize.width !== GAME_W || this.game.scale.gameSize.height !== GAME_H) this.game.scale.setGameSize(GAME_W, GAME_H);
    sm.start('Battle', cfg);
    requestAnimationFrame(() => this.game.scale.refresh());
    setTimeout(() => this.game.scale.refresh(), 100);
  }

  // ------------------------------------------------------------------ Vô Tận Dạ Hành
  private startEndless(resume: boolean) {
    if (this.maintenanceBlocked()) return;
    this.endlessCtl?.dispose();
    const saved = resume ? savedRun() : null;
    let ctl: EndlessController;
    if (saved) ctl = EndlessController.restore(saved);
    else {
      const deck = activeDeck().cards.slice();
      const lv = levelsMap();
      ctl = EndlessController.create({ deck, levels: Object.fromEntries(deck.map((id) => [id, lv[id] ?? 1])), towerLv: towerLevelFor(playerLevel()) });
    }
    ctl.onCheckpoint = (st) => storeRun(st);
    if (!saved) ctl.checkpoint();
    this.endlessCtl = ctl;
    const d = load();
    const best = endlessSave().best?.waves ?? 0;
    const week = Math.floor(new Date(vnWeek()).getTime() / (7 * 86400000));
    const cfg: BattleConfig = {
      playerDeck: ctl.run.deck.slice(), aiDeck: ctl.run.deck.slice(), playerLevels: ctl.run.levels, aiLevels: {}, difficulty: 'normal', endless: ctl,
      mapTheme: week % 5 || undefined, playerTowerLevel: ctl.run.towerLv,
      showDamageNumbers: d.settings.showDamageNumbers, reducedEffects: d.settings.reducedEffects,
      onEnd: () => this.endEndless(ctl),
      onLeave: () => this.leaveEndless(),
    };
    setPerspective(0);
    this.mode = { kind: 'test' };
    this.show('battle');
    const sm = this.game.scene;
    if (sm.isActive('Battle') || sm.isPaused('Battle')) sm.stop('Battle');
    setLayout(wantsDesktop());
    if (this.game.scale.gameSize.width !== GAME_W || this.game.scale.gameSize.height !== GAME_H) this.game.scale.setGameSize(GAME_W, GAME_H);
    sm.start('Battle', cfg);
    this.endlessUi.attach(ctl, best);
    requestAnimationFrame(() => this.game.scale.refresh());
    setTimeout(() => this.game.scale.refresh(), 100);
  }

  /** Lưu & thoát: the last checkpoint stays as the saved run */
  private leaveEndless() {
    const ctl = this.endlessCtl;
    if (ctl && !ctl.over) { if (ctl.phase !== 'WAVE_ACTIVE' && !ctl.blocking) ctl.checkpoint(); }
    this.endlessUi.detach();
    ctl?.dispose();
    this.endlessCtl = null;
    this.stopBattle();
    setPerspective(0);
    this.show('endless');
  }

  private endEndless(ctl: EndlessController) {
    ctl.onCheckpoint = null;
    ctl.finishRun();
    const sum = ctl.summary();
    const pay = settleRun({ waves: sum.waves, elites: sum.elites, bosses: sum.bosses, time: sum.time, kingHp: sum.kingHp, ranked: sum.ranked, ver: sum.ver, deckStart: sum.deckStart, deckEnd: sum.deckEnd });
    storeRun(null);
    this.endlessUi.detach();
    ctl.dispose();
    this.endlessCtl = null;
    this.endlessUi.result = { sum, pay, submitted: null, rank: sum.ranked ? '…' : 'Không xếp hạng' };
    void cloud.logMatch({ mode: `endless|${sum.waves}`, deck: sum.deckStart, opp: [], result: sum.waves > 0 ? 'win' : 'lose', secs: sum.totalTime });
    this.show('endlessres');
    if (!sum.ranked) return;
    void submitRun({ id: sum.id, ver: sum.ver, seed: sum.seed, waves: sum.waves, bosses: sum.bosses, time: sum.time, kingHp: sum.kingHp, deckStart: sum.deckStart, deckEnd: sum.deckEnd, history: sum.history, blessings: sum.blessings, awake: sum.awake, ranked: true }).then(async (ok) => {
      const r = this.endlessUi.result;
      if (!r) return;
      r.submitted = ok === true; r.why = ok === true ? '' : String(ok);
      if (ok) { try { const me = cloud.myUid(); const row = (await fetchEndlessBoard('week')).find((x) => x.user_id === me); r.rank = row ? `#${row.rank} tuần` : '—'; } catch { r.rank = '—'; } } else r.rank = cloud.isUser() ? '—' : 'Chưa đăng nhập';
      if (this.screen === 'endlessres') this.rerender();
    });
  }

  private stopBattle() {
    const sm = this.game.scene;
    if (sm.getScene('Battle') && (sm.isActive('Battle') || sm.isPaused('Battle'))) sm.stop('Battle');
  }

  // ------------------------------------------------------------------ events
  private onClick(e: Event) {
    if (this.justDragged || this.maintenanceBlocked()) return;
    // tapping a role / type icon on a touch screen only shows its name
    if ((e.target as HTMLElement).closest('.card .tico, .card .rico') && window.matchMedia('(pointer: coarse)').matches) return;
    const el = (e.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
    if (!el) return;
    const stop = (e.target as HTMLElement).closest('[data-stop]');
    const a = el.dataset.action!;
    if ((a === 'close-detail' || a === 'rk-close') && stop && el.classList.contains('modal')) return;
    const d = load();
    switch (a) {
      case 'go':
        this.acc.gate = false;
        if (this.screen === 'result' || this.screen === 'endlessres') { this.stopBattle(); setPerspective(0); }
        this.detailId = null;
        this.pfModal = null;
        this.loot = null;
        this.flash = '';
        this.deckSel = { slot: null, pick: null };
        if (el.dataset.label) this.wipLabel = el.dataset.label;
        this.show(el.dataset.to as Screen);
        if (el.dataset.to === 'barrier') void this.fillReal();
        if (this.pv.phase === 'search') { this.pv.phase = 'idle'; clearTimeout(this.pvTimer); void pvp.leave(); void pvp.leave2(); }
        if (el.dataset.to === 'pvp') this.openPvp();
        if (el.dataset.to === 'profile' && cloud.cloudState().username) void pvp.myRating().then((r) => { this.pv.rating = r; if (this.screen === 'profile') this.rerender(); });
        if (el.dataset.to === 'rank') this.online.openRank();
        if (el.dataset.to === 'market') this.online.openMarket();
        if (el.dataset.to === 'menu') void online.claim(60000).then((n) => { if (n.length && this.screen === 'menu') this.rerender(); });
        return;
      case 'chapter':
        this.chapterSel = Number(el.dataset.i);
        this.rerender();
        return;
      case 'stage':
        this.stageSel = el.dataset.id!;
        this.modalAnim = true;
        this.rerender();
        return;
      case 'ms-claim': {
        const k = claimMilestone(Number(el.dataset.ch), Number(el.dataset.stars));
        if (k) { burstAt(el, 26); floatText(el, 'Nhận rương!'); this.rerender(); }
        return;
      }
      case 'close-stage':
        if (stop && el.classList.contains('modal')) return;
        this.closeModal(() => { this.stageSel = null; this.rerender(); });
        return;
      case 'stage-go': {
        const id = el.dataset.id!;
        this.stageSel = null;
        this.stopBattle();
        this.startBattle({ kind: 'explore', stage: id });
        return;
      }
      case 'pf-open':
        this.pfModal = el.dataset.k as 'uses' | 'win';
        this.rerender();
        return;
      case 'pf-close':
        if (stop && el.classList.contains('modal')) return;
        this.pfModal = null;
        this.rerender();
        return;
      case 'bless-toggle': {
        const id = el.dataset.id!;
        if (this.blessSel.has(id)) this.blessSel.delete(id); else this.blessSel.add(id);
        this.blessMsg = '';
        this.rerender();
        return;
      }
      case 'bless-send': {
        if (this.blessBusy || !this.blessSel.size) return;
        this.blessBusy = true; this.rerender();
        void cloud.blessSubmit([...this.blessSel]).then((got) => {
          this.blessMsg = got.length ? `Đã gửi ${got.length} mục. Admin duyệt xong bạn sẽ nhận thông báo.` : 'Các mục này hôm nay đã gửi rồi.';
          this.blessSel.clear(); this.blessToday = null;
        }).catch((e) => { this.blessMsg = cloud.adminErr(e); }).finally(() => { this.blessBusy = false; this.rerender(); });
        return;
      }
      case 'claim-q': {
        if (claimQuest(el.dataset.id!)) { burstAt(el, 18); floatText(el, 'Nhận rương!'); this.rerender(); }
        return;
      }
      case 'claim-qb':
        if (claimQuestBonus(el.dataset.w as 'daily' | 'weekly')) { burstAt(el, 26); floatText(el, 'Nhận rương!'); this.rerender(); }
        return;
      case 'claim-ach':
        if (claimAch(el.dataset.id!)) { burstAt(el, 26); floatText(el, 'Nhận rương!'); this.rerender(); }
        return;
      case 'bar-go':
        this.stopBattle();
        this.startBattle({ kind: 'barrier', entry: el.dataset.id! });
        return;
      case 'bar-refresh':
        refreshBarriers();
        void this.fillReal();
        this.rerender();
        return;
      case 'bar-def':
        barrierState().defense = Number(el.dataset.i);
        save();
        void cloud.publishDefense();
        this.rerender();
        return;
      case 'opp':
        d.settings.testOpp = Number(el.dataset.v);
        save();
        this.rerender();
        return;
      case 'open-chest': {
        const kind = el.dataset.k as ChestKind;
        const loot = openChest(kind, new Rng());
        if (loot) { this.modalAnim = !this.loot; this.loot = loot; }
        this.rerender();
        if (loot) this.celebrateLoot();
        return;
      }
      case 'close-loot':
        this.closeModal(() => { this.loot = null; this.rerender(); });
        return;
      case 'battle':
        this.stopBattle();
        this.startBattle(this.screen === 'test' ? { kind: 'test' } : this.mode);
        return;
      case 'test-slot':
        this.testSlot = Number(el.dataset.i);
        this.modalAnim = true;
        this.rerender();
        return;
      case 'close-pick':
        this.closeModal(() => { this.testSlot = null; this.rerender(); });
        return;
      case 'test-pick': {
        const deck = this.testDeck(), id = el.dataset.id!, i = this.testSlot!;
        const j = deck.indexOf(id);
        if (j >= 0) [deck[i], deck[j]] = [deck[j], deck[i]]; else deck[i] = id;
        save();
        this.closeModal(() => { this.testSlot = null; this.rerender(); });
        return;
      }
      case 'test-copy':
        d.settings.testDeck = activeDeck().cards.slice();
        save();
        this.rerender();
        return;
      case 'lv-card': {
        const id = this.testDeck()[this.testSlot!];
        this.setTestLv(id, this.testLvCard(id) + Number(el.dataset.d));
        save();
        this.rerender();
        return;
      }
      case 'lv-all': {
        const deck = this.testDeck();
        const avgLv = Math.round(deck.reduce((a, id) => a + this.testLvCard(id), 0) / deck.length);
        for (const id of deck) this.setTestLv(id, avgLv + Number(el.dataset.d));
        save();
        this.rerender();
        return;
      }
      case 'lv-step': {
        const k = el.dataset.k as 'testLevel' | 'testAiLevel';
        d.settings[k] = Math.min(LEVELS.max, Math.max(1, this.testLv(k) + Number(el.dataset.d)));
        save();
        this.rerender();
        return;
      }
      case 'diff':
        d.settings.difficulty = el.dataset.v as Difficulty;
        save();
        this.rerender();
        return;
      case 'toggle': {
        const k = el.dataset.k as 'showDamageNumbers' | 'reducedEffects';
        d.settings[k] = (el as HTMLInputElement).checked;
        save();
        return;
      }
      case 'notice-ok': cloud.clearNotices(); return;
      case 'pvp-find': if (this.pvTab === 'duo') this.pvpFind2(); else this.pvpFind(); return;
      case 'pvp-lookup': void this.pvpLookup(); return;
      case 'pvp-coop': if (this.pvFound?.p && !this.pvFound.p.self) void this.sendInvite(this.pvFound.p.name); return;
      case 'pvp-invite-cancel': void pvp.cancelInvite().catch(() => {}).then(() => this.pollSocial()); return;
      case 'pvp-leave-party': void pvp.leaveParty().catch(() => {}).then(() => this.pollSocial()); return;
      case 'pvp-tab': if (this.pv.phase === 'idle') { this.pvTab = el.dataset.t === 'duo' ? 'duo' : 'solo'; this.rerender(); } return;
      case 'pvp-pmode': if (this.pv.phase === 'idle') { this.pvPByName = el.dataset.m === 'name'; this.rerender(); } return;
      case 'pvp-mission': if (this.screen === 'pvp') void this.receivePvpMission(el.dataset.id as PvpMissionId); return;
      case 'pvp-cancel': this.pv.phase = 'idle'; clearTimeout(this.pvTimer); void pvp.leave(); void pvp.leave2(); this.rerender(); return;
      case 'rk-tab': case 'rk-who': case 'rk-en': case 'rk-close': case 'mk-tab': case 'mk-reload': case 'mk-pick': case 'mk-give': case 'mk-ask': void this.online.handle(a, el); return;
      case 'pf-fav-open': this.favOpen = !this.favOpen; this.rerender(); return;
      case 'pf-fav': { const pr = (d.profile ??= {}); const f = (pr.favs ??= []); const i = f.indexOf(el.dataset.id!); if (i >= 0) f.splice(i, 1); else if (f.length < 3) f.push(el.dataset.id!); save(); void online.pushRank(true); this.rerender(); return; }
      case 'pf-avatar-clear': if (d.profile) { delete d.profile.avatar; save(); void online.pushRank(true); } this.rerender(); return;
      case 'ann-toggle': if (this.annHidden()) localStorage.removeItem('zomj-ann-hide'); else localStorage.setItem('zomj-ann-hide', '1'); this.rerender(); return;
      case 'ann-go': { const n = this.ann.length; this.annIdx = el.dataset.i !== undefined ? Number(el.dataset.i) : (this.annIdx + Number(el.dataset.d) + n) % n; this.rerender(); return; }
      case 'adm-tier-type': case 'adm-tier-mode': case 'adm-tier-source': case 'adm-maintenance':
      case 'adm-stab': case 'adm-combo': case 'adm-mtab': case 'adm-mhrs': case 'adm-fmt': case 'adm-ann-post': case 'adm-ann-clear': case 'adm-tab': case 'adm-find': case 'adm-more': case 'adm-row': case 'adm-row-do': case 'adm-row-cancel': case 'adm-warn': case 'adm-wipe': case 'adm-delete': case 'adm-pick': case 'adm-back': case 'adm-stats': case 'adm-matches': case 'adm-op': case 'adm-bulk': case 'adm-ce-row': case 'adm-bless-load': case 'adm-bless-ok': case 'adm-bless-no': case 'adm-bless-all': case 'adm-ce-save': case 'adm-ce-reset': void this.admin.handle(a, el); return;
      case 'acc-tab': this.acc.tab = el.dataset.v as 'login' | 'reg'; cloud.cloudState().msg = ''; this.rerender(); return;
      case 'acc-out-ask': this.acc.confirmOut = true; this.rerender(); return;
      case 'acc-out-no': this.acc.confirmOut = false; this.rerender(); return;
      case 'acc-login': case 'acc-reg': case 'acc-up': case 'acc-sync': case 'acc-cloud': case 'acc-local': case 'acc-out':
        void this.accDo(a);
        return;
      case 'reset':
        resetSave();
        this.show('menu');
        return;
      case 'detail':
        e.stopPropagation();
        this.detailId = el.dataset.id!;
        this.detailCtx = el.dataset.ctx === 'slot' ? { slot: Number(el.dataset.i) } : el.dataset.ctx === 'pick' ? { pick: true } : {};
        this.flash = '';
        this.modalAnim = true;
        this.rerender();
        return;
      case 'close-detail':
        this.closeModal(() => { this.detailId = null; this.flash = ''; this.rerender(); });
        return;
      case 'upgrade': {
        const id = el.dataset.id!;
        if (upgrade(id)) {
          this.flash = `${esc(getCard(id).name)} đã lên cấp ${load().collection[id].level}!`;
          this.rerender();
        }
        return;
      }
      case 'swap-from-slot':
        this.detailId = null;
        this.deckSel = { slot: Number(el.dataset.i), pick: null };
        this.rerender();
        return;
      case 'use-card':
        this.detailId = null;
        this.deckSel = { slot: null, pick: el.dataset.id! };
        this.rerender();
        return;
      case 'cancel-swap':
        this.deckSel = { slot: null, pick: null };
        this.rerender();
        return;
      case 'filt':
        (this.filt as any)[el.dataset.g!] = el.dataset.v!;
        this.rerender();
        return;
      case 'filt-clear':
        this.filt = { q: '', type: 'all', rar: 'all', cost: 'all', sort: this.filt.sort, role: 'all' };
        this.rerender();
        return;
      case 'sel-detail': {
        const dk = d.decks[d.activeDeck];
        const sl = this.deckSel.slot;
        this.detailId = sl !== null ? dk.cards[sl] : this.deckSel.pick;
        this.detailCtx = sl !== null ? { slot: sl } : { pick: true };
        this.flash = '';
        this.modalAnim = true;
        this.rerender();
        return;
      }
      case 'deck-tap': {
        const cards = d.decks[d.activeDeck].cards;
        const sel = this.deckSel;
        const done = (...ids: string[]) => { ids.forEach((x) => this.swapFx.add(x)); save(); this.deckSel = { slot: null, pick: null }; };
        if (el.dataset.ctx === 'slot') {
          const i = Number(el.dataset.i);
          if (sel.swap && sel.pick) { cards[i] = sel.pick; done(sel.pick); }
          else if (sel.swap && sel.slot !== null && sel.slot !== i) { const a = cards[sel.slot], b = cards[i]; [cards[sel.slot], cards[i]] = [b, a]; done(a, b); }
          else this.deckSel = sel.slot === i ? { slot: null, pick: null } : { slot: i, pick: null };
        } else {
          const id = el.dataset.id!;
          if (sel.swap && sel.slot !== null) { cards[sel.slot] = id; done(id); }
          else this.deckSel = { slot: null, pick: sel.pick === id ? null : id };
        }
        this.rerender();
        this.swapFx.clear();
        return;
      }
      case 'deck-swap':
        this.deckSel = { ...this.deckSel, swap: !this.deckSel.swap };
        this.rerender();
        return;
      case 'bag-sel':
        this.bagSel = el.dataset.k as ChestKind;
        this.rerender();
        return;
      case 'deck-suggest': {
        const own = CARDS.filter((c) => d.collection[c.id].owned).map((c) => c.id);
        d.decks[d.activeDeck].cards = suggestDeck(own);
        save();
        this.deckSel = { slot: null, pick: null };
        this.rerender();
        return;
      }
      case 'tut-go': this.beginTutorial(); return;
      case 'tut-skip': d.tutorialDone = true; save(); this.show('menu'); return;
      case 'tut-replay': this.beginTutorial(); return;
      case 'pvp-deck':
        if (this.screen !== 'pvp' || this.pv.phase !== 'idle') return;
        // Both screens select the same saved active deck.
      case 'deck-tab': {
        const i = Number(el.dataset.i);
        if (!Number.isInteger(i) || !d.decks[i]) return;
        d.activeDeck = i;
        save();
        this.deckSel = { slot: null, pick: null };
        this.rerender();
        return;
      }
      case 'deck-slot': {
        const i = Number(el.dataset.i);
        if (this.deckSel.pick) {
          d.decks[d.activeDeck].cards[i] = this.deckSel.pick;
          save();
          this.deckSel = { slot: null, pick: null };
        } else this.deckSel.slot = this.deckSel.slot === i ? null : i;
        this.rerender();
        return;
      }
      case 'deck-pick': {
        const id = el.dataset.id!;
        if (this.deckSel.slot !== null) {
          d.decks[d.activeDeck].cards[this.deckSel.slot] = id;
          save();
          this.deckSel = { slot: null, pick: null };
        } else this.deckSel.pick = this.deckSel.pick === id ? null : id;
        this.rerender();
        return;
      }
    }
  }

}
