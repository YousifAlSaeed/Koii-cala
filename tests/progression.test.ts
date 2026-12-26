import { describe, expect, it } from 'vitest';
import { addDays } from '../src/core/dates';
import { getPondLook, getProgress, nextLevelAdds } from '../src/core/progression';
import type { AppState } from '../src/core/types';

const TODAY = '2026-04-10';
const progress = (hobbyLog: Record<string, string[]>, today = TODAY) =>
  getProgress({ hobbies: [], hobbyLog } as unknown as AppState, today);

/** One hobby on each day from `from` to `to` days ago, inclusive. */
function run(from: number, to: number, ids = ['a']) {
  const log: Record<string, string[]> = {};
  for (let i = from; i >= to; i--) log[addDays(TODAY, -i)] = ids;
  return log;
}

describe('XP and streaks', () => {
  it('starts a new user at level 1 with a pleasant pond', () => {
    expect(progress({})).toEqual({
      xp: 0, level: 1, levelXp: 0, levelSize: 50, streak: 0, freezes: 0, savedDays: 0, multiplier: 1, clarity: 0.7,
    });
  });

  it('gives 10 XP per hobby on the first day', () => {
    expect(progress({ [TODAY]: ['a', 'b', 'c'] })).toMatchObject({ xp: 30, streak: 1, multiplier: 1 });
  });

  it('grows the multiplier from 1 to 2 and then holds it', () => {
    expect(progress(run(1, 0)).xp).toBe(10 + 11);
    expect(progress(run(10, 0))).toMatchObject({ streak: 11, multiplier: 2, xp: 165 });
    expect(progress(run(20, 0))).toMatchObject({ streak: 21, multiplier: 2, xp: 165 + 200 });
  });

  it('does not break the streak while today is unfinished, and shows what today would earn', () => {
    const before = progress(run(3, 1));
    expect(before.streak).toBe(3);
    expect(before.multiplier).toBeCloseTo(1.3);
    const after = progress(run(3, 0));
    expect(after.xp - before.xp).toBe(13);
    expect(after.multiplier).toBeCloseTo(1.3);
  });

  it('resets streak and multiplier after a missed day but keeps XP', () => {
    const p = progress(run(7, 2));
    expect(p).toMatchObject({ streak: 0, multiplier: 1, xp: 10 + 11 + 12 + 13 + 14 + 15 });
    expect(progress({ ...run(7, 2), [TODAY]: ['a'] })).toMatchObject({ streak: 1, xp: p.xp + 10 });
  });

  it('never lowers XP or level as idle days pass', () => {
    const log = run(5, 0, ['a', 'b']);
    const now = progress(log);
    for (const days of [1, 2, 30, 1000]) {
      expect(progress(log, addDays(TODAY, days))).toMatchObject({ xp: now.xp, level: now.level, levelXp: now.levelXp });
    }
  });

  it('undoes exactly when a hobby is unticked', () => {
    const base = run(4, 1);
    expect(progress({ ...base, [TODAY]: [] })).toEqual(progress(base));
  });

  it('ignores future, empty, malformed and duplicate entries', () => {
    const messy = { ...run(2, 0), '2026-04-05': [], '2031-01-01': ['a'], nonsense: ['a'], '2026-99-99': ['a'] };
    expect(progress(messy)).toEqual(progress(run(2, 0)));
    expect(progress({ [TODAY]: ['a', 'a'] }).xp).toBe(10);
    expect(progress({ [TODAY]: null as unknown as string[] }).xp).toBe(0);
  });

  it('does not depend on log order', () => {
    const log = run(6, 0);
    expect(progress(Object.fromEntries(Object.entries(log).reverse()))).toEqual(progress(log));
  });

  it('counts consecutive days across leap days, year ends and clock changes', () => {
    expect(progress({ '2028-02-28': ['a'], '2028-02-29': ['a'], '2028-03-01': ['a'] }, '2028-03-01').streak).toBe(3);
    expect(progress({ '2026-12-31': ['a'], '2027-01-01': ['a'] }, '2027-01-01').streak).toBe(2);
    expect(progress(run(30, 0)).streak).toBe(31);
  });

  it('is quick over twenty years of logs', () => {
    const log = run(7300, 0, ['a', 'b', 'c', 'd']);
    const start = performance.now();
    const p = progress(log);
    expect(performance.now() - start).toBeLessThan(200);
    expect(p.streak).toBe(7301);
  });

  it('levels up exactly at the boundary', () => {
    expect(progress({ [TODAY]: ['a', 'b', 'c', 'd'] })).toMatchObject({ level: 1, levelXp: 40 });
    expect(progress({ [TODAY]: ['a', 'b', 'c', 'd', 'e'] })).toMatchObject({ level: 2, levelXp: 0, levelSize: 75 });
  });
});

describe('streak freezes', () => {
  it('earns one every 7 days in a row, and holds 2 at most', () => {
    const held = (days: number) => progress(run(days - 1, 0)).freezes;
    expect([6, 7, 13, 14, 21, 70].map(held)).toEqual([0, 1, 1, 2, 2, 2]);
  });

  it('uses one for a missed day and keeps the streak and its XP', () => {
    const log = run(8, 2);
    expect(progress(log)).toMatchObject({ streak: 7, freezes: 0, savedDays: 1 });
    expect(progress(log).multiplier).toBeCloseTo(1.7);
    const back = progress({ ...log, [TODAY]: ['a'] });
    expect(back).toMatchObject({ streak: 8, freezes: 0, savedDays: 0 });
    expect(back.xp - progress(log).xp).toBe(17);
  });

  it('is not used up by the unfinished today', () => {
    expect(progress(run(7, 1))).toMatchObject({ streak: 7, freezes: 1, savedDays: 0 });
  });

  it('covers two missed days with two freezes, but not three', () => {
    expect(progress(run(16, 3))).toMatchObject({ streak: 14, freezes: 0, savedDays: 2 });
    expect(progress(run(17, 4))).toMatchObject({ streak: 0, freezes: 0, savedDays: 0, multiplier: 1 });
    expect(progress({ ...run(17, 4), [TODAY]: ['a'] })).toMatchObject({ streak: 1, freezes: 0 });
  });

  it('can be earned again after it was used', () => {
    // 7 days, one missed, then 7 more: the 14th day in the streak earns the next one.
    expect(progress({ ...run(14, 8), ...run(6, 0) })).toMatchObject({ streak: 14, freezes: 1 });
  });
});

describe('clarity', () => {
  it('does not fade for the unfinished today, then fades slowly to murky', () => {
    const log = run(5, 0);
    const at = (days: number) => progress(log, addDays(TODAY, days)).clarity;
    expect(at(0)).toBe(1);
    expect(at(1)).toBe(1);
    expect(at(2)).toBeCloseTo(0.95);
    expect(at(8)).toBeCloseTo(0.65);
    expect(at(400)).toBe(0);
  });

  it('clears again after a few consistent days', () => {
    const neglected = run(100, 90);
    expect(progress({ ...neglected, ...run(0, 0) }).clarity).toBeCloseTo(0.15);
    expect(progress({ ...neglected, ...run(4, 0) }).clarity).toBeCloseTo(0.75);
    expect(progress({ ...neglected, ...run(6, 0) }).clarity).toBe(1);
  });
});

describe('pond look', () => {
  const look = (level: number) => getPondLook({ ...progress({}), level });

  it('matches the sketch at level 1', () => {
    expect(look(1)).toEqual({ level: 1, clarity: 0.7, koi: 4, lilyPads: 9, lotus: 0, petals: 0, fireflies: 0 });
  });

  it('adds something at every level up to 20, never removes, then stays complete', () => {
    for (let level = 1; level < 20; level++) {
      const [a, b] = [look(level), look(level + 1)];
      const keys = ['koi', 'lilyPads', 'lotus', 'petals', 'fireflies'] as const;
      expect(keys.every((k) => b[k] >= a[k])).toBe(true);
      expect(keys.some((k) => b[k] > a[k])).toBe(true);
      expect(nextLevelAdds(level)).toBeTruthy();
    }
    const full = { koi: 12, lilyPads: 16, lotus: 6, petals: 1, fireflies: 1 };
    expect(look(20)).toMatchObject(full);
    expect(look(500)).toMatchObject(full);
  });

  it('describes the next level in plain words', () => {
    expect(nextLevelAdds(1)).toBe('another koi');
    expect(nextLevelAdds(2)).toBe('the first lotus');
    expect(nextLevelAdds(9)).toBe('another lotus and more petals');
    expect(nextLevelAdds(20)).toBeNull();
  });
});
