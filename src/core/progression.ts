import type { AppState, DateKey, PondLook } from './types';

export interface Progress {
  xp: number;
  level: number;
  /** XP earned inside the current level, and the size of that level. */
  levelXp: number;
  levelSize: number;
  /** Consecutive days with at least one hobby. Today counts once done; an unfinished today does not break it. */
  streak: number;
  multiplier: number;
  clarity: number;
}

// HOME agent: implement. Pure functions, no DOM, no clock access.
export function getProgress(_state: Readonly<AppState>, _today: DateKey): Progress {
  return { xp: 0, level: 1, levelXp: 0, levelSize: 100, streak: 0, multiplier: 1, clarity: 0.7 };
}

export function getPondLook(p: Progress): PondLook {
  return { level: p.level, clarity: p.clarity, koi: 4, lilyPads: 7, lotus: 0, petals: 0, fireflies: 0 };
}
