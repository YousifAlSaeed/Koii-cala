import { describe, expect, it } from 'vitest';
import { averageSleep, clampSleep, sleepGap, sleepText, weekOf } from '../src/core/sleep';

describe('sleep', () => {
  it('finds the week around a day, from Sunday or from Monday', () => {
    // 2026-12-25 is a Friday.
    const sunday = weekOf('2026-12-25', 0);
    expect(sunday).toHaveLength(7);
    expect([sunday[0], sunday[6]]).toEqual(['2026-12-20', '2026-12-26']);
    const monday = weekOf('2026-12-25', 1);
    expect([monday[0], monday[6]]).toEqual(['2026-12-21', '2026-12-27']);
  });

  it('puts a Sunday at the start or the end of the week', () => {
    expect(weekOf('2027-01-03', 0)[0]).toBe('2027-01-03');
    expect(weekOf('2027-01-03', 1)[6]).toBe('2027-01-03');
  });

  it('keeps hours to the half hour, from 0 to 12', () => {
    expect([7.3, -2, 15, NaN].map(clampSleep)).toEqual([7.5, 0, 12, 0]);
  });

  it('averages only the days that were logged', () => {
    const week = weekOf('2026-12-25', 0);
    expect(averageSleep({}, week)).toBeNull();
    expect(averageSleep({ [week[0]]: 6, [week[1]]: 9, '2026-01-01': 1 }, week)).toBe(7.5);
  });

  it('writes hours as people say them', () => {
    expect([8, 7.5, 0].map(sleepText)).toEqual(['8 h', '7 h 30 min', '0 h']);
  });

  it('says how far a night is from the goal', () => {
    expect([undefined, 0, 6.5, 8, 9].map(sleepGap)).toEqual(['Not logged', '8h short of 8h', '1.5h short of 8h', '8h goal met', '1h over 8h']);
  });
});
