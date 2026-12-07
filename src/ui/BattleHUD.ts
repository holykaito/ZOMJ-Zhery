// In-battle HUD drawn with Phaser: timer, destroyed-tower counters, quỷ hỏa bar,
// 4 cards in hand + next card, deploy zone overlay and drag & drop / tap-to-place.
// Two layouts: portrait (phone: HUD under the arena) and landscape (desktop: side panels,
// bigger cards, card info on hover, keyboard shortcuts).
import Phaser from 'phaser';
import type { World } from '../combat/World';
import { getCard } from '../data/cards';
import { describeAt } from '../cards/Describe';
import { MATCH, ARENA } from '../data/config';
import type { CardDef } from '../data/types';
import { canDeploy, deployRects } from '../cards/Deploy';
import { unitCount, spawnList } from '../cards/CardStats';
import { animatorConfig } from '../animation/SpriteLibrary';
import {
  DESKTOP, GAME_W, GAME_H, HUD_Y, ARENA_BOTTOM, ARENA_X, ARENA_Y, ARENA_PX_W, ARENA_PX_H, TILE, sx, sy, wx, wy, inArena, ME, ME_PL, OPP_NAME, FONT, FONT_NUM, FONT_TITLE,
} from '../scenes/layout';
import { PAL, PALN, woodPanel, lacquerPanel, cardFrame, cardGlow, fireball, elixirBar, plaque, pauseDiamond, infoBox, edgeShade, rarityTag, pillBadge, rarityPill, keycap, mouseIcon } from './hudArt';

const INK = PAL.ink;
/** Number text style: Oswald, cream with a thin ink outline. */
const num = (size: number, extra: Phaser.Types.GameObjects.Text.TextStyle = {}): Phaser.Types.GameObjects.Text.TextStyle => ({
  fontFamily: FONT_NUM, fontSize: `${size}px`, color: '#fff1dc', stroke: INK, strokeThickness: Math.max(2, Math.round(size / 9)),
  shadow: { offsetX: 0, offsetY: Math.max(1, size / 16), color: INK, fill: true, stroke: true, blur: 0 }, ...extra,
});

const TYPE_LABEL: Record<string, string> = { shikigami: 'Thức thần', totem: 'Đại linh', spell: 'Phép thuật' };

interface Layout {
  cardW: number;
  cardH: number;
  slots: { x: number; y: number }[];
  next: { x: number; y: number; w: number; h: number; labelY: number };
  bar: { x: number; y: number; w: number; h: number };
  flame: { x: number; y: number; size: number };
  elixirLabel: { x: number; y: number };
  timer: { x: number; y: number; size: number };
  phase: { x: number; y: number };
  pause: { x: number; y: number };
  crowns: { label: { x: number; y: number; align: number }; x: number; y: number; step: number; text: { x: number; y: number; align: number } }[];
  toast: { x: number; y: number };
  panels: { x: number; y: number; w: number; h: number }[];
  lines: [number, number, number, number][];
  info?: { x: number; y: number; w: number };
  feed?: { x: number; y: number };
}

function mobileLayout(): Layout {
  const cardW = 123, cardH = 150, cardY = HUD_Y + 12, gap = 8, cardsX = GAME_W - 12 - (cardW * 4 + gap * 3);
  const barY = cardY + cardH + 12;
  return {
    cardW, cardH,
    slots: [0, 1, 2, 3].map((i) => ({ x: cardsX + i * (cardW + gap), y: cardY })),
    next: { x: 12, y: cardY + 24, w: 72, h: 92, labelY: cardY + 4 },
    bar: { x: cardsX, y: barY, w: GAME_W - cardsX - 12, h: 28 },
    flame: { x: 30, y: barY + 14, size: 30 },
    elixirLabel: { x: cardsX, y: barY - 11 },
    timer: { x: GAME_W / 2, y: 20, size: 30 },
    phase: { x: GAME_W / 2, y: 46 },
    pause: { x: GAME_W / 2 + 70, y: 20 },
    crowns: [
      { label: { x: GAME_W - 16, y: 12, align: 1 }, x: GAME_W - 16 - 22, y: 32, step: -26, text: { x: GAME_W - 16 - 82, y: 40, align: 1 } },
      { label: { x: 16, y: 12, align: 0 }, x: 16, y: 32, step: 26, text: { x: 16 + 82, y: 40, align: 0 } },
    ],
    toast: { x: GAME_W / 2, y: ARENA_BOTTOM - 40 },
    panels: [{ x: 0, y: 0, w: GAME_W, h: 52 }, { x: 0, y: HUD_Y, w: GAME_W, h: GAME_H - HUD_Y }],
    lines: [[0, 52, GAME_W, 52], [0, HUD_Y, GAME_W, HUD_Y]],
  };
}

function desktopLayout(): Layout {
  const leftW = ARENA_X - 56; // left lacquer panel width
  const rx0 = ARENA_X + ARENA_PX_W + 56; // right wood panel starts here
  const rW = GAME_W - rx0;
  const gap = 30;
  // cards shrink to fit narrow windows so the 2x2 grid always sits inside the wood panel
  const cardW = Math.min(200, Math.floor((rW - 56 - gap) / 2)), cardH = Math.round(cardW * 1.25);
  const gridW = cardW * 2 + gap;
  const gridX = rx0 + Math.round((rW - gridW) / 2);
  const nextH = Math.round(cardH * 0.5), nextW = Math.round(nextH * 0.8);
  const blockH = 34 + nextH + 28 + cardH * 2 + gap + 52 + 44;
  const top = Math.max(ARENA_Y + 10, Math.round((GAME_H - blockH) / 2));
  const nextY = top + 34;
  const gridY = nextY + nextH + 28;
  const barY = gridY + cardH * 2 + gap + 56;
  const lx = 56, lw = leftW - 112;
  const tY = ARENA_Y + 64;
  return {
    cardW, cardH,
    slots: [0, 1, 2, 3].map((i) => ({ x: gridX + (i % 2) * (cardW + gap), y: gridY + Math.floor(i / 2) * (cardH + gap) })),
    next: { x: gridX, y: nextY, w: nextW, h: nextH, labelY: top },
    bar: { x: gridX + 84, y: barY, w: gridW - 84, h: 36 },
    flame: { x: gridX + 20, y: barY + 18, size: 40 },
    elixirLabel: { x: gridX + 84, y: barY - 26 },
    timer: { x: leftW / 2 - 28, y: tY, size: 64 },
    phase: { x: leftW / 2 - 28, y: tY + 58 },
    pause: { x: leftW / 2 - 28 + 95 + 44, y: tY },
    crowns: [
      { label: { x: lx, y: ARENA_Y + 788, align: 0 }, x: lx, y: ARENA_Y + 820, step: 34, text: { x: lx + 116, y: ARENA_Y + 830, align: 0 } },
      { label: { x: lx, y: ARENA_Y + 168, align: 0 }, x: lx, y: ARENA_Y + 200, step: 34, text: { x: lx + 116, y: ARENA_Y + 210, align: 0 } },
    ],
    toast: { x: ARENA_X + ARENA_PX_W / 2, y: ARENA_BOTTOM - 60 },
    panels: [{ x: 0, y: 0, w: leftW, h: GAME_H }, { x: rx0, y: 0, w: rW, h: GAME_H }],
    lines: [],
    info: { x: lx, y: ARENA_Y + 282, w: lw },
    feed: { x: lx, y: ARENA_Y + 560 },
  };
}

interface CardSlot {
  c: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  art: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  cost: Phaser.GameObjects.Text;
  dim: Phaser.GameObjects.Graphics;
  tag: Phaser.GameObjects.Text;
  rar: Phaser.GameObjects.Text;
  tagBg: Phaser.GameObjects.Image;
  rarBg: Phaser.GameObjects.Image;
  key?: Phaser.GameObjects.Container;
  cardId: string;
  baseX: number;
  baseY: number;
  sel: boolean;
}

/** Prefer the hand-drawn portrait texture itself; the 128px canvas copy can come out blank on phones. */
function artKey(scene: Phaser.Scene, id: string) { return scene.textures.exists(`portrait_${id}`) ? `portrait_${id}` : `card_${id}`; }

export class BattleHUD {
  private L: Layout;
  private slots: CardSlot[] = [];
  private next!: { c: Phaser.GameObjects.Container; bg: Phaser.GameObjects.Image; art: Phaser.GameObjects.Image; cost: Phaser.GameObjects.Text; cardId: string };
  private timer!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;
  private crownText: Phaser.GameObjects.Text[] = [];
  private crownIcons: Phaser.GameObjects.Graphics[] = [];
  private bar!: Phaser.GameObjects.Graphics;
  private efill!: Phaser.GameObjects.Image;
  private eSize = 29;
  private ebar!: { pad: number; iw: number; ih: number };
  private elixirText!: Phaser.GameObjects.Text;
  private zone!: Phaser.GameObjects.Graphics;
  private ghost!: Phaser.GameObjects.Container;
  private ghostG!: Phaser.GameObjects.Graphics;
  private ghostImg!: Phaser.GameObjects.Image;
  private toastText!: Phaser.GameObjects.Text;
  private info?: { title: Phaser.GameObjects.Text; meta: Phaser.GameObjects.Text; body: Phaser.GameObjects.Text; art: Phaser.GameObjects.Image; shown: string };
  private feedText?: Phaser.GameObjects.Text;
  private feed: string[] = [];
  private hovered = -1;
  private selected = -1;
  private dragging = false;
  private dragMoved = false;
  private downAt = { x: 0, y: 0 };
  private zoneKey = '';
  private lastCrowns = [0, 0];
  private lastPointer = { x: -1, y: -1 };

  constructor(private scene: Phaser.Scene, private world: World, private onPlay: (slot: number, x: number, y: number) => { ok: boolean; reason?: string }, private onPause: () => void) {
    this.L = DESKTOP ? desktopLayout() : mobileLayout();
    this.build();
  }

  private build() {
    const s = this.scene, L = this.L;
    // panels: dark lacquer bar (top / left) and light wood card tray (bottom / right)
    L.panels.forEach((p, i) => {
      const key = i === 0 ? lacquerPanel(s, `hud_lac_${p.w}x${p.h}`, p.w, p.h, DESKTOP ? 'right' : 'bottom') : woodPanel(s, `hud_wood_${p.w}x${p.h}`, p.w, p.h, DESKTOP ? 'left' : 'top');
      s.add.image(p.x, p.y, key).setOrigin(0).setDisplaySize(p.w, p.h).setDepth(9000);
    });
    // soft shadow cast by the panels onto the map
    if (DESKTOP) {
      const [a, b] = L.panels;
      s.add.image(a.x + a.w, 0, edgeShade(s, 'h', 16, GAME_H)).setOrigin(0).setDepth(8999);
      s.add.image(b.x, 0, edgeShade(s, 'h', 16, GAME_H)).setOrigin(1, 0).setFlipX(true).setDepth(8999);
    } else {
      const [a, b] = L.panels;
      s.add.image(0, a.y + a.h, edgeShade(s, 'v', GAME_W, 12)).setOrigin(0).setDepth(8999);
      s.add.image(0, b.y, edgeShade(s, 'v', GAME_W, 12)).setOrigin(0, 1).setFlipY(true).setDepth(8999);
    }

    const pw = DESKTOP ? 190 : 100, ph = DESKTOP ? 88 : 42;
    s.add.image(L.timer.x, L.timer.y, plaque(s, pw, ph)).setDisplaySize(pw, ph).setDepth(9001);
    this.timer = s.add.text(L.timer.x, L.timer.y, '3:00', num(L.timer.size - 4)).setOrigin(0.5).setDepth(9001);
    this.phaseText = s.add.text(L.phase.x, DESKTOP ? L.phase.y + 10 : L.phase.y + 4, '', { fontFamily: FONT, fontSize: DESKTOP ? '20px' : '13px', color: PAL.elxL, fontStyle: 'bold', stroke: INK, strokeThickness: 3 }).setOrigin(0.5).setDepth(9001);
    for (const side of [0, 1]) {
      const c = L.crowns[side];
      s.add.text(c.label.x, c.label.y, side === 1 ? OPP_NAME : 'Bạn', { fontFamily: FONT_TITLE, fontSize: DESKTOP ? '22px' : '15px', color: '#fff1dc', stroke: INK, strokeThickness: 2 })
        .setOrigin(c.label.align, 0).setDepth(9001);
      this.crownIcons[side] = s.add.graphics().setDepth(9001);
      this.crownText[side] = s.add.text(c.text.x, c.text.y, '', { fontFamily: FONT, fontSize: DESKTOP ? '16px' : '12px', color: '#e4bf9f' }).setOrigin(c.text.align, 0.5).setDepth(9001);
    }
    this.drawCrowns();
    const ds = DESKTOP ? 46 : 36;
    const pb = s.add.image(L.pause.x, L.pause.y, pauseDiamond(s, ds))
      .setDisplaySize(ds, ds).setDepth(9002).setInteractive({ useHandCursor: true });
    pb.on('pointerdown', (_p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      this.onPause();
    });

    s.add.text(DESKTOP ? L.next.x : L.next.x + L.next.w / 2, L.next.labelY, 'Tiếp theo', { fontFamily: FONT_TITLE, fontSize: DESKTOP ? '20px' : '14px', color: PAL.dark }).setOrigin(DESKTOP ? 0 : 0.5, 0).setDepth(9001);
    for (let i = 0; i < MATCH.handSize; i++) this.slots.push(this.makeSlot(i));
    const { x: nx, y: ny, w: nw, h: nh } = L.next;
    const nc = s.add.container(nx, ny).setDepth(9001);
    const nbg = s.add.image(0, 0, cardFrame(s, 'N', nw, nh, this.nextArt(), false)).setOrigin(0).setDisplaySize(nw, nh);
    const na = this.nextArt();
    const nart = s.add.image(na.x, na.y, 'card_xich').setDisplaySize(na.s, na.s);
    const fk = fireball(s);
    const nfw = Math.round(L.next.w * 0.42);
    const nfire = s.add.image(nfw / 2 + 2, (nfw * 7) / 12 + 1, fk).setDisplaySize(nfw, nfw * 7 / 6);
    const ncost = s.add.text(nfw / 2 + 2, (nfw * 7) / 12 + 1 + nfw * 0.2, '', num(Math.round(nfw * 0.5))).setOrigin(0.5);
    nc.add([nbg, nart, nfire, ncost]);
    this.next = { c: nc, bg: nbg, art: nart, cost: ncost, cardId: '' };

    // quỷ hỏa bar: trimmed track, blue fill (cropped), refill progress, ticks, fireball counter
    const { x: bx, y: by, w: bw, h: bh } = L.bar;
    const eb = elixirBar(s, bw, bh, MATCH.maxElixir);
    this.ebar = eb;
    s.add.image(bx, by, eb.track).setOrigin(0).setDisplaySize(bw, bh).setDepth(9001);
    this.efill = s.add.image(bx + eb.pad, by + eb.pad, eb.fill).setOrigin(0).setDisplaySize(eb.iw, eb.ih).setDepth(9001);
    this.bar = s.add.graphics().setDepth(9001);
    s.add.image(bx + eb.pad, by + eb.pad, eb.ticks).setOrigin(0).setDisplaySize(eb.iw, eb.ih).setDepth(9001);
    const fw = DESKTOP ? 72 : 60, fx = bx - (DESKTOP ? 44 : 38), fy = by + bh / 2 - fw * 0.16;
    s.add.image(fx, fy, fk).setDisplaySize(fw, fw * 7 / 6).setDepth(9002);
    this.eSize = DESKTOP ? 36 : 29;
    this.elixirText = s.add.text(fx, fy + fw * 0.2, '5', num(this.eSize)).setOrigin(0.5).setDepth(9002);
    s.add.text(L.elixirLabel.x + 4, L.elixirLabel.y - (DESKTOP ? 2 : 1), 'Quỷ hỏa', { fontFamily: FONT_TITLE, fontSize: DESKTOP ? '19px' : '13px', color: PAL.dark }).setDepth(9002);

    if (L.info) {
      const { x, y, w } = L.info;
      s.add.image(x - 18, y - 18, infoBox(s, w + 36, 262)).setOrigin(0).setDisplaySize(w + 36, 262).setDepth(9000);
      s.add.text(x, y, 'Thông tin thẻ', { fontFamily: FONT_TITLE, fontSize: '18px', color: PAL.tan }).setDepth(9001);
      const art = s.add.image(x + 48, y + 80, 'card_xich').setDisplaySize(96, 96).setDepth(9001).setVisible(false);
      const title = s.add.text(x + 108, y + 36, '', { fontFamily: FONT_TITLE, fontSize: '22px', color: '#fff1dc', wordWrap: { width: w - 108 } }).setDepth(9001);
      const meta = s.add.text(x + 108, y + 90, '', { fontFamily: FONT, fontSize: '14px', color: '#e4bf9f', wordWrap: { width: w - 108 } }).setDepth(9001);
      const body = s.add.text(x, y + 140, 'Rê chuột lên một thẻ để xem mô tả.', { fontFamily: FONT, fontSize: '15px', color: PAL.cream, lineSpacing: 4, wordWrap: { width: w } }).setDepth(9001);
      this.info = { title, meta, body, art, shown: '' };
      this.buildShortcuts(x, GAME_H - 196);
    }
    if (L.feed) {
      s.add.image(L.feed.x - 18, L.feed.y - 18, infoBox(s, (L.info?.w ?? 300) + 36, 204)).setOrigin(0).setDisplaySize((L.info?.w ?? 300) + 36, 204).setDepth(9000);
      s.add.text(L.feed.x, L.feed.y, 'Đối thủ vừa dùng', { fontFamily: FONT_TITLE, fontSize: '18px', color: PAL.tan }).setDepth(9001);
      this.feedText = s.add.text(L.feed.x, L.feed.y + 28, '—', { fontFamily: FONT, fontSize: '16px', color: PAL.cream, lineSpacing: 5 }).setDepth(9001);
    }

    this.zone = s.add.graphics().setDepth(3).setVisible(false);
    this.ghostG = s.add.graphics();
    this.ghostImg = s.add.image(0, -34, 'card_xich').setDisplaySize(72, 72).setAlpha(0.85);
    this.ghost = s.add.container(0, 0, [this.ghostG, this.ghostImg]).setDepth(8000).setVisible(false);
    this.toastText = s.add.text(L.toast.x, L.toast.y, '', { fontFamily: FONT, fontSize: '18px', color: PAL.cream, backgroundColor: '#331d1dee', padding: { x: 12, y: 7 } })
      .setOrigin(0.5).setDepth(9500).setAlpha(0);

    // pointer input
    s.input.mouse?.disableContextMenu();
    if (s.input.manager.pointersTotal < 3) s.input.addPointer(3 - s.input.manager.pointersTotal);
    s.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    s.input.on('pointerup', (p: Phaser.Input.Pointer) => this.onUp(p));
    s.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (p.rightButtonDown()) {
        this.deselect();
        return;
      }
      // an invisible hit area under the battlefield must not swallow a tap meant for a unit; real HUD widgets sit high in depth
      if (over.some((ob) => ((ob as unknown as { depth?: number }).depth ?? 0) >= 8500 || !inArena(p.x, p.y))) return;
      if (this.selected >= 0 && inArena(p.x, p.y)) this.tryPlay(p.x, p.y);
      else if (this.selected >= 0 && !inArena(p.x, p.y)) this.deselect();
      else if (this.selected < 0 && inArena(p.x, p.y)) (this.scene as unknown as { inspectAt?: (x: number, y: number) => boolean }).inspectAt?.(p.x, p.y);
    });
    // keyboard shortcuts
    const kb = s.input.keyboard;
    if (kb) {
      kb.on('keydown', (e: KeyboardEvent) => {
        const n = ['1', '2', '3', '4'].indexOf(e.key);
        if (n >= 0) {
          if (this.selected === n) this.deselect();
          else {
            this.select(n);
            if (inArena(this.lastPointer.x, this.lastPointer.y)) this.showGhost(this.lastPointer.x, this.lastPointer.y);
          }
        } else if (e.key === 'Escape') this.deselect();
        else if (e.key === ' ') {
          e.preventDefault();
          this.onPause();
        }
      });
    }
  }

  private makeSlot(i: number): CardSlot {
    const s = this.scene, L = this.L;
    const { cardW: W, cardH: H } = L;
    const k = W / 117;
    const { x, y } = L.slots[i];
    const c = s.add.container(x, y).setDepth(9001);
    const gk = cardGlow(s, W, H);
    const glow = s.add.image(W / 2, H / 2, gk).setDisplaySize(W + 28, H + 28).setVisible(false);
    const bg = s.add.image(0, 0, cardFrame(s, 'N', W, H, this.slotArt(), true)).setOrigin(0).setDisplaySize(W, H);
    const art = s.add.image(W / 2, 62 * k, 'card_xich').setDisplaySize(96 * k, 96 * k);
    const name = s.add.text(W / 2, 118 * k, '', { fontFamily: FONT, fontSize: `${Math.round(12 * Math.min(k, 1.35))}px`, color: '#fff1dc', fontStyle: 'bold', stroke: INK, strokeThickness: 2.5, align: 'center', }).setOrigin(0.5, 0);
    const cr = 14 * Math.min(k, 1.3);
    const fw = cr * 3;
    const fx0 = fw / 2 + 2, fy0 = (fw * 7) / 12 + 1;
    const costBg = s.add.image(fx0, fy0, fireball(s)).setDisplaySize(fw, fw * 7 / 6);
    const cost = s.add.text(fx0, fy0 + fw * 0.2, '', num(Math.round(21 * Math.min(k, 1.3)))).setOrigin(0.5);
    const tagStyle = { fontFamily: FONT_NUM, fontSize: DESKTOP ? '12px' : '10px', color: '#fff6e6', stroke: INK, strokeThickness: 2 };
    // rarity: pill in the top-right corner; card type / unit count: pill on the picture's lower-left edge
    const rarBg = s.add.image(0, 0, pillBadge(s, 30, 16, '#8a8a90', '#4a4a52')).setOrigin(1, 0.5);
    const tagBg = s.add.image(0, 0, pillBadge(s, 30, 16, '#8a8a90', '#4a4a52')).setOrigin(0, 0.5);
    const rar = s.add.text(0, 0, '', tagStyle).setOrigin(0.5);
    const tag = s.add.text(0, 0, '', { ...tagStyle, fontFamily: FONT, fontStyle: 'bold' }).setOrigin(0.5);
    const dim = s.add.graphics();
    const parts: Phaser.GameObjects.GameObject[] = [glow, bg, art, name, dim, costBg, cost, rarBg, rar, tagBg, tag];
    let key: Phaser.GameObjects.Container | undefined;
    if (DESKTOP) {
      // keyboard shortcut shown as a keycap hanging from the card's bottom edge, clear of the name
      key = s.add.container(W / 2, H + 4, [
        s.add.image(0, 0, keycap(s, 30, 28)).setDisplaySize(30, 28),
        s.add.text(0, -2, String(i + 1), { fontFamily: FONT_NUM, fontSize: '17px', color: PAL.dark }).setOrigin(0.5),
      ]);
      parts.push(key);
    }
    c.add(parts);
    c.setSize(W, H);
    // A sized container tests hits in a space shifted by its display origin (W/2, H/2), so the rectangle
    // starts there; Rectangle(0, 0, W, H) only covered the card's top-left quarter (lower half missed).
    c.setInteractive({ hitArea: new Phaser.Geom.Rectangle(W / 2, H / 2, W, H), hitAreaCallback: Phaser.Geom.Rectangle.Contains, useHandCursor: true });
    c.on('pointerdown', (p: Phaser.Input.Pointer, _lx: number, _ly: number, ev: Phaser.Types.Input.EventData) => {
      ev.stopPropagation();
      if (p.rightButtonDown()) {
        this.deselect();
        return;
      }
      if (this.selected === i && !this.dragging) {
        this.deselect();
        return;
      }
      this.select(i);
      this.dragging = true;
      this.dragMoved = false;
      this.downAt = { x: p.x, y: p.y };
    });
    c.on('pointerover', () => (this.hovered = i));
    c.on('pointerout', () => {
      if (this.hovered === i) this.hovered = -1;
    });
    return { c, bg, glow, art, name, cost, dim, tag, rar, tagBg, rarBg, key, cardId: '', baseX: x, baseY: y, sel: false };
  }

  /** Desktop shortcut guide drawn with keycap and mouse icons. */
  private buildShortcuts(x: number, y: number) {
    const s = this.scene;
    s.add.text(x, y, 'Phím tắt', { fontFamily: FONT_TITLE, fontSize: '18px', color: PAL.tan }).setDepth(9001);
    const lab = { fontFamily: FONT, fontSize: '15px', color: PAL.cream };
    const key = (kx: number, ky: number, label: string, w = 28) => {
      s.add.image(kx + w / 2, ky, keycap(s, w, 26)).setDisplaySize(w, 26).setDepth(9001);
      s.add.text(kx + w / 2, ky - 2, label, { fontFamily: label.length > 1 ? FONT : FONT_NUM, fontSize: label.length > 1 ? '12px' : '15px', color: PAL.dark, fontStyle: label.length > 1 ? 'bold' : '' })
        .setOrigin(0.5).setDepth(9001);
      return kx + w + 5;
    };
    const mouse = (mx: number, my: number, side: 'L' | 'R') => {
      s.add.image(mx + 10, my, mouseIcon(s, side)).setDisplaySize(20, 28).setDepth(9001);
      return mx + 26;
    };
    const or = (ox: number, oy: number) => s.add.text(ox, oy, '/', { ...lab, color: '#a8896a' }).setOrigin(0, 0.5).setDepth(9001).width + ox + 6;
    const tx = x + 150;
    let ry = y + 44;
    let cx = x;
    for (const n of ['1', '2', '3', '4']) cx = key(cx, ry, n);
    s.add.text(tx, ry, 'Chọn thẻ', lab).setOrigin(0, 0.5).setDepth(9001);
    ry += 36;
    mouse(x, ry, 'L');
    s.add.text(tx, ry, 'Triệu hồi', lab).setOrigin(0, 0.5).setDepth(9001);
    ry += 36;
    cx = key(x, ry, 'Esc', 40);
    cx = or(cx, ry);
    mouse(cx, ry, 'R');
    s.add.text(tx, ry, 'Bỏ chọn', lab).setOrigin(0, 0.5).setDepth(9001);
    ry += 36;
    key(x, ry, 'Space', 76);
    s.add.text(tx, ry, 'Tạm dừng', lab).setOrigin(0, 0.5).setDepth(9001);
  }

  private slotArt() {
    const k = this.L.cardW / 117;
    return { x: this.L.cardW / 2, y: 62 * k, s: 96 * k };
  }
  private nextArt() {
    const { w, h } = this.L.next;
    return { x: w / 2, y: h / 2, s: w - 14 };
  }

  private drawCard(slot: CardSlot, def: CardDef) {
    const { cardW: W, cardH: H } = this.L;
    const k = W / 117;
    slot.bg.setTexture(cardFrame(this.scene, def.rarity, W, H, this.slotArt(), true)).setDisplaySize(W, H);
    slot.glow.setVisible(slot.sel);
    void H;
    slot.art.setTexture(artKey(this.scene, def.id)).setDisplaySize(96 * k, 96 * k);
    slot.name.setText(def.name);
    // shrink long names to one line that clears the shortcut badge (desktop)
    const maxW = W - 14;
    let fs = Math.round(12 * Math.min(k, 1.35));
    slot.name.setFontSize(fs);
    while (slot.name.width > maxW && fs > 9) slot.name.setFontSize(--fs);

    slot.cost.setText(String(def.cost));
    const n = unitCount(def);
    const ph = DESKTOP ? 17 : 14, pm = DESKTOP ? 5 : 4;
    const [rt, rb] = rarityPill(def.rarity);
    slot.rar.setText(def.rarity);
    const rw = Math.max(ph * 1.7, slot.rar.width + pm * 2);
    slot.rarBg.setTexture(pillBadge(this.scene, rw, ph, rt, rb)).setDisplaySize(rw, ph).setPosition(W - 5, 5 + ph / 2);
    slot.rar.setPosition(W - 5 - rw / 2, 5 + ph / 2 + 0.5);
    const type = def.type === 'spell' ? 'PHÉP' : def.type === 'totem' ? 'ĐẠI LINH' : n > 1 ? `×${n}` : '';
    const [tt, tb] = def.type === 'spell' ? ['#c04b45', '#742424'] : def.type === 'totem' ? ['#8d7051', '#4a3826'] : ['#6a5a50', '#33231f'];
    slot.tag.setText(type).setVisible(!!type);
    slot.tagBg.setVisible(!!type);
    if (type) {
      const tw = Math.max(ph * 1.5, slot.tag.width + pm * 2);
      const yy = 62 * k + 48 * k - ph / 2 - 3;
      slot.tagBg.setTexture(pillBadge(this.scene, tw, ph, tt, tb)).setDisplaySize(tw, ph).setPosition(5, yy);
      slot.tag.setPosition(5 + tw / 2, yy + 0.5);
    }
  }

  private select(i: number) {
    this.selected = i;
    this.zoneKey = '';
  }
  deselect() {
    this.selected = -1;
    this.dragging = false;
    this.ghost.setVisible(false);
    this.zone.setVisible(false);
  }

  /** Desktop: list of the opponent's recent cards. */
  enemyPlayed(cardId: string) {
    if (!this.feedText) return;
    const d = getCard(cardId);
    this.feed.unshift(`${d.cost}  ·  ${d.name}`);
    this.feed.length = Math.min(this.feed.length, 6);
    this.feedText.setText(this.feed.join('\n'));
  }

  private onMove(p: Phaser.Input.Pointer) {
    this.lastPointer = { x: p.x, y: p.y };
    if (this.selected < 0) return;
    if (this.dragging && (inArena(p.x, p.y) || Math.hypot(p.x - this.downAt.x, p.y - this.downAt.y) > 40)) this.dragMoved = true;
    if (this.dragging && this.dragMoved) this.showGhost(p.x, p.y);
    else if (!this.dragging && !p.wasTouch) this.showGhost(p.x, p.y);
  }

  private onUp(p: Phaser.Input.Pointer) {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.dragMoved && inArena(p.x, p.y)) this.tryPlay(p.x, p.y);
    // released back over the hand: keep the card selected so a tap on the field still plays it
    else if (this.dragMoved) this.ghost.setVisible(false);
  }

  /** Snap to half tiles, like a grid placement. */
  private snap(px: number, py: number) {
    const x = Math.round(wx(px) * 2) / 2;
    const y = Math.round(wy(py) * 2) / 2;
    return { x: Phaser.Math.Clamp(x, 0.5, ARENA.width - 0.5), y: Phaser.Math.Clamp(y, 0.5, ARENA.height - 0.5) };
  }

  private showGhost(px: number, py: number) {
    const id = this.world.ps(ME, ME_PL).deck.hand[this.selected];
    if (!id || !inArena(px, py)) {
      this.ghost.setVisible(false);
      return;
    }
    const def = getCard(id);
    let { x, y } = this.snap(px, py);
    let ok = canDeploy(this.world, ME, def, x, y);
    if (!ok) {
      const near = this.nearestLegal(def, x, y, 1.5);
      if (near) ({ x, y } = near), (ok = true);
    }
    const g = this.ghostG;
    g.clear();
    const col = ok ? 0xffffff : 0xff4040;
    if (def.type === 'spell') {
      const r = def.spell!.radius * TILE;
      g.fillStyle(def.color, 0.22).fillCircle(0, 0, r);
      g.lineStyle(3, ok ? def.color : 0xff4040, 0.9).strokeCircle(0, 0, r);
    } else {
      const u = def.unit ?? getCard(def.spawn![0].unit).unit!;
      const rr = Math.max(0.6, u.radius + (unitCount(def) > 1 ? 0.6 : 0)) * TILE;
      if (u.range >= 2) g.lineStyle(1, 0xffffff, 0.35).strokeCircle(0, 0, (u.range + u.radius) * TILE);
      g.fillStyle(col, 0.25).fillCircle(0, 0, rr);
      g.lineStyle(2, col, 0.9).strokeCircle(0, 0, rr);
    }
    // spells keep the card picture; units show their own sprites, faded, standing where they will spawn
    this.ghostImg.setVisible(def.type === 'spell');
    if (def.type === 'spell') this.ghostImg.setTexture(artKey(this.scene, id)).setDisplaySize(64, 64).setY(0).setAlpha(0.6);
    this.setGhostSprites(def, ok);
    this.ghost.setPosition(sx(x), sy(y)).setVisible(true);
  }

  private ghostSprites: Phaser.GameObjects.Image[] = [];
  private ghostFor = '';
  /** Faded copies of the card's units (first walk frame, facing up), laid out like World.play spawns them. */
  private setGhostSprites(def: CardDef, ok: boolean) {
    if (this.ghostFor !== def.id) {
      for (const im of this.ghostSprites) im.destroy();
      this.ghostSprites = [];
      this.ghostFor = def.id;
      if (def.type !== 'spell') {
        const list = spawnList(def);
        const n = list.length;
        list.forEach((entry, i) => {
          const cfg = animatorConfig(this.scene, entry.def);
          const sh = cfg.sheets.walk ?? cfg.sheets.idle;
          if (!sh) return;
          const row = sh.rows >= 8 ? 4 : 0; // north-facing row: the player's units march up the field
          const a = (i / n) * Math.PI * 2;
          const r = n > 1 ? 0.55 + n * 0.08 : 0;
          const im = this.scene.add.image(Math.cos(a) * r * TILE + (cfg.offsetX ?? 0), Math.sin(a) * r * TILE + (cfg.offsetY ?? 0), sh.key, row * sh.cols)
            .setOrigin(cfg.pivotX ?? 0.5, cfg.pivotY ?? 0.9).setScale(cfg.scale ?? 1);
          this.ghostSprites.push(im);
        });
        // back row first so nearer units overlap them
        this.ghostSprites.sort((p, q) => p.y - q.y);
        this.ghost.add(this.ghostSprites);
      }
    }
    for (const im of this.ghostSprites) {
      im.setAlpha(ok ? 0.6 : 0.4);
      if (ok) im.clearTint(); else im.setTint(0xff6060);
    }
  }

  private tryPlay(px: number, py: number) {
    const slot = this.selected;
    if (slot < 0) return;
    let { x, y } = this.snap(px, py);
    const id = this.world.ps(ME, ME_PL).deck.hand[slot];
    if (id && !canDeploy(this.world, ME, getCard(id), x, y)) {
      const near = this.nearestLegal(getCard(id), x, y, 1.5);
      if (near) ({ x, y } = near);
    }
    const res = this.onPlay(slot, x, y);
    const c = this.slots[slot].c;
    if (res.ok) {
      this.deselect();
      this.scene.tweens.add({ targets: c, scale: { from: 0.7, to: 1 }, duration: 180, ease: 'Back.easeOut' });
    } else {
      this.toast(res.reason === 'elixir' ? 'Không đủ quỷ hỏa' : res.reason === 'zone' ? 'Không thể triệu hồi ở đây' : res.reason === 'sealed' ? 'Thẻ đang bị phong ấn' : res.reason === 'rest' ? 'Đang nghỉ giữa các màn' : 'Không thể dùng thẻ');
      this.scene.tweens.add({ targets: c, x: this.slots[slot].baseX + 6, duration: 50, yoyo: true, repeat: 2 });
      if (this.dragMoved) this.deselect();
    }
  }

  private nearestLegal(def: CardDef, x: number, y: number, maxD: number) {
    let best: { x: number; y: number } | null = null, bd = maxD + 1e-6;
    for (let dy = -maxD; dy <= maxD; dy += 0.5)
      for (let dx = -maxD; dx <= maxD; dx += 0.5) {
        const d = Math.hypot(dx, dy);
        if (d > bd) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0.5 || ny < 0.5 || nx > ARENA.width - 0.5 || ny > ARENA.height - 0.5) continue;
        if (canDeploy(this.world, ME, def, nx, ny)) { bd = d; best = { x: nx, y: ny }; }
      }
    return best;
  }

  toast(msg: string) {
    this.toastText.setText(msg).setAlpha(1);
    this.scene.tweens.killTweensOf(this.toastText);
    this.scene.tweens.add({ targets: this.toastText, alpha: 0, delay: 900, duration: 400 });
  }

  private drawZone() {
    const id = this.selected >= 0 ? this.world.ps(ME, ME_PL).deck.hand[this.selected] : '';
    const def = id ? getCard(id) : null;
    const show = !!def && def.type !== 'spell';
    const isBam = def?.id === 'vannien';
    const key = show ? `${def!.type}|${deployRects(this.world, ME).length}|${isBam ? this.world.bamboo.filter((b) => b.side === ME).length + 'b' : ''}` : '';
    this.zone.setVisible(show);
    if (!show || key === this.zoneKey) return;
    this.zoneKey = key;
    const g = this.zone;
    g.clear();
    const rects = deployRects(this.world, ME);
    for (let ty = 0; ty < ARENA.height; ty++)
      for (let tx = 0; tx < ARENA.width; tx++) {
        const cx = tx + 0.5, cy = ty + 0.5;
        const ok = rects.some((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h);
        if (!ok) g.fillStyle(0xff3030, 0.3).fillRect(sx(tx), sy(ty), TILE, TILE);
        else g.lineStyle(1, 0xffffff, 0.12).strokeRect(sx(tx), sy(ty), TILE, TILE);
      }
    for (const r of rects) g.lineStyle(2, 0xffffff, 0.6).strokeRect(sx(r.x), sy(r.y), r.w * TILE, r.h * TILE);
    if (isBam) for (const b of this.world.bamboo) if (b.side === ME) g.fillStyle(0x7fc454, 0.35).fillCircle(sx(b.x), sy(b.y), 1.1 * TILE).lineStyle(2, 0xc8f08a, 0.9).strokeCircle(sx(b.x), sy(b.y), 1.1 * TILE);
  }

  private drawCrowns() {
    for (const side of [0, 1]) {
      const g = this.crownIcons[side];
      if (!g) continue;
      g.clear();
      const c = this.L.crowns[side];
      const crowns = this.world.sides[side === 0 ? ME : 1 - ME].crowns;
      const k = DESKTOP ? 1.3 : 1;
      for (let i = 0; i < 3; i++) {
        const x = c.x + i * c.step;
        const y = c.y;
        const col = i < crowns ? PALN.tan : 0x5a4440;
        const rects: [number, number, number, number][] = [[x + 3 * k, y + 4 * k, 3 * k, 14 * k], [x + 16 * k, y + 4 * k, 3 * k, 14 * k], [x, y, 22 * k, 4 * k], [x + 2 * k, y + 7 * k, 18 * k, 2 * k]];
        g.fillStyle(PALN.ink, 1);
        for (const [a, b, c2, d] of rects) g.fillRect(a - 1, b - 1, c2 + 2, d + 2);
        g.fillStyle(col, 1);
        for (const [a, b, c2, d] of rects) g.fillRect(a, b, c2, d);
      }
      this.crownText[side].setText(DESKTOP ? `phá ${crowns}/3 đền` : `${crowns}/3 đền`);
    }
  }

  private updateInfo() {
    if (!this.info) return;
    const i = this.selected >= 0 ? this.selected : this.hovered;
    const id = i >= 0 ? this.world.ps(ME, ME_PL).deck.hand[i] : '';
    if (id === this.info.shown) return;
    this.info.shown = id;
    if (!id) {
      this.info.art.setVisible(false);
      this.info.title.setText('');
      this.info.meta.setText('');
      this.info.body.setText('Rê chuột lên một thẻ để xem mô tả.');
      return;
    }
    const d = getCard(id);
    this.info.art.setTexture(artKey(this.scene, id)).setDisplaySize(96, 96).setVisible(true);
    this.info.title.setText(d.name);
    this.info.meta.setText(`${d.rarity} · ${TYPE_LABEL[d.type]} · ${d.cost} quỷ hỏa${unitCount(d) > 1 ? ` · ${unitCount(d)} đơn vị` : ''}`);
    this.info.body.setText(describeAt(d, 1));
  }

  update() {
    const w = this.world, L = this.L;
    const t = Math.max(0, Math.ceil(w.timeLeft));
    this.timer.setText(w.ext ? '' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
    this.timer.setColor(w.phase === 'overtime' ? '#ffc46b' : t <= 10 ? '#ff8a7a' : '#fff1dc');
    this.phaseText.setText(w.ext ? '' : w.phase === 'overtime' ? 'HIỆP PHỤ · Quỷ hỏa x2' : w.doubleElixir ? 'Quỷ hỏa x2' : '');
    if (w.sides[ME].crowns !== this.lastCrowns[0] || w.sides[1 - ME].crowns !== this.lastCrowns[1]) {
      this.lastCrowns = [w.sides[ME].crowns, w.sides[1 - ME].crowns];
      this.drawCrowns();
      this.zoneKey = '';
    }

    // quỷ hỏa bar
    const el = w.ps(ME, ME_PL).elixir;
    const prog = w.elixirProgress(ME, ME_PL);
    const { x: bx, y: by, w: bw, h: bh } = L.bar;
    const mx = w.maxElixirOf(ME);
    const seg = bw / mx;
    const { pad, iw, ih } = this.ebar;
    const iseg = iw / mx;
    const fr = this.efill.frame;
    this.efill.setCrop(0, 0, Math.max(0.01, fr.width * Math.min(1, el / mx)), fr.height);
    const g = this.bar;
    g.clear();
    if (el < mx) g.fillStyle(PALN.elx, 0.45).fillRect(bx + pad + iseg * el, by + pad + 3, iseg * prog, ih - 6);
    void seg; void bw; void bh;
    const ev = Math.floor(el);
    this.elixirText.setText(String(ev)).setFontSize(ev >= 10 ? this.eSize * 0.54 : this.eSize);

    // cards
    const { cardW: CW, cardH: CH } = L;
    w.ps(ME, ME_PL).deck.hand.forEach((id, i) => {
      const sl = this.slots[i];
      const def = getCard(id);
      const want = i === this.selected;
      if (sl.cardId !== id || sl.sel !== want) {
        sl.cardId = id;
        sl.sel = want;
        this.drawCard(sl, def);
      }
      const cost = w.costOf(0, id);
      const sealed = w.ps(ME, ME_PL).sealedSlot === i && w.ps(ME, ME_PL).sealedUntil > w.time;
      const afford = (el >= cost || !!w.debtUnit(0)) && !sealed;
      sl.dim.clear();
      if (sealed) {
        sl.dim.fillStyle(0x2a1048, 0.78).fillRoundedRect(1, 1, CW - 2, CH - 2, 8);
        sl.dim.lineStyle(3, 0xb88cff, 0.9).strokeRoundedRect(3, 3, CW - 6, CH - 6, 8);
        sl.dim.lineStyle(4, 0xb88cff, 0.9).lineBetween(CW * 0.28, CH * 0.3, CW * 0.72, CH * 0.7).lineBetween(CW * 0.72, CH * 0.3, CW * 0.28, CH * 0.7);
      } else if (!afford) {
        sl.dim.fillStyle(PALN.ink, 0.55).fillRoundedRect(1, 1, CW - 2, CH - 2, 8);
        const frac = Math.min(1, (el + prog) / cost);
        sl.dim.fillStyle(PALN.elx, 0.22).fillRect(4, CH - 6 - (CH - 12) * frac, CW - 8, (CH - 12) * frac);
      } else if (i === this.hovered && !want) {
        sl.dim.fillStyle(0xffffff, 0.08).fillRoundedRect(1, 1, CW - 2, CH - 2, 8);
      }
      if (sl.cost.text !== String(cost)) sl.cost.setText(String(cost));
      sl.cost.setColor(cost < def.cost ? '#9dffb5' : cost > def.cost ? '#ff8f86' : afford ? '#fff1dc' : '#ffb0a8');
      sl.c.y = sl.baseY + (want ? -14 : 0);
    });
    const nid = w.ps(ME, ME_PL).deck.next;
    if (this.next.cardId !== nid) {
      this.next.cardId = nid;
      const na = this.nextArt();
      this.next.art.setTexture(artKey(this.scene, nid)).setDisplaySize(na.s, na.s);
      this.next.bg.setTexture(cardFrame(this.scene, getCard(nid).rarity, L.next.w, L.next.h, na, false)).setDisplaySize(L.next.w, L.next.h);
      this.next.cost.setText(String(w.costOf(0, nid)));
    }
    this.updateInfo();
    this.drawZone();
    void ARENA_X; void GAME_H;
  }
}
