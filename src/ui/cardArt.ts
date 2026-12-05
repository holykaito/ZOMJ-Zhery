import { makeCardArt } from '../animation/PlaceholderArt';
import { getCard } from '../data/cards';
import { PORTRAITS } from '../assets/portraits';

const cache = new Map<string, string>(Object.entries(PORTRAITS));

/** Use a portrait cut from a real sprite sheet instead of the placeholder. */
export function setCardArtOverride(id: string, dataUrl: string) {
  if (PORTRAITS[id]) return; // hand-drawn portraits win over sprite crops
  cache.set(id, dataUrl);
}
/** Data URL of a card's placeholder portrait, for DOM screens. */
export function cardArtUrl(id: string): string {
  let u = cache.get(id);
  if (!u) {
    u = makeCardArt(getCard(id), 128).toDataURL();
    cache.set(id, u);
  }
  return u;
}

const keep: HTMLImageElement[] = [];
/** Decode every card portrait and chest picture in the background, a few at a time, so screens that show them do not pop in late. */
export function preloadArt(extra: string[] = []) {
  const urls = [...new Set([...Object.values(PORTRAITS), ...extra])];
  let i = 0;
  const step = () => {
    for (let n = 0; n < 6 && i < urls.length; n++, i++) {
      const im = new Image();
      im.decoding = 'async';
      im.src = urls[i];
      keep.push(im);
      void im.decode?.().catch(() => {});
    }
    if (i < urls.length) setTimeout(step, 30);
  };
  step();
}
