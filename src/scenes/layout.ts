import { ARENA } from '../data/config';

// Two battle layouts: portrait (phones) and landscape (desktop / wide screens).
// Values are `let` so the whole game reads the active layout through live ES module bindings.
export let DESKTOP = false;
export let GAME_W = 640;
export let GAME_H = 1380;
export const TILE = 32;
export let ARENA_X = 32;
export let ARENA_Y = 88;
export const ARENA_PX_W = ARENA.width * TILE;
export const ARENA_PX_H = ARENA.height * TILE;
/** Bottom edge of the playing field. */
export let ARENA_BOTTOM = ARENA_Y + ARENA_PX_H;
/** Top edge of the card HUD (mobile) / bottom of the game (desktop). */
export let HUD_Y = ARENA_BOTTOM;
/** Decorative frame drawn around the field (tiles each side), so the map fills whatever space the screen gives. */
export const FRAME_X = 3;
export const FRAME_Y = 6;

/** Wide screens with a mouse get the landscape layout. */
export function wantsDesktop() {
  return typeof window !== 'undefined' && window.innerWidth >= 900 && window.innerWidth > window.innerHeight * 1.1;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Pick the game size from the window's shape so the battle fills the screen (FIT scaling, no empty bands). */
export function setLayout(desktop: boolean) {
  DESKTOP = desktop;
  const aspect = typeof window !== 'undefined' ? window.innerWidth / Math.max(1, window.innerHeight) : 0.46;
  if (desktop) {
    GAME_H = 1100;
    GAME_W = Math.round(clamp(GAME_H * aspect, 1560, 2000));
    ARENA_X = Math.round((GAME_W - ARENA_PX_W) / 2);
    ARENA_Y = 38;
    ARENA_BOTTOM = ARENA_Y + ARENA_PX_H;
    HUD_Y = ARENA_BOTTOM;
  } else {
    GAME_W = 640;
    GAME_H = Math.round(clamp(GAME_W / aspect, 1350, 1560));
    // top bar 56, then the field; spare height is shared between the frame above/below the field and the HUD
    const hud = 216;
    const spare = GAME_H - 56 - ARENA_PX_H - hud;
    ARENA_X = (GAME_W - ARENA_PX_W) / 2;
    ARENA_Y = 56 + Math.round(spare * 0.5);
    ARENA_BOTTOM = ARENA_Y + ARENA_PX_H;
    HUD_Y = GAME_H - hud;
  }
}

export const sx = (x: number) => ARENA_X + x * TILE;
/** Online PvP: the second player sees the field mirrored top-to-bottom, so their own side is always at the bottom. */
export let ME: 0 | 1 = 0;
export let OPP_NAME = 'Đối thủ AI';
/** 2v2: which of my team's two players I am (0 or 1) */
export let ME_PL = 0;
export function setPerspective(me: 0 | 1, oppName = 'Đối thủ AI', pl = 0) { ME = me; OPP_NAME = oppName; ME_PL = pl; }
/** side as seen by me: 0 = mine (blue), 1 = the opponent's (red) */
export const rel = (side: number) => (side === ME ? 0 : 1);
/** world angle / sprite row / vertical velocity as drawn on screen */
export const angRel = (a: number) => (ME === 1 ? -a : a);
export const faceRel = (f: number) => (ME === 1 ? (((4 - f) % 8) + 8) % 8 : f);
export const vyRel = (vy: number) => (ME === 1 ? -vy : vy);
export const sy = (y: number) => ARENA_Y + (ME === 1 ? ARENA.height - y : y) * TILE;
export const wx = (px: number) => (px - ARENA_X) / TILE;
export const wy = (py: number) => { const y = (py - ARENA_Y) / TILE; return ME === 1 ? ARENA.height - y : y; };
export const inArena = (px: number, py: number) => px >= ARENA_X && px <= ARENA_X + ARENA_PX_W && py >= ARENA_Y && py <= ARENA_BOTTOM;

export const RARITY_COLORS: Record<string, number> = { N: 0x8d8478, R: 0x3f7fd9, SR: 0x9a4fd6, SSR: 0xe0a92c, SP: 0xe0457a };
export const SIDE_COLORS = [0x3d8bff, 0xff4b45];
export const FONT = '"Segoe UI", "Noto Sans", Roboto, Helvetica, Arial, sans-serif';
export const FONT_SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif CJK JP", "Noto Serif", Georgia, serif';
/** Numbers (timer, costs, quỷ hỏa): Oswald (Toàn asked to replace Marcellus, 2026-11-29). */
export const FONT_NUM = 'Oswald, "Arial Narrow", sans-serif';
/** Names and titles: Alegreya ExtraBold (has Vietnamese). */
export const FONT_TITLE = 'Alegreya, Georgia, serif';
