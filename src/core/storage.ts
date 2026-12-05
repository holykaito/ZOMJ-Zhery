// Local persistence (localStorage). Everything degrades gracefully if storage is unavailable.
import { CARDS } from '../data/cards';
import { REWARDS, STARTER, START_CHESTS, CHEST_KINDS, LEVELS, startLevel, type ChestKind, type Difficulty } from '../data/config';

export interface CardProgress {
  level: number;
  copies: number;
  /** unlocked (owned). Locked cards still keep a record so copies can be granted later. */
  owned: boolean;
}
export interface Settings {
  difficulty: Difficulty;
  /** Thử nghiệm: preset deck index the AI uses, -1 = random */
  testOpp?: number;
  /** Thử nghiệm: free test deck (any card, owned or not) and the levels both sides play at */
  testDeck?: string[];
  testLevel?: number;
  /** Thử nghiệm: level of each card in the test deck (card id -> level) */
  testLevels?: Record<string, number>;
  testAiLevel?: number;
  showDamageNumbers: boolean;
  reducedEffects: boolean;
}
export interface SaveData {
  version: 1;
  gold: number;
  collection: Record<string, CardProgress>;
  decks: { name: string; cards: string[] }[];
  activeDeck: number;
  settings: Settings;
  stats: { wins: number; losses: number; draws: number; cardUses: Record<string, number>; chestsOpened: number; /** matches in which each card was played / won (since 2026-11-30) */ cardGames?: Record<string, number>; cardWins?: Record<string, number> };
  /** chests in the bag, by kind */
  chests: Record<ChestKind, number>;
  /** player level xp (core/player.ts); missing in older saves */
  player?: { xp: number };
  /** Cá nhân: avatar (small jpeg data URL) and up to 3 favourite cards */
  profile?: { avatar?: string; favs?: string[] };
  /** first-match tutorial finished or skipped */
  tutorialDone?: boolean;
}

const KEY = 'zomj-combat-save-v1';

const starterSet = () => new Set(STARTER.cards);
const emptyChests = () => Object.fromEntries(CHEST_KINDS.map((k) => [k, 0])) as Record<ChestKind, number>;

function fresh(): SaveData {
  const own = starterSet();
  return {
    version: 1,
    gold: REWARDS.startGold,
    collection: Object.fromEntries(CARDS.map((c) => [c.id, { level: startLevel(c.rarity), copies: own.has(c.id) ? REWARDS.startCopies : 0, owned: own.has(c.id) }])),
    decks: [1, 2, 3, 4, 5].map((n) => ({ name: `Bộ ${n}`, cards: STARTER.deck.slice() })),
    activeDeck: 0,
    settings: { difficulty: 'normal', showDamageNumbers: true, reducedEffects: false },
    stats: { wins: 0, losses: 0, draws: 0, cardUses: {}, chestsOpened: 0 },
    chests: { ...emptyChests(), ...START_CHESTS },
  };
}

let cache: SaveData | null = null;

export function load(): SaveData {
  if (cache) return cache;
  let data = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const legacy = !!parsed.collection && Object.values(parsed.collection).some((p) => (p as Partial<CardProgress>).owned === undefined);
      data = {
        ...data, ...parsed,
        settings: { ...data.settings, ...(parsed.settings ?? {}) },
        stats: { ...data.stats, ...(parsed.stats ?? {}) },
        chests: { ...emptyChests(), ...(parsed.chests ?? (legacy ? START_CHESTS : {})) },
      };
      // Saves from before card unlocking: keep levels, own only the starter cards plus whatever is in the decks.
      if (legacy) {
        const own = starterSet();
        for (const dk of data.decks) for (const id of dk.cards) own.add(id);
        for (const [id, p] of Object.entries(data.collection)) p.owned = own.has(id);
      }
      // Add any cards introduced after the save was made, drop removed ones from decks.
      for (const c of CARDS) data.collection[c.id] ??= { level: startLevel(c.rarity), copies: 0, owned: starterSet().has(c.id) };
      // levels now start by rarity: lift older saves to at least the starting level, keep any upgrades made
      for (const c of CARDS) {
        const p = data.collection[c.id];
        p.level = Math.min(LEVELS.max, Math.max(p.level, startLevel(c.rarity)));
      }
      const valid = new Set(CARDS.map((c) => c.id));
      data.decks = data.decks.map((d) => {
        const cards = d.cards.filter((id) => valid.has(id));
        return cards.length === 10 ? d : { name: d.name, cards: STARTER.deck.slice() };
      });
      // 5 deck slots (Toàn 2026-11-29), older saves had 3
      while (data.decks.length < 5) data.decks.push({ name: `Bộ ${data.decks.length + 1}`, cards: STARTER.deck.slice() });
    }
  } catch {
    /* storage blocked or corrupted: start fresh */
  }
  cache = data;
  return data;
}

/** Called after every local save so the cloud layer can queue an upload (set by core/cloud.ts). */
let onSaved: (() => void) | null = null;
export const setSaveHook = (fn: () => void) => { onSaved = fn; };

export function save() {
  if (!cache) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* ignore */
  }
  onSaved?.();
}

/** Replace the local save with data pulled from the cloud (normalised by load()); does not trigger an upload. */
export function importSave(data: unknown) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* ignore */ }
  cache = null;
  load();
}

/** Nothing worth keeping yet: a fresh install, safe to overwrite with a cloud save. */
export function isPristine(): boolean {
  const d = load() as SaveData & { progress?: { explore?: { stars?: Record<string, number> } } };
  const stars = Object.keys(d.progress?.explore?.stars ?? {}).length;
  const upgraded = CARDS.some((c) => d.collection[c.id].level > startLevel(c.rarity));
  return d.stats.wins + d.stats.losses + d.stats.draws === 0 && d.stats.chestsOpened === 0 && stars === 0 && !upgraded;
}

export function resetSave() {
  cache = fresh();
  save();
}

/** Sign-out: back to a clean local save without queuing an upload. */
export function clearLocalSave() {
  cache = fresh();
  try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* ignore */ }
}

export const activeDeck = () => {
  const d = load();
  return d.decks[d.activeDeck] ?? d.decks[0];
};

export const levelsMap = (): Record<string, number> =>
  Object.fromEntries(Object.entries(load().collection).map(([id, p]) => [id, p.level]));

export const owns = (id: string) => !!load().collection[id]?.owned;
