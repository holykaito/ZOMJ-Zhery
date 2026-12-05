/** Timed status effects. Buffs can be devoured; debuffs can be cleansed. */
export type StatusType =
  | 'slow' | 'stun' | 'root' | 'healCut' | 'burn' | 'atkSlow' | 'sleep' | 'vuln' | 'weaken' | 'morph' | 'poison' | 'chaos' | 'mute' | 'taunt' | 'slowMove' // debuffs
  | 'atkUp' | 'hasteAtk' | 'hasteMove' | 'defUp' | 'rangeUp' | 'mend' | 'rangedDef'; // buffs

export const DEBUFFS: StatusType[] = ['slow', 'stun', 'root', 'healCut', 'burn', 'atkSlow', 'sleep', 'vuln', 'weaken', 'morph', 'poison', 'chaos', 'mute', 'taunt', 'slowMove'];

export interface Status {
  type: StatusType;
  /** Same key refreshes instead of stacking (auras use this). */
  key: string;
  remaining: number;
  value: number;
  sourceId: number;
  tick?: number;
  /** extra number for some statuses (Tiên Tri: HP healed per charge) */
  amount?: number;
  /** poison only: when the carrier dies the poison jumps to its allies within this radius (Cổ Độc Sư) */
  spread?: number;
}

export const isDebuff = (s: Status) => DEBUFFS.includes(s.type);
