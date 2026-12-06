import { CHEST_ART } from '../assets/chestArt';
// Small inline SVG icons for the DOM screens, in the battle HUD style:
// blue fireball for quỷ hỏa, square-holed tan coin for gold, decorative scroll curls for buttons.

/** Blue fireball (quỷ hỏa). */
export const FIRE = `<svg class="ico fire" viewBox="0 0 40 48" aria-hidden="true"><defs><radialGradient id="zfire" cx=".5" cy=".66" r=".6"><stop offset="0" stop-color="#f2fbff"/><stop offset=".3" stop-color="#8fd6ff"/><stop offset=".65" stop-color="#3f95e6"/><stop offset="1" stop-color="#1c4f9c"/></radialGradient></defs><path d="M20 46a15 15 0 0 1-15-15c0-7 3-11 6-15 0 4 1 6 3 7 0-7 2-13 7-19 1 6 3 9 5 11 1-3 1-6 0-9 5 5 9 12 9 25a15 15 0 0 1-15 15z" fill="url(#zfire)" stroke="#22120f" stroke-width="1.8" stroke-linejoin="round"/><path d="M20 41a9 9 0 0 1-9-9c0-4 2-6 4-8 0 2 1 3 2 4 0-4 2-7 4-10 1 4 3 6 4 8 1-1 1-3 1-4 2 3 3 6 3 10a9 9 0 0 1-9 9z" fill="#e8f8ff" opacity=".55"/></svg>`;

/** Gold coin with a square hole. */
export const COIN = `<svg class="ico coin" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="zcoin" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8e3c6"/><stop offset=".45" stop-color="#e1b486"/><stop offset=".65" stop-color="#b88c5e"/><stop offset="1" stop-color="#ecc89c"/></linearGradient></defs><circle cx="12" cy="12" r="10.5" fill="url(#zcoin)" stroke="#22120f" stroke-width="1.3"/><circle cx="12" cy="12" r="7.5" fill="none" stroke="#8d7051" stroke-width="1"/><rect x="9" y="9" width="6" height="6" fill="#331d1d" stroke="#22120f" stroke-width="1"/></svg>`;

// Chest: wooden box with metal bands; colours per chest kind.
export function CHEST(kind: string, cls = '') {
  const art = CHEST_ART[kind] ?? CHEST_ART.wood;
  return `<img class="ico chest ${cls}" src="${cls.split(' ').includes('open') ? art.open : art.closed}" alt="" draggable="false"/>`;
}

// Menu section icons (24x24, cream fill + ink outline, like the HUD).
const I = (d: string) => `<svg class="ico si" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const S = 'stroke="#22120f" stroke-width="1.2" stroke-linejoin="round"';
export const SEC_ICON: Record<string, string> = {
  // torii gate
  explore: I(`<path d="M2.5 5.5c4 1 15 1 19 0l-.8 2.6H3.3z" fill="#9f3434" ${S}/><rect x="4" y="9.5" width="16" height="2" fill="#9f3434" ${S}/><path d="M6 8.2h2.2V21H6zM15.8 8.2H18V21h-2.2z" fill="#9f3434" ${S}/><rect x="11" y="8.2" width="2" height="1.4" fill="#f2d1b5" ${S}/>`),
  // seal circle with a star (barrier)
  barrier: I(`<circle cx="12" cy="12" r="9.5" fill="#331d1d" ${S}/><circle cx="12" cy="12" r="7.6" fill="none" stroke="#bfe9ff" stroke-width="1.1"/><path d="M12 5.2l2 6.1h-4.1l3.3 2.4-1.2 4.1L12 15.2 10 17.8l-1.2-4.1 3.3-2.4H8z" fill="none" stroke="#bfe9ff" stroke-width="1.1"/><path d="M12 4.6l2.1 4.9 5.2.4-4 3.4 1.2 5.1L12 15.6 7.5 18.4l1.2-5.1-4-3.4 5.2-.4z" fill="#3f95e6" stroke="#22120f" stroke-width=".9"/>`),
  // crossed blades
  pvp: I(`<path d="M4 3l11.5 11.5-1.5 1.5L2.5 4.5V3z" fill="#f2d1b5" ${S}/><path d="M20 3L8.5 14.5l1.5 1.5L21.5 4.5V3z" fill="#e1b486" ${S}/><path d="M6.5 15.5l2 2-3 3-2-2zM17.5 15.5l-2 2 3 3 2-2z" fill="#9f3434" ${S}/><path d="M5.5 13.5l5 5M18.5 13.5l-5 5" stroke="#22120f" stroke-width="1.6" stroke-linecap="round"/>`),
  // pouch
  bag: I(`<path d="M8 7.5h8l3 5.5c1.5 3 0 8-7 8s-8.5-5-7-8z" fill="#8d7051" ${S}/><path d="M8.5 7.5L7 4.2c2-.8 3.4.4 5 .4s3-1.2 5-.4l-1.5 3.3" fill="#e1b486" ${S}/><path d="M7.6 8h8.8" stroke="#9f3434" stroke-width="2"/><circle cx="12" cy="14.5" r="2.4" fill="#e1b486" ${S}/>`),
  // portrait / mask
  profile: I(`<circle cx="12" cy="8.5" r="4.6" fill="#f2d1b5" ${S}/><path d="M3.5 21c.6-5 4-7.6 8.5-7.6s7.9 2.6 8.5 7.6z" fill="#9f3434" ${S}/><path d="M9.6 8.2h1.4M13 8.2h1.4" stroke="#22120f" stroke-width="1.2" stroke-linecap="round"/>`),
  // scroll
  quest: I(`<path d="M6 4h12v14a2.5 2.5 0 0 1-2.5 2.5H5.5A2.5 2.5 0 0 1 3 18v-1.2h3z" fill="#f2d1b5" ${S}/><path d="M18 4a2 2 0 0 1 2 2v1.5h-2" fill="#e1b486" ${S}/><path d="M8.5 8h7M8.5 11h7M8.5 14h5" stroke="#8d7051" stroke-width="1.3" stroke-linecap="round"/><circle cx="16" cy="16.5" r="1.8" fill="#9f3434" ${S}/>`),
  // lantern stall (market)
  market: I(`<path d="M2.5 9L5 4h14l2.5 5z" fill="#9f3434" ${S}/><path d="M2.5 9c0 1.4 1.1 2.3 2.4 2.3S7.3 10.4 7.3 9c0 1.4 1.1 2.3 2.4 2.3S12 10.4 12 9c0 1.4 1.1 2.3 2.4 2.3s2.3-.9 2.3-2.3c0 1.4 1.1 2.3 2.4 2.3S21.5 10.4 21.5 9z" fill="#f2d1b5" ${S}/><path d="M4.5 11.3V20h15v-8.7" fill="#8d7051" ${S}/><rect x="9.5" y="14" width="5" height="6" fill="#331d1d" ${S}/>`),
  // banner with laurel (ranking)
  rank: I(`<path d="M7 3h10v4.5a5 5 0 0 1-10 0z" fill="#e1b486" ${S}/><path d="M7 4.5H4.2c0 3 1.2 4.6 3.3 5M17 4.5h2.8c0 3-1.2 4.6-3.3 5" fill="none" stroke="#22120f" stroke-width="1.2"/><path d="M10.6 12.2h2.8l.5 3.8h-3.8z" fill="#8d7051" ${S}/><rect x="7.5" y="16" width="9" height="4.5" rx="1" fill="#9f3434" ${S}/><path d="M12 4.8l.8 1.7 1.8.2-1.4 1.2.4 1.8-1.6-1-1.6 1 .4-1.8-1.4-1.2 1.8-.2z" fill="#9f3434"/>`),
  // lock
  lock: I(`<path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="#22120f" stroke-width="2.6"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10" fill="none" stroke="#e1b486" stroke-width="1.3"/><rect x="5.5" y="10" width="13" height="10" rx="2" fill="#e1b486" ${S}/><circle cx="12" cy="14.3" r="1.4" fill="#331d1d"/><path d="M12 15v2.4" stroke="#331d1d" stroke-width="1.4"/>`),
};
Object.assign(SEC_ICON, {
  // paper lantern with a purple portal glow (Vô Tận Dạ Hành)
  endless: I(`<rect x="9.5" y="2.5" width="5" height="2.2" fill="#331d1d" ${S}/><ellipse cx="12" cy="12" rx="7" ry="7.6" fill="#8d5bd6" ${S}/><path d="M6.2 9.4h11.6M5.2 12h13.6M6.2 14.6h11.6" stroke="#22120f" stroke-width="1" fill="none"/><circle cx="12" cy="12" r="3" fill="#f2d1b5" ${S}/><rect x="9.5" y="19.4" width="5" height="2.2" fill="#331d1d" ${S}/>`),
  guide: I(`<path d="M5 3.5h11a2 2 0 0 1 2 2V19H7.5A2.5 2.5 0 0 0 5 21.5z" fill="#f2d1b5" ${S}/><path d="M5 21.5A2.5 2.5 0 0 1 7.5 19H18v2.5H7.5" fill="#8d7051" ${S}/><path d="M8.5 7.5h6M8.5 10.5h6" stroke="#8d7051" stroke-width="1.3" stroke-linecap="round"/><circle cx="15.5" cy="15" r="2.6" fill="#9f3434" ${S}/><path d="M15.5 13.8v1.4M15.5 16.2v.1" stroke="#f2d1b5" stroke-width="1.1" stroke-linecap="round"/>`),
  admin: I(`<path d="M12 2.8l8 3v6c0 5-3.4 8.4-8 9.9-4.6-1.5-8-4.9-8-9.9v-6z" fill="#9f3434" ${S}/><path d="M12 5.6l5.4 2v4.2c0 3.5-2.3 5.9-5.4 7-3.1-1.1-5.4-3.5-5.4-7V7.6z" fill="#e1b486" ${S}/><circle cx="12" cy="10.5" r="2" fill="#331d1d"/><path d="M12 12.5v3.2" stroke="#331d1d" stroke-width="1.8" stroke-linecap="round"/>`),
  // straw training dummy with a target (practice)
  test: I(`<circle cx="12" cy="12" r="9.5" fill="#f2d1b5" ${S}/><circle cx="12" cy="12" r="6.4" fill="#9f3434" ${S}/><circle cx="12" cy="12" r="3.3" fill="#f2d1b5" ${S}/><circle cx="12" cy="12" r="1.2" fill="#22120f"/><path d="M17.5 3.5l-5 7.6" stroke="#22120f" stroke-width="1.6"/><path d="M17 2.5l2.8.4.3 2.8-2.1-1.1z" fill="#e1b486" ${S}/>`),
  // fanned cards (deck)
  deck: I(`<rect x="3" y="5" width="10" height="14" rx="1.5" transform="rotate(-14 8 12)" fill="#8d7051" ${S}/><rect x="7" y="4" width="10" height="14" rx="1.5" fill="#e1b486" ${S}/><rect x="11" y="5" width="10" height="14" rx="1.5" transform="rotate(14 16 12)" fill="#f2d1b5" ${S}/><circle cx="16.4" cy="12" r="2.2" fill="#9f3434" transform="rotate(14 16 12)"/>`),
  // book (collection)
  collection: I(`<path d="M4 4.5h7a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H4z" fill="#f2d1b5" ${S}/><path d="M20 4.5h-7a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2h7z" fill="#e1b486" ${S}/><path d="M6.3 8h3.4M6.3 11h3.4M14.3 8h3.4M14.3 11h3.4" stroke="#8d7051" stroke-width="1.2" stroke-linecap="round"/><path d="M3 4.5v15h18v-15" fill="none" stroke="#9f3434" stroke-width="0"/>`),
  // gear (settings)
  settings: I(`<path d="M10.3 2.5h3.4l.5 2.4 1.7.8 2.1-1.3 2.4 2.4-1.3 2.1.8 1.7 2.4.5v3.4l-2.4.5-.8 1.7 1.3 2.1-2.4 2.4-2.1-1.3-1.7.8-.5 2.4h-3.4l-.5-2.4-1.7-.8-2.1 1.3-2.4-2.4 1.3-2.1-.8-1.7-2.4-.5v-3.4l2.4-.5.8-1.7-1.3-2.1 2.4-2.4 2.1 1.3 1.7-.8z" fill="#e1b486" ${S}/><circle cx="12" cy="12" r="3.4" fill="#331d1d" ${S}/>`),
});
