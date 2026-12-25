import { describe, expect, it } from 'vitest';
import { clampMl, cupMl, liters } from '../src/core/store';

describe('daily water', () => {
  it('stays between 1 and 5 liters in quarter steps', () => {
    expect([0, 1000, 2100, 2250, 9000].map(clampMl)).toEqual([1000, 1000, 2000, 2250, 5000]);
  });
  it('falls back to 2 liters for saves made before this setting', () => {
    expect(clampMl(undefined as unknown as number)).toBe(2000);
  });
  it('is shared between the cups', () => {
    expect(cupMl({ cupsGoal: 8, waterMl: 2000 })).toBe(250);
    expect(cupMl({ cupsGoal: 7, waterMl: 2500 })).toBe(355);
  });
  it('reads as liters', () => {
    expect([2000, 750, 2250].map(liters)).toEqual(['2 L', '0.75 L', '2.25 L']);
  });
});
