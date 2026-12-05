// Shared data types. Data files only describe cards; logic lives in combat/, skills/, movement/.

export type Rarity = 'N' | 'R' | 'SR' | 'SSR' | 'SP';
export type CardType = 'shikigami' | 'totem' | 'spell';
/** Layers an entity can occupy / a unit can hit. */
export type Layer = 'ground' | 'air' | 'water';
/** How a unit moves. burrow = underground (ignores river, untargetable while moving). */
export type MoveType = 'ground' | 'air' | 'water' | 'burrow' | 'none';
/** What kind of entity a unit is allowed to target. */
export type TargetKind = 'shikigami' | 'totem' | 'tower';
/** How a basic attack resolves. */
export type AttackShape = 'single' | 'splash' | 'cone' | 'self' | 'none';

export interface SkillDef {
  /** id in skills/SkillRegistry */
  id: string;
  params: Record<string, number>;
}

/** Combat stats for Shikigami (Thức thần) and Totem (Đại linh). */
export interface UnitStats {
  hp: number;
  damage: number;
  /** Seconds between two attacks (Tốc đánh). */
  hitSpeed: number;
  /** Seconds before the first attack after locking a target (Chờ đánh lần đầu). */
  firstHitDelay: number;
  /** Attack reach in tiles, measured edge to edge (Tầm đánh). */
  range: number;
  /** Area of an attack in tiles: splash radius / cone length / self radius (Phạm vi đánh). 0 = single target. */
  aoeRadius: number;
  attackShape: AttackShape;
  /** Cone half-angle in degrees (only for cone). */
  coneAngle?: number;
  /** Tiles per second (Tốc chạy). 0 for totems. */
  speed: number;
  /** Aggro / detection radius in tiles. */
  sight: number;
  /** Projectile speed in tiles/s. 0 = instant hit. */
  projectileSpeed: number;
  targets: TargetKind[];
  targetLayers: Layer[];
  movement: MoveType;
  /** Number of units spawned (Số lượng đơn vị). */
  count: number;
  /** Totem only: seconds before it crumbles (Thời gian tồn tại). */
  lifetime?: number;
  /** Seconds between dropping the card and the unit acting (Chờ triệu hồi). */
  deployTime: number;
  /** Collision radius in tiles. */
  radius: number;
  /** Heavier units push lighter ones. */
  mass: number;
  /** Damage multiplier against totems and towers. */
  buildingMul?: number;
}

export interface SpellStats {
  /** id in skills/Spells */
  effect: string;
  damage: number;
  /** Damage applied to towers (Sát thương công trình). */
  towerDamage: number;
  radius: number;
  /** Seconds the effect lasts (Thời gian hiệu lực). 0 = instant. */
  duration: number;
  /** Tiles/s for spells that travel (Tốc độ vật thể). 0 = instant. */
  projectileSpeed: number;
  /** Effect specific numbers (buff %, shield amount, tick interval...). */
  params: Record<string, number>;
}

/** Sprite configuration for one character. Every field is optional; missing sheets fall back to placeholders. */
export interface SpriteSheetRef {
  /** URL of an image (relative to /assets) laid out 4 cols x 8 rows (S, SE, E, NE, N, NW, W, SW). */
  url: string;
  frameWidth: number;
  frameHeight: number;
  cols?: number;
  rows?: number;
  fps?: number;
}
export interface SpriteConfig {
  walk?: SpriteSheetRef;
  idle?: SpriteSheetRef;
  attack?: SpriteSheetRef;
  skill?: SpriteSheetRef;
  death?: SpriteSheetRef;
  /** Draw offset in pixels from the unit's ground position. */
  offsetX?: number;
  offsetY?: number;
  /** Pivot inside a frame, 0..1. */
  pivotX?: number;
  pivotY?: number;
  scale?: number;
}

export interface SpawnEntry {
  /** card id whose unit stats are reused */
  unit: string;
  /** stat multiplier for hp and damage */
  scale: number;
}

export interface CardDef {
  id: string;
  name: string;
  rarity: Rarity;
  type: CardType;
  cost: number;
  /** One line shown on cards. */
  short: string;
  /** Full mechanic description shown in Card Detail. */
  description: string;
  /** Placeholder art color (hex) and glyph. */
  color: number;
  accent: number;
  glyph: string;
  /** Placeholder body shape. */
  shape: 'oni' | 'beast' | 'bird' | 'spirit' | 'monk' | 'lady' | 'giant' | 'totem' | 'spell' | 'snake' | 'fish';
  unit?: UnitStats;
  /** Several different units in one card (e.g. Nhóm Thiên Tà). */
  spawn?: SpawnEntry[];
  spell?: SpellStats;
  skills: SkillDef[];
  sprite?: SpriteConfig;
  /** Hints used by the AI. */
  role: ('tank' | 'dps' | 'ranged' | 'support' | 'swarm' | 'building' | 'air' | 'aoe' | 'damageSpell' | 'buffSpell' | 'controlSpell' | 'shieldSpell' | 'siege')[];
}
