import { describe, expect, it } from 'vitest';
import { bookSeed, clampBookGoal, clampPage, finishedBooks, finishedInYear, moveBook, readingNow, upNext } from '../src/core/books';
import type { Book } from '../src/core/types';

const book = (id: string, shelf: Book['shelf'], finishedOn?: string): Book => ({
  id, title: id, author: '', pages: 300, page: 40, color: 0, shelf, ...(finishedOn && { finishedOn }),
});
const ids = (list: Book[]) => list.map((b) => b.id);

describe('library', () => {
  it('sorts books onto their shelves, the latest first', () => {
    const s = { books: [book('a', 'finished', '2026-02-01'), book('b', 'reading'), book('c', 'finished', '2026-05-01'), book('d', 'next'), book('e', 'reading')] };
    expect(ids(readingNow(s))).toEqual(['e', 'b']);
    expect(ids(upNext(s))).toEqual(['d']);
    expect(ids(finishedBooks(s))).toEqual(['c', 'a']);
  });
  it('puts the last of two books finished on one day first', () => {
    const s = { books: [book('a', 'finished', '2026-02-01'), book('b', 'finished', '2026-02-01')] };
    expect(ids(finishedBooks(s))).toEqual(['b', 'a']);
  });
  it('counts only this year', () => {
    const s = { books: [book('a', 'finished', '2025-12-31'), book('b', 'finished', '2026-01-01')] };
    expect(finishedInYear(s, '2026-12-25')).toBe(1);
    expect(finishedInYear(s, '2027-01-01')).toBe(0);
  });
  it('remembers the day a book was finished, and forgets it when it goes back', () => {
    const s = { books: [book('a', 'reading'), book('b', 'reading')] };
    moveBook(s, 'a', 'finished', '2026-12-25');
    expect(s.books[1]).toMatchObject({ id: 'a', shelf: 'finished', finishedOn: '2026-12-25', page: 40 });
    moveBook(s, 'a', 'reading', '2026-12-26');
    expect(s.books[1]).not.toHaveProperty('finishedOn');
    moveBook(s, 'missing', 'next', '2026-12-26');
    expect(s.books).toHaveLength(2);
  });
  it('keeps pages and the goal within reach', () => {
    expect([-4, 12.9, 999, NaN].map((n) => clampPage(n, 300))).toEqual([0, 12, 300, 0]);
    expect([0, 24, 5000, undefined as unknown as number].map(clampBookGoal)).toEqual([1, 24, 999, 24]);
  });
  it('gives each book its own steady look', () => {
    expect(bookSeed('a')).toBe(bookSeed('a'));
    expect(bookSeed('a')).not.toBe(bookSeed('b'));
    expect(bookSeed('x')).toBeGreaterThanOrEqual(0);
    expect(bookSeed('x')).toBeLessThan(1);
  });
});
