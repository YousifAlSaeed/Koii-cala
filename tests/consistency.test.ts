import { describe, expect, it } from 'vitest';
import { doneOn, keepDue, levelOf, monthMarks, namedRows, WEEKS, weeksUntil } from '../src/core/consistency';
import { fromKey } from '../src/core/dates';
import type { Hobby } from '../src/core/types';

const hobby = (id: string, createdOn = '2026-01-01', archived = false): Hobby => ({ id, name: id, createdOn, archived });
const state = (hobbies: Hobby[], hobbyLog: Record<string, string[]> = {}) => ({ hobbies, hobbyLog, hobbyDue: {} as Record<string, number> });
const level = (done: number, due: number) => levelOf({ done, due });

describe('consistency', () => {
  it('gives the full color only when everything is done', () => {
    expect([level(0, 0), level(0, 3), level(1, 3), level(2, 3), level(3, 3)]).toEqual([0, 0, 1, 2, 4]);
    expect([level(1, 1), level(1, 2), level(3, 4), level(9, 10), level(1, 10)]).toEqual([4, 2, 3, 3, 1]);
  });

  it('does not change a day when the list changes later', () => {
    const s = state([hobby('a'), hobby('b')], { '2026-12-01': ['a', 'b'] });
    keepDue(s, '2026-12-01');
    s.hobbies.push(hobby('c', '2026-12-01'));
    expect(levelOf(doneOn(s, '2026-12-01'))).toBe(4);
    s.hobbies[0].archived = true;
    expect(doneOn(s, '2026-12-01')).toEqual({ done: 2, due: 2 });
  });

  it('follows the list while the day is still going', () => {
    const day = '2026-12-26';
    const s = state([hobby('a'), hobby('b')], { [day]: ['a'] });
    keepDue(s, day);
    expect(doneOn(s, day)).toEqual({ done: 1, due: 2 });
    s.hobbies.push(hobby('c', day));
    keepDue(s, day);
    expect(doneOn(s, day)).toEqual({ done: 1, due: 3 });
    // Removing what was not done leaves only what was. Removing what was done does not take it back.
    s.hobbies[1].archived = s.hobbies[2].archived = true;
    keepDue(s, day);
    expect(levelOf(doneOn(s, day))).toBe(4);
    s.hobbies[0].archived = true;
    keepDue(s, day);
    expect(doneOn(s, day)).toEqual({ done: 1, due: 1 });
    delete s.hobbyLog[day];
    keepDue(s, day);
    expect(s.hobbyDue).toEqual({});
  });

  it('guesses for days from before the number was kept', () => {
    const s = state([hobby('a'), hobby('new', '2026-12-20'), hobby('gone', '2026-01-01', true)], { '2026-12-10': ['a'], '2026-12-11': ['a', 'gone'], '2026-12-21': ['a'] });
    expect([doneOn(s, '2026-12-10'), doneOn(s, '2026-12-11'), doneOn(s, '2026-12-21')].map(levelOf)).toEqual([4, 4, 2]);
  });

  it('ends with the week of today, and starts a year before it', () => {
    for (const start of [0, 1, 6] as const) {
      const weeks = weeksUntil('2026-12-26', start);
      expect(weeks).toHaveLength(WEEKS);
      expect(weeks.every((day) => fromKey(day).getDay() === start)).toBe(true);
      expect(weeks.at(-1)! <= '2026-12-26').toBe(true);
      expect(weeks[0] <= '2025-12-27').toBe(true);
    }
  });

  it('names every month once, with room between the names', () => {
    for (const day of ['2026-12-26', '2027-01-02', '2027-02-10', '2028-02-29']) {
      const marks = monthMarks(weeksUntil(day, 1));
      expect(marks.length).toBeGreaterThanOrEqual(11);
      marks.slice(1).forEach((m, i) => expect(m.week - marks[i].week).toBeGreaterThan(2));
      expect(new Set(marks.map((m) => m.day.slice(0, 7))).size).toBe(marks.length);
    }
  });

  it('names Monday, Wednesday and Friday wherever the week starts', () => {
    expect(namedRows('2026-12-20').map((r) => r.row)).toEqual([1, 3, 5]);
    expect(namedRows('2026-12-21').map((r) => r.row)).toEqual([0, 2, 4]);
  });
});
