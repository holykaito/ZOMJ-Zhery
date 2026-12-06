/** Events produced by the simulation and consumed by the renderer (and tests). */
export type FxKind =
  | 'ring' | 'cone' | 'lightning' | 'wave' | 'flame' | 'petrify' | 'explode' | 'orb' | 'flag'
  | 'heal' | 'cleanse' | 'steal' | 'elixir' | 'spellcast' | 'knock' | 'swallow' | 'link' | 'reveal' | 'emerge' | 'spirit'
  | 'skybolt' | 'updraft' | 'sakura' | 'sonic' | 'slash' | 'gust' | 'suck'
  | 'petals' | 'featherfall' | 'shieldpulse' | 'swarmheal' | 'curse' | 'splash' | 'charge' | 'revive' | 'dash' | 'featherburst' | 'claws' | 'puppet' | 'birdbloom' | 'sleepwave' | 'maplestorm' | 'tide' | 'thunderstorm' | 'thunderbolt' | 'spin' | 'foxfire' | 'shieldpop'
  | 'shadowclone' | 'arrowrain' | 'starseal' | 'phoenix' | 'purify' | 'redsigil' | 'divinebeam' | 'soulblast' | 'meteorblast' | 'sonicpush'
  | 'thunderclaw' | 'pierce' | 'moonmorph' | 'healwave' | 'blackclaw' | 'breeze' | 'snowburst' | 'glow' | 'notes' | 'roar' | 'dice' | 'mothswarm' | 'purplepour' | 'mourningflag' | 'meteorfall' | 'talismanburst' | 'fanspin';

export type BattleEvent =
  | { type: 'damage'; id: number; amount: number; x: number; y: number }
  | { type: 'heal'; id: number; amount: number; x: number; y: number }
  | { type: 'death'; id: number; x: number; y: number; kind: string; side: number; color: number; flying: boolean; gone?: boolean }
  | { type: 'spawn'; id: number }
  | { type: 'attack'; id: number; targetId: number }
  | { type: 'fx'; fx: FxKind; x: number; y: number; r?: number; angle?: number; spread?: number; x2?: number; y2?: number; side?: number; color?: number; delay?: number }
  | { type: 'tower'; side: number; king: boolean }
  | { type: 'card'; side: number; cardId: string; x: number; y: number }
  | { type: 'note'; text: string; big?: boolean };
