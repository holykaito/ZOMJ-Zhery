export type ZoneKind = 'flag' | 'tornado' | 'purgatory' | 'rebirth' | 'buff' | 'root' | 'bloom' | 'hellring' | 'eye' | 'peacock' | 'butterfly' | 'timer' | 'tide' | 'holy' | 'power' | 'wave' | 'arrowfield' | 'foxbloom' | 'carpmist' | 'smokeveil' | 'rainfield';

/** Ground area with periodic ticks (spells, flags, tornadoes). */
export interface Zone {
  id: number;
  kind: ZoneKind;
  side: 0 | 1;
  x: number;
  y: number;
  r: number;
  remaining: number;
  duration: number;
  tickEvery: number;
  tickTimer: number;
  color: number;
  sourceId: number;
  params: Record<string, number>;
  onTick?: (z: Zone, dt: number) => void;
  /** Runs every frame (pulling, following...) */
  onUpdate?: (z: Zone, dt: number) => void;
}
