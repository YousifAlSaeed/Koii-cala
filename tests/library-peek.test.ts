import { describe, expect, it } from 'vitest';
import { placeCard } from '../src/home/library-peek';

const card = { width: 200, height: 100 };
const book = (left: number, top: number) => ({ left, top, width: 50, height: 140 });

describe('the card of a book tipped out of the shelf', () => {
  it('is above the book, over its middle', () => {
    expect(placeCard(book(400, 500), card, { width: 1200, height: 860 })).toEqual({ left: 325, top: 388 });
    expect(placeCard(book(20, 500), card, { width: 1200, height: 860 })).toEqual({ left: 8, top: 388 });
  });

  it('is beside the book when there is no room above', () => {
    const room = { width: 1200, height: 300 };
    expect(placeCard(book(400, 90), card, room)).toEqual({ left: 462, top: 110 });
    expect(placeCard(book(1100, 90), card, room)).toEqual({ left: 888, top: 110 });
  });

  it('stays inside windows of any shape', () => {
    for (const width of [260, 340, 700, 1920])
      for (const height of [300, 500, 1080])
        for (const left of [-20, 0, width / 2, width - 30])
          for (const top of [-60, 20, height / 2, height - 60]) {
            const at = placeCard(book(left, top), { width: width * 0.52, height: 110 }, { width, height });
            expect(at.left).toBeGreaterThanOrEqual(8);
            expect(at.top).toBeGreaterThanOrEqual(8);
            expect(at.left + width * 0.52).toBeLessThanOrEqual(width - 8);
            expect(at.top + 110).toBeLessThanOrEqual(height - 8);
          }
  });
});
