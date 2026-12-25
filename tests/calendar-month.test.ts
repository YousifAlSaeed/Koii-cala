import { describe, expect, it } from 'vitest';
import { addMonths, monthGrid, moveDay, weekOffset } from '../src/calendar/month';

describe('monthGrid', () => {
  it('is always 42 consecutive days starting on the chosen weekday and holding the whole month', () => {
    for (const weekStart of [0, 1, 6]) {
      for (let y = 2024; y <= 2028; y++) {
        for (let m = 1; m <= 12; m++) {
          const month = `${y}-${String(m).padStart(2, '0')}`;
          const grid = monthGrid(`${month}-15`, weekStart);
          expect(new Set(grid).size).toBe(42);
          expect([...grid].sort()).toEqual(grid);
          expect(weekOffset(grid[0], weekStart)).toBe(0);
          expect(grid.indexOf(`${month}-01`)).toBeLessThan(7);
          expect(grid.filter((d) => d.startsWith(month)).length).toBe(new Date(y, m, 0).getDate());
        }
      }
    }
  });

  it('starts December 2026 on the right day for each week start', () => {
    expect([0, 1, 6].map((w) => monthGrid('2026-12-25', w)[0])).toEqual(['2026-11-29', '2026-11-30', '2026-11-28']);
  });
});

describe('addMonths', () => {
  it('keeps the day, or uses the last day of a shorter month', () => {
    expect(addMonths('2026-12-25', 1)).toBe('2027-01-25');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2028-02-29', 12)).toBe('2029-02-28');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonths('2026-03-31', -13)).toBe('2025-02-28');
  });
});

describe('moveDay', () => {
  it('follows the keyboard', () => {
    const from = (key: string, weekStart = 0) => moveDay('2026-12-31', key, weekStart);
    expect(from('ArrowRight')).toBe('2027-01-01');
    expect(from('ArrowUp')).toBe('2026-12-24');
    expect(from('Home')).toBe('2026-12-27');
    expect(from('Home', 1)).toBe('2026-12-28');
    expect(from('End', 6)).toBe('2027-01-01');
    expect(from('PageDown')).toBe('2027-01-31');
    expect(from('a')).toBeNull();
  });
});
