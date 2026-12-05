// Skills the unit casts on purpose (timers, pulses, summons). "Câm lặng" (mute) switches these off;
// passive auras, on-hit effects and death effects keep working.
export const ACTIVE_CAST = new Set([
  'ally_shield', 'bamboo_grove', 'bird_bloom', 'cleanse_aura', 'heal_pulse', 'heal_share', 'heal_wave', 'maple_pulse', 'note_heal',
  'petal_bloom', 'petrify_pulse', 'summon_pups', 'wave', 'wind_shield', 'goldfish', 'flag_zone', 'moon_orbs', 'morph_shot', 'blood_heal',
  'rain_dance', 'fox_zone',
]);
