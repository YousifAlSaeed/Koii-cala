import { describe, expect, it } from 'vitest';
import { goalAt, markGoal, MAX_GOAL_TEXT, writeGoal } from '../src/core/goals';
import type { Goal } from '../src/core/types';

const start = () => {
  const s = { goals: [] as Goal[] };
  let n = 0;
  const write = (place: number, text: string, day = '2026-12-27') => writeGoal(s, place, text, day, () => `g${n++}`);
  return { s, write };
};

describe('goals', () => {
  it('are written, changed and taken away in their own place', () => {
    const { s, write } = start();
    write(0, '  Run a   half marathon\n');
    write(2, 'Learn Japanese');
    expect(goalAt(s, 0, '2026-12-27')?.text).toBe('Run a half marathon');
    expect(goalAt(s, 1, '2026-12-27')).toBeUndefined();
    write(0, 'Run a marathon');
    expect(s.goals.map((g) => g.id)).toEqual(['g0', 'g1']);
    write(0, '  ');
    expect(s.goals.map((g) => g.text)).toEqual(['Learn Japanese']);
    expect(goalAt(s, 2, '2026-12-27')?.text).toBe('Learn Japanese');
    write(1, 'x'.repeat(500));
    expect(goalAt(s, 1, '2026-12-27')?.text).toHaveLength(MAX_GOAL_TEXT);
  });

  it('can be marked as done, and back', () => {
    const { s, write } = start();
    write(1, 'Read more');
    markGoal(s, 1, true, '2026-12-28');
    expect(goalAt(s, 1, '2026-12-28')?.doneOn).toBe('2026-12-28');
    write(1, 'Read 20 books');
    expect(goalAt(s, 1, '2026-12-28')?.doneOn).toBe('2026-12-28');
    markGoal(s, 1, false, '2026-12-28');
    expect(goalAt(s, 1, '2026-12-28')).not.toHaveProperty('doneOn');
    markGoal(s, 0, true, '2026-12-28');
    expect(s.goals).toHaveLength(1);
  });

  it('make room in the new year once reached, and are kept', () => {
    const { s, write } = start();
    write(0, 'Reached');
    write(1, 'Not yet');
    markGoal(s, 0, true, '2026-12-31');
    expect(goalAt(s, 0, '2027-01-01')).toBeUndefined();
    expect(goalAt(s, 1, '2027-01-01')?.text).toBe('Not yet');
    write(0, 'A new one', '2027-01-01');
    write(0, '', '2027-01-02');
    expect(s.goals.map((g) => g.text)).toEqual(['Reached', 'Not yet']);
  });
});
