import type { AppState, DateKey, PondLook } from './types';

export interface Progress {
  xp: number;
  level: number;
  /** XP earned inside the current level, and the size of that level. */
  levelXp: number;
  levelSize: number;
  /** Days in a row with at least one hobby. Today counts once done; an unfinished today does not break it. */
  streak: number;
  /** Freezes left. Each one saves the streak on one missed day. */
  freezes: number;
  /** Missed days just before today that freezes saved. 0 once a hobby is done today. */
  savedDays: number;
  /** What a hobby completed today earns, as a multiple of XP_PER_HOBBY. */
  multiplier: number;
  clarity: number;
}

export const XP_PER_HOBBY = 10;
const STREAK_BONUS = 0.1;
const STREAK_BONUS_DAYS = 10;

/** A freeze is earned each time the streak reaches a multiple of this. */
export const DAYS_PER_FREEZE = 7;
export const MAX_FREEZES = 2;

const START_CLARITY = 0.7;
const CLARITY_PER_ACTIVE_DAY = 0.15;
const CLARITY_PER_MISSED_DAY = 0.05;

const DAY_MS = 86_400_000;

/** Day count since 1970, computed in UTC so daylight saving never matters. NaN for a malformed key. */
export function dayNumber(key: DateKey): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return NaN;
  return Date.parse(`${key}T00:00:00Z`) / DAY_MS;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** 1.0 on the first day of a streak, 2.0 from the eleventh. */
const multiplierOn = (streakDay: number) =>
  1 + STREAK_BONUS * Math.min(STREAK_BONUS_DAYS, Math.max(0, streakDay - 1));

const sizeOfLevel = (level: number) => 50 + 25 * (level - 1);

export interface ActiveDay {
  /** Days since 1970. */
  day: number;
  /** Days without a hobby since the active day before it. NaN on the first. */
  missed: number;
  /** Days with a hobby in this streak. Days saved by a freeze keep it going but do not count. */
  streak: number;
  /** Freezes left after this day. */
  freezes: number;
  xp: number;
}

/** Missed days use one freeze each. When there are not enough, all are used up and the streak ends anyway. */
function freeze(missed: number, streak: number, freezes: number) {
  return { streak: missed > freezes ? 0 : streak, freezes: Math.max(0, freezes - missed) };
}

/** Every day with at least one hobby up to `today`, oldest first, and what it earned. */
export function activeDays(hobbyLog: AppState['hobbyLog'], today: DateKey): ActiveDay[] {
  const now = dayNumber(today);
  const days: { day: number; done: number }[] = [];
  for (const [key, ids] of Object.entries(hobbyLog)) {
    if (!Array.isArray(ids) || !ids.length) continue;
    const day = dayNumber(key);
    // Also drops NaN. Future entries appear if the PC clock was once wrong.
    if (day <= now) days.push({ day, done: new Set(ids).size });
  }
  days.sort((a, b) => a.day - b.day);

  let streak = 0;
  let freezes = 0;
  let last = NaN;
  return days.map(({ day, done }) => {
    const missed = day - last - 1;
    if (missed > 0) ({ streak, freezes } = freeze(missed, streak, freezes));
    streak++;
    if (streak % DAYS_PER_FREEZE === 0) freezes = Math.min(MAX_FREEZES, freezes + 1);
    last = day;
    return { day, missed, streak, freezes, xp: done * Math.round(XP_PER_HOBBY * multiplierOn(streak)) };
  });
}

export function getProgress(state: Readonly<AppState>, today: DateKey): Progress {
  const now = dayNumber(today);
  const days = activeDays(state.hobbyLog, today);

  let xp = 0;
  let clarity = START_CLARITY;
  for (const day of days) {
    if (day.missed > 0) clarity = clamp01(clarity - day.missed * CLARITY_PER_MISSED_DAY);
    clarity = clamp01(clarity + CLARITY_PER_ACTIVE_DAY);
    xp += day.xp;
  }
  let streak = days.at(-1)?.streak ?? 0;
  let freezes = days.at(-1)?.freezes ?? 0;
  let savedDays = 0;
  const last = days.at(-1)?.day ?? NaN;

  const doneToday = last === now;
  if (days.length && !doneToday) {
    // Today is still open, so only the full days before it count as missed.
    const missed = now - last - 1;
    if (missed > 0) {
      ({ streak, freezes } = freeze(missed, streak, freezes));
      if (streak) savedDays = missed;
      clarity = clamp01(clarity - missed * CLARITY_PER_MISSED_DAY);
    }
  }

  let level = 1;
  let levelXp = xp;
  while (levelXp >= sizeOfLevel(level)) levelXp -= sizeOfLevel(level++);

  return {
    xp,
    level,
    levelXp,
    levelSize: sizeOfLevel(level),
    streak,
    freezes,
    savedDays,
    multiplier: multiplierOn(doneToday ? streak : streak + 1),
    clarity,
  };
}

type Extras = Omit<PondLook, 'level' | 'clarity'>;

const FIRST_POND: Extras = { koi: 4, lilyPads: 9, lotus: 0, petals: 0, fireflies: 0 };

/** What each level adds, starting with level 2. Ends at 12 koi, 16 pads, 6 lotus, full petals and fireflies. */
const GAINS: Partial<Extras>[] = [
  { koi: 1 },
  { lotus: 1 },
  { lilyPads: 1 },
  { petals: 0.25 },
  { koi: 1 },
  { fireflies: 0.25 },
  { lotus: 1 },
  { koi: 1, lilyPads: 1 },
  { lotus: 1, petals: 0.25 },
  { koi: 1, fireflies: 0.25 },
  { lilyPads: 1, lotus: 1 },
  { koi: 1 },
  { lilyPads: 1, petals: 0.25 },
  { koi: 1, lotus: 1 },
  { lilyPads: 1, fireflies: 0.25 },
  { koi: 1, lilyPads: 1 },
  { lotus: 1, petals: 0.25 },
  { koi: 1 },
  { lilyPads: 1, fireflies: 0.25 },
];

function extrasAt(level: number): Extras {
  const extras = { ...FIRST_POND };
  for (const gain of GAINS.slice(0, Math.max(0, level - 1))) {
    for (const key of Object.keys(gain) as (keyof Extras)[]) extras[key] += gain[key]!;
  }
  return extras;
}

export function getPondLook(p: Progress): PondLook {
  return { level: p.level, clarity: p.clarity, ...extrasAt(p.level) };
}

const WORDS: Record<keyof Extras, [first: string, more: string]> = {
  koi: ['a koi', 'another koi'],
  lilyPads: ['a lily pad', 'another lily pad'],
  lotus: ['the first lotus', 'another lotus'],
  petals: ['more petals', 'more petals'],
  fireflies: ['fireflies at night', 'more fireflies'],
};

/** What reaching the level after `level` adds, e.g. "another koi and more petals". Null once the pond is complete. */
export function nextLevelAdds(level: number): string | null {
  const gain = GAINS[level - 1];
  if (!gain) return null;
  const have = extrasAt(level);
  return (Object.keys(gain) as (keyof Extras)[]).map((key) => WORDS[key][have[key] > 0 ? 1 : 0]).join(' and ');
}
