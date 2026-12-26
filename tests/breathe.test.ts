import { describe, expect, it } from 'vitest';
import { BREATH, BREATHE_MINUTES, breathAt, clockText } from '../src/core/breathe';

describe('breathing', () => {
  it('goes from in to out and round again', () => {
    expect([0, 3.9, 4, 9.99, 10, 14].map((s) => breathAt(s).step)).toEqual([0, 0, 1, 1, 0, 1]);
  });

  it('counts each step down to 1', () => {
    expect([0, 0.5, 1, 3.9, 4, 9.5].map((s) => breathAt(s).left)).toEqual([4, 4, 3, 1, 6, 1]);
  });

  it('never ends a session in the middle of a breath', () => {
    const breath = BREATH.reduce((sum, step) => sum + step.seconds, 0);
    for (const minutes of BREATHE_MINUTES) expect((minutes * 60) % breath).toBe(0);
  });

  it('writes the time left', () => {
    expect([60, 9, 600, 0].map(clockText)).toEqual(['1:00', '0:09', '10:00', '0:00']);
  });
});
