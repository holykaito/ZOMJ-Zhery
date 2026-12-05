// Shared reward UI (Toàn 2026-11-30): same-size reward tiles with the amount underneath, hover/tap tooltips,
// and the little celebration effects (sparkle bursts, count-up) used when gold, chests or cards are received.
import { COIN, CHEST } from './icons';
import { CHESTS } from '../data/config';
import type { ChestKind } from '../data/config';
import { cardArtUrl } from './cardArt';
import { getCard } from '../data/cards';
import { load } from '../core/storage';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

// ---------------------------------------------------------------- tooltips
export const tip = (inner: string, text: string, cls = '') => `<span class="tip ${cls}" data-tip="${esc(text)}">${inner}</span>`;
export const goldTipText = (n: number) => `Vàng: +${n}`;
export const chestTipText = (k: ChestKind, n = 1) => `${CHESTS[k].name}${n > 1 ? ` ×${n}` : ''}: mở ra ${CHESTS[k].cards} thẻ ngẫu nhiên và ${CHESTS[k].gold} vàng`;
export const cardTipText = (id: string, n = 1) => `Thẻ ${getCard(id).name} ×${n}`;

/** A compact reward chip (icon + number) with a tooltip, for quest / stage rows. */
export const goldChip = (n: number) => tip(`${COIN}<b class="num">${n}</b>`, goldTipText(n), 'rchip');
export const chestChip = (k: ChestKind, n = 1) => tip(CHEST(k), chestTipText(k, n), 'rchip');

let tipEl: HTMLDivElement | null = null;
let tipTimer = 0;
/** One floating tooltip for every [data-tip] element (hover on desktop, tap on touch). */
export function installTips() {
  if (tipEl) return;
  tipEl = document.createElement('div');
  tipEl.className = 'tipbox';
  document.body.appendChild(tipEl);
  const show = (el: HTMLElement) => {
    if (!tipEl) return;
    tipEl.textContent = el.dataset.tip ?? '';
    tipEl.classList.add('on');
    const r = el.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const y = r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8;
    tipEl.style.left = `${x}px`;
    tipEl.style.top = `${y}px`;
  };
  const hide = () => { tipEl?.classList.remove('on'); window.clearTimeout(tipTimer); };
  const find = (t: EventTarget | null) => (t instanceof Element ? (t.closest('[data-tip]') as HTMLElement | null) : null);
  document.addEventListener('mouseover', (e) => { const el = find(e.target); if (el) show(el); });
  document.addEventListener('mouseout', (e) => { if (find(e.target)) hide(); });
  document.addEventListener('touchstart', (e) => {
    const el = find(e.target);
    if (!el) return hide();
    show(el);
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(hide, 1800);
  }, { passive: true });
  document.addEventListener('scroll', hide, true);
}

// ---------------------------------------------------------------- reward tiles
export interface Tile { icon: string; qty: string; count?: number; prefix?: string; name: string; tipText: string; big?: boolean }
const tileHtml = (t: Tile, i: number) =>
  `<div class="rtile ${t.big ? 'big' : ''}" style="--i:${i}" data-tip="${esc(t.tipText)}"><div class="ricon">${t.icon}</div>
    <b class="rqty num" ${t.count !== undefined ? `data-count="${t.count}" data-prefix="${t.prefix ?? ''}"` : ''}>${t.qty}</b><span class="rname">${esc(t.name)}</span></div>`;

export const goldTile = (n: number): Tile => ({ icon: COIN, qty: `+${n}`, count: n, prefix: '+', name: 'Vàng', tipText: goldTipText(n) });
export const chestTile = (k: ChestKind): Tile => ({ icon: CHEST(k), qty: '×1', name: CHESTS[k].name, tipText: chestTipText(k), big: true });
export const cardRewardTile = (id: string, n = 1): Tile => ({ icon: `<img src="${cardArtUrl(id)}" alt="" draggable="false"/>`, qty: `+${n}`, name: getCard(id).name, tipText: cardTipText(id, n) });
export const rewardGrid = (tiles: Tile[]) => `<div class="rgrid">${tiles.map(tileHtml).join('')}</div>`;

// ---------------------------------------------------------------- celebration
const reduced = () => { try { return !!load().settings.reducedEffects; } catch { return false; } };

/** Sparkle burst at a screen position: gold specks, stars and petals flying out and fading. */
export function burst(x: number, y: number, n = 14, palette: 'gold' | 'rose' = 'gold') {
  if (reduced()) return;
  let layer = document.querySelector('.fxlayer') as HTMLElement | null;
  if (!layer) { layer = document.createElement('div'); layer.className = 'fxlayer'; document.body.appendChild(layer); }
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2, d = 36 + Math.random() * 70;
    p.className = `fxp ${i % 3 === 0 ? 'star' : i % 3 === 1 ? 'dot' : 'petal'} ${palette}`;
    p.style.cssText = `left:${x}px;top:${y}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 30}px;--r:${Math.round(Math.random() * 360)}deg;--s:${(0.7 + Math.random() * 0.9).toFixed(2)};animation-delay:${Math.round(Math.random() * 80)}ms`;
    layer.appendChild(p);
    p.addEventListener('animationend', () => p.remove(), { once: true });
  }
}
export function burstAt(el: Element | null, n = 14, palette: 'gold' | 'rose' = 'gold') {
  if (!el) return;
  const r = el.getBoundingClientRect();
  burst(r.left + r.width / 2, r.top + r.height / 2, n, palette);
}

/** Floating "+N" text rising from an element. */
export function floatText(el: Element | null, text: string) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect();
  const s = document.createElement('div');
  s.className = 'fxfloat';
  s.textContent = text;
  s.style.left = `${r.left + r.width / 2}px`;
  s.style.top = `${r.top}px`;
  document.body.appendChild(s);
  s.addEventListener('animationend', () => s.remove(), { once: true });
}

function countUp(el: HTMLElement, to: number, ms: number) {
  const prefix = el.dataset.prefix ?? '', t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = `${prefix}${Math.round(to * (1 - (1 - k) ** 3))}`;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Pop the reward tiles in one after another, with a sparkle burst on each and a count-up on numbers. */
export function celebrateRewards(root: ParentNode) {
  const tiles = [...root.querySelectorAll<HTMLElement>('.rtile')];
  const red = reduced();
  tiles.forEach((t, i) => {
    const delay = 350 + i * 220;
    if (red) return;
    t.classList.add('wait');
    window.setTimeout(() => {
      t.classList.remove('wait');
      t.classList.add('pop');
      const q = t.querySelector<HTMLElement>('[data-count]');
      if (q) countUp(q, Number(q.dataset.count), 650);
      burstAt(t.querySelector('.ricon'), t.classList.contains('big') ? 22 : 14);
    }, delay);
  });
}
