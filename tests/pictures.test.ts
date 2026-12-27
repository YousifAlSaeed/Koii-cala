import { describe, expect, it } from 'vitest';
import { cleanCaption, columnsFor, keptSize, MAX_CAPTION, MAX_PICTURES, MAX_SIDE, tiltOf } from '../src/core/pictures';

describe('the vision board', () => {
  it('has at most three rows, however many pictures there are', () => {
    for (let count = 1; count <= MAX_PICTURES; count++) expect(Math.ceil(count / columnsFor(count))).toBeLessThanOrEqual(3);
    expect([1, 2, 4, 5, 9].map(columnsFor)).toEqual([1, 2, 2, 3, 3]);
  });

  it('keeps big pictures smaller, in the same shape, and small ones as they are', () => {
    expect(keptSize(4000, 3000)).toEqual([MAX_SIDE, 1200]);
    expect(keptSize(3000, 4000)).toEqual([1200, MAX_SIDE]);
    expect(keptSize(640, 480)).toEqual([640, 480]);
    expect(keptSize(50_000, 2)).toEqual([MAX_SIDE, 1]);
  });

  it('hangs every picture a little askew', () => {
    for (let i = 0; i < 200; i++) {
      const tilt = Math.abs(tiltOf(`picture-${i}`));
      expect(tilt).toBeGreaterThanOrEqual(1.2);
      expect(tilt).toBeLessThanOrEqual(3.8);
    }
    expect(tiltOf('a')).toBe(tiltOf('a'));
  });

  it('tidies captions', () => {
    expect(cleanCaption('  Hike the \n Dolomites ')).toBe('Hike the Dolomites');
    expect(cleanCaption('x'.repeat(200))).toHaveLength(MAX_CAPTION);
  });
});
