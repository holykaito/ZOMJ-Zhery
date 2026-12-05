// Toàn's chest art (art-src/chests/Ruong.png, sliced to 256px WebP): closed for items, open when a chest is opened.
import wood_closed from './chests/wood_closed.webp';
import wood_open from './chests/wood_open.webp';
import bronze_closed from './chests/bronze_closed.webp';
import bronze_open from './chests/bronze_open.webp';
import silver_closed from './chests/silver_closed.webp';
import silver_open from './chests/silver_open.webp';
import gold_closed from './chests/gold_closed.webp';
import gold_open from './chests/gold_open.webp';
import diamond_closed from './chests/diamond_closed.webp';
import diamond_open from './chests/diamond_open.webp';

export const CHEST_ART: Record<string, { closed: string; open: string }> = {
  wood: { closed: wood_closed, open: wood_open },
  bronze: { closed: bronze_closed, open: bronze_open },
  silver: { closed: silver_closed, open: silver_open },
  gold: { closed: gold_closed, open: gold_open },
  diamond: { closed: diamond_closed, open: diamond_open },
};
