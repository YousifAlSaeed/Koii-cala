import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { untilTomorrow } from '../src/core/dates';

describe('midnight', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 50));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is as far away as the clock says', () => {
    expect(untilTomorrow()).toBe(10_000);
    expect(untilTomorrow(new Date(2026, 11, 31, 0, 0, 0))).toBe(24 * 60 * 60_000);
  });

  it('tells every square once that a new day began', async () => {
    const { checkDayRollover, subscribe } = await import('../src/core/store');
    const square = vi.fn();
    subscribe(square);
    checkDayRollover();
    expect(square).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 0));
    checkDayRollover();
    checkDayRollover();
    expect(square).toHaveBeenCalledTimes(1);
  });

  it('still reaches the other squares when one fails', async () => {
    const { checkDayRollover, subscribe } = await import('../src/core/store');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const hobbies = vi.fn();
    subscribe(() => {
      throw new Error('broken');
    });
    subscribe(hobbies);
    vi.setSystemTime(new Date(2027, 0, 1, 0, 0, 0));
    checkDayRollover();
    expect(hobbies).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(1);
  });
});
