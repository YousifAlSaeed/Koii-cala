import { describe, expect, it } from 'vitest';
import { placeBook } from '../src/home/library-peek';

const card = { width: 200, height: 100 };
const spine = (left: number, top = 500, height = 120) => ({ left, top, width: 26, height });

describe('a book pulled out of the shelf', () => {
  it('stands over the gap it left, with its card on the right', () => {
    const { book, card: at } = placeBook(spine(400), card, { width: 1200, height: 860 });
    expect(book.height).toBe(170);
    expect(book.left + book.width / 2).toBeCloseTo(413);
    expect(book.top + book.height).toBeCloseTo(578);
    expect(at.left).toBeCloseTo(book.left + book.width + 12);
  });

  it('puts the card on the left at the end of the window', () => {
    const { book, card: at } = placeBook(spine(1100), card, { width: 1200, height: 860 });
    expect(at.left).toBeCloseTo(book.left - 212);
  });

  it('stays inside windows of any shape, with the card beside or above the book', () => {
    for (const width of [340, 420, 700, 1920])
      for (const height of [300, 500, 1080])
        for (const left of [0, width / 2, width - 30])
          for (const top of [-60, height / 2, height - 60])
            for (const tall of [60, 200, 420]) {
              const { book, card: at } = placeBook(spine(left, top, tall), { width: Math.min(230, width * 0.52), height: 110 }, { width, height });
              for (const [start, size, room] of [[book.left, book.width, width], [book.top, book.height, height], [at.left, Math.min(230, width * 0.52), width], [at.top, 110, height]]) {
                expect(start).toBeGreaterThanOrEqual(8);
                if (size <= room - 16) expect(start + size).toBeLessThanOrEqual(room - 8 + 0.01);
              }
            }
  });
});
