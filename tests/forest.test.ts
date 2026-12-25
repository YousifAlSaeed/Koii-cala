import { describe, expect, it } from 'vitest';
import { addDays } from '../src/core/dates';
import { FULL_BLOOM, FULL_GREEN, FULL_WOOD, getTree, treeSays } from '../src/core/forest';

const TODAY = '2026-04-10';
const tree = (hobbyLog: Record<string, string[]>, today = TODAY) => getTree({ hobbyLog }, today);

/** The same hobbies on each of the last `days` days, today included. */
function daily(days: number, ids = ['a']) {
  const log: Record<string, string[]> = {};
  for (let i = 0; i < days; i++) log[addDays(TODAY, -i)] = ids;
  return log;
}

describe('the tree', () => {
  it('starts as bare ground', () => {
    expect(tree({})).toEqual({ step: 0, have: 0, need: 10, earnedToday: 0, grewToday: false });
  });

  it('is full grown after 30 days in a row, even with one hobby a day', () => {
    for (const day of [1, 10, 11, FULL_WOOD]) expect(tree(daily(day)).step).toBe(day);
  });

  it('is green on day 65 and in full bloom on day 100 with two hobbies a day', () => {
    const two = ['a', 'b'];
    expect(tree(daily(FULL_GREEN, two)).step).toBe(FULL_GREEN);
    expect(tree(daily(FULL_BLOOM, two))).toMatchObject({ step: FULL_BLOOM, grewToday: true });
    expect(tree(daily(200, two)).step).toBe(FULL_BLOOM);
  });

  it('does not keep up when someone comes daily but earns little XP', () => {
    // 20 XP a day against 30 for a leaf: every second day.
    expect(tree(daily(FULL_WOOD + 1))).toEqual({ step: FULL_WOOD, have: 20, need: 30, earnedToday: 20, grewToday: false });
    expect(tree(daily(FULL_WOOD + 2)).step).toBe(FULL_WOOD + 1);
  });

  it('grows one step on a big day and does not save up the rest', () => {
    expect(tree(daily(1, ['a', 'b', 'c', 'd', 'e']))).toEqual({ step: 1, have: 0, need: 10, earnedToday: 50, grewToday: true });
  });

  it('pauses on missed days, never shrinks, and grows slower once the streak is lost', () => {
    const log: Record<string, string[]> = {};
    for (let i = 25; i >= 6; i--) log[addDays(TODAY, -i)] = ['a'];
    expect(tree(log).step).toBe(20);
    log[TODAY] = ['a'];
    expect(tree(log)).toEqual({ step: 20, have: 10, need: 20, earnedToday: 10, grewToday: false });
  });

  it('takes the step back when today is unticked, and lets it grow again tomorrow', () => {
    expect(tree(daily(3))).toMatchObject({ step: 3, grewToday: true });
    const { [TODAY]: _, ...before } = daily(3);
    expect(tree(before)).toMatchObject({ step: 2, grewToday: false });
    expect(tree(daily(3), addDays(TODAY, 1))).toMatchObject({ step: 3, grewToday: false });
  });

  it('says what is left and what comes next', () => {
    const at = (step: number, have: number, need: number, grewToday = false) => treeSays({ step, have, need, earnedToday: 0, grewToday });
    expect(treeSays(tree({}))).toBe('10 XP until a sprout');
    expect(at(30, 18, 30)).toBe('12 XP until the first leaf');
    expect(at(65, 0, 40, true)).toBe('the first sakura leaf tomorrow');
    expect(at(100, 0, 40)).toBe('in full bloom');
  });
});
