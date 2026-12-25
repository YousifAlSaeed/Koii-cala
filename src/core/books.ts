import { MAX_BOOK_GOAL, USUAL_BOOK_GOAL, type AppState, type Book, type DateKey } from './types';

type Shelves = Pick<AppState, 'books'>;

/** Books being read, the one started last first. */
export const readingNow = (s: Shelves) => s.books.filter((b) => b.shelf === 'reading').reverse();
export const upNext = (s: Shelves) => s.books.filter((b) => b.shelf === 'next');
/** The newest first. */
export const finishedBooks = (s: Shelves) =>
  s.books
    .filter((b) => b.shelf === 'finished')
    .reverse()
    .sort((a, b) => (b.finishedOn ?? '').localeCompare(a.finishedOn ?? ''));

/** How many were finished in the year of `day`. */
export const finishedInYear = (s: Shelves, day: DateKey) =>
  finishedBooks(s).filter((b) => b.finishedOn?.slice(0, 4) === day.slice(0, 4)).length;

export const clampPage = (page: number, pages: number) =>
  Number.isFinite(page) ? Math.min(pages, Math.max(0, Math.floor(page))) : 0;

export const clampBookGoal = (n: number) =>
  Number.isFinite(n) ? Math.min(MAX_BOOK_GOAL, Math.max(1, Math.round(n))) : USUAL_BOOK_GOAL;

/** Moves a book to another shelf, and to the end of the list, so it counts as the latest there. */
export function moveBook(s: Shelves, id: string, shelf: Book['shelf'], day: DateKey): void {
  const at = s.books.findIndex((b) => b.id === id);
  if (at < 0) return;
  const [book] = s.books.splice(at, 1);
  book.shelf = shelf;
  if (shelf === 'finished') book.finishedOn = day;
  else delete book.finishedOn;
  s.books.push(book);
}

/** A steady number from 0 to 1 for each book, so it always looks the same. */
export function bookSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
