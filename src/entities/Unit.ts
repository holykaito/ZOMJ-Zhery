import type { CardDef, UnitStats, Layer } from '../data/types';
import type { Status } from './Status';
import { ACTIVE_CAST } from '../skills/activeCast';

const NO_SKILLS: SkillRuntime[] = [];

export type UnitKind = 'shikigami' | 'totem' | 'tower';
export type UnitState = 'IDLE' | 'MOVE' | 'ATTACK';

export interface SkillRuntime {
  id: string;
  params: Record<string, number>;
  /** free-form per-skill memory */
  mem: Record<string, any>;
}

/**
 * One battlefield entity: a moving Shikigami, a static Totem, or a tower (đền).
 * Pure data + tiny helpers; behaviour lives in combat/, movement/ and skills/.
 */
export class Unit {
  id: number;
  side: 0 | 1;
  kind: UnitKind;
  cardId: string;
  name: string;
  color: number;
  glyph: string;
  level: number;
  stats: UnitStats;
  def?: CardDef;

  x: number;
  y: number;
  /** last finite position, restored if a bad maths step ever produces NaN */
  safeX = 0;
  safeY = 0;
  vx = 0;
  vy = 0;
  hp: number;
  maxHp: number;
  alive = true;

  state: UnitState = 'IDLE';
  target: Unit | null = null;
  forcedTarget: Unit | null = null;
  attackCd = 0;
  /** remaining wind-up before the first hit on the current target */
  windup = -1;
  retargetTimer = 0;
  /** World time when the current target was chosen (target commitment). */
  targetSince = -99;
  deployTimer: number;
  lifetime: number;
  attackCount = 0;
  lastAttackAt = -99;
  lastDamagedBy: Unit | null = null;
  facing = 0;
  moving = false;

  statuses: Status[] = [];
  skills: SkillRuntime[] = [];

  // flags
  invisible = false;
  burrowed = false;
  detect = false;
  /** >0 while in Tục Mệnh spirit form (invulnerable, untargetable) */
  spirit = 0;
  spiritUsed = false;
  linkOwner = 0;
  /** Tiêu Đồ's link can't re-form on this unit before this time (Hoang Xuyên cut it) */
  linkCutUntil = 0;
  /** >0 while lit by Thanh Hằng Đăng's lantern: stealth and forest cover do not protect it. */
  exposed = 0;
  /** Extra attack range (tiles), e.g. water movers inside the river. */
  rangeBonus = 0;
  /** obstacle-avoidance memory: which obstacle we are going around and on which side */
  inForest = false;
  /** Bridge (x) this unit last chose to cross by, for stable routing. */
  bridgeX = -1;
  /** committed to crossing the chosen bridge (pathing hysteresis) */
  crossing = false;
  /** ally this unit escorts when it has nothing in range (Huân) */
  escort = 0;
  /** total damage that has reduced this unit's HP (before death-saves), for Huân's 300% limit */
  damageTaken = 0;
  avoidId = 0;
  avoidSide = 0;
  stuckT = 0;
  stuckX = 0;
  stuckY = 0;

  /** >0 while lying dormant (Khiêu Ca coffin, Hỏa Phụng Hoàng egg): cannot act, revives when it reaches 0. */
  dormant = 0;
  dormantKind: '' | 'coffin' | 'egg' | 'tube' = '';
  /** Quản Hồ tube: seconds without being hit before it pops back out */
  dormantIdle = 0;
  /** never saved from death (Đăng Lung Quỷ blowing itself up) */
  noRevive = false;
  /** Bí Thuật - Ảnh Phân Thân: a shadow copy (fades when lifetime runs out, no death effects) */
  clone = false;
  /** Biến hình (Nguyệt Ma Thố): a little rabbit that can walk but not attack or use skills */
  morphed = false;
  /** morphed into a pine cone (Tiểu Tùng Hoàn) instead of a rabbit */
  morphPine = false;
  /** summoner (Kim Ngư Cơ's goldfish) */
  ownerId = 0;
  groupId = 0;
  quietShield = false;
  /** a short jump (Tiểu Tùng Hoàn): seconds left / total, velocity in tiles per second */
  hopLeft = 0;
  hopDur = 0.4;
  hopVx = 0;
  hopVy = 0;
  /** Hỗn loạn: attacks its own side */
  chaos = false;
  /** Nhất Mục Liên wind shield: when it breaks, knock enemies within this radius back by shieldKnockDist */
  shieldKnock = 0;
  shieldKnockDist = 0;
  dormantMax = 1;
  reviveFrac = 0.33;
  /** skill id whose onRevive runs when the unit wakes */
  dormantSkill = '';
  /** death-save mechanics already used on this unit */
  savedBy = new Set<string>();
  /** Trậm poison feathers stuck in this unit, and when the last one landed */
  poisonStacks = 0;
  poisonAt = -99;
  /** Quỷ Nữ Hồng Diệp maple leaf: until when it sticks, and what its death burst does */
  mapleUntil = 0;
  mapleDmg = 0;
  mapleR = 0;
  mapleSrc = 0;
  /** Bất Tri Hỏa's butterfly form: only a picture, cannot be targeted or hurt until it turns */
  ghost = false;
  /** Câm lặng: cannot cast active skills */
  muted = false;
  private mutedList: SkillRuntime[] | null = null;
  private mutedSrc: SkillRuntime[] | null = null;
  /** morphed into a steamed bun (Diêm Ma) */
  morphBun = false;
  /** in a charge ("xung kích") state: Thực Phát Quỷ's smoke breaks it */
  charging = false;
  /** taunted: forced to attack this unit while the Khiêu khích status lasts */
  taunted = false;
  /** ranged damage taken multiplier (Yên Yên La's smoke) */
  rangedTakenMul = 1;
  /** asleep (Thực Mộng Mô): cannot act until hit */
  asleep = false;
  /** >0 while Bát Nhã has locked this unit's passive skills */
  silenced = 0;

  // towers
  isKing = false;
  activated = true;
  shield = 0;
  shieldTime = 0;

  /** Vô Tận: elite / boss / boss structure marker, free-form tag and the card it was drawn from */
  tier: '' | 'elite' | 'boss' | 'struct' = '';
  tag = '';
  /** summoned free (no card played): never triggers card-play blessings */
  free = false;
  /** id of the card that was played to put this unit on the field (a card can spawn several units) */
  srcCard = '';
  /** World time this unit appeared (Thám hiểm: AI grows stronger with age) */
  bornAt = 0;
  /** Thám hiểm boss kind, set by StageMods */
  boss = '';
  /** Thám hiểm: already got its reincarnation spirit (4-6) */
  reborn = false;

  // computed every frame from statuses
  moveMul = 1;
  atkSpdMul = 1;
  dmgMul = 1;
  takenMul = 1;
  healMul = 1;
  stunned = false;
  rooted = false;

  constructor(init: {
    id: number; side: 0 | 1; kind: UnitKind; cardId: string; name: string; color: number; glyph: string;
    level: number; stats: UnitStats; x: number; y: number; def?: CardDef;
  }) {
    this.id = init.id;
    this.side = init.side;
    this.kind = init.kind;
    this.cardId = init.cardId;
    this.name = init.name;
    this.color = init.color;
    this.glyph = init.glyph;
    this.level = init.level;
    this.stats = init.stats;
    this.def = init.def;
    this.x = init.x;
    this.y = init.y;
    this.hp = init.stats.hp;
    this.maxHp = init.stats.hp;
    this.deployTimer = init.stats.deployTime;
    this.lifetime = init.stats.lifetime ?? Infinity;
    this.facing = init.side === 0 ? 4 : 0; // player units face north, enemy face south
  }

  get radius() {
    return this.stats.radius;
  }
  /** Hoang in astral state shrugs off the opponent's spell cards. */
  get spellImmune() {
    return !!this.skill('astral')?.mem.on;
  }
  get isBuilding() {
    return this.kind !== 'shikigami';
  }
  /** Layer the unit currently occupies. */
  get layer(): Layer {
    return this.stats.movement === 'air' ? 'air' : 'ground';
  }
  get flying() {
    return this.stats.movement === 'air';
  }
  get deploying() {
    return this.deployTimer > 0;
  }
  /** Skills that currently work: none while silenced (Bát Nhã). */
  get active(): SkillRuntime[] {
    if (this.silenced <= 0 && !this.morphed) {
      // Câm lặng: no actively cast skills (passives keep working)
      if (this.muted) { if (!this.mutedList || this.mutedSrc !== this.skills) { this.mutedList = this.skills.filter((s) => !ACTIVE_CAST.has(s.id)); this.mutedSrc = this.skills; } return this.mutedList; }
      return this.skills;
    }
    // Nha Thiên Cẩu's self-cleanse is what removes the lock, so it keeps working
    return this.skills.some((s) => s.id === 'quick_cleanse') ? this.skills.filter((s) => s.id === 'quick_cleanse') : NO_SKILLS;
  }
  hasSkill(id: string) {
    return this.skills.some((s) => s.id === id);
  }
  skill(id: string) {
    return this.skills.find((s) => s.id === id);
  }
}
