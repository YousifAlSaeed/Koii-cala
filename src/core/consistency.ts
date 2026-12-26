import { addDays, fromKey } from './dates';
import { weekOf } from './sleep';
import type { AppState, DateKey, Settings } from './types';

/** As many as fit a whole year, like GitHub's: 52 full weeks and the one that today is in. */
export const WEEKS = 53;

/** 0 = nothing done, 1 to 3 = some of it, 4 = everything. */
export type Level = 0 | 1 | 2 | 3 | 4;

type Logged = Pick<AppState, 'hobbies' | 'hobbyLog'>;
type Kept = Logged & Pick<AppState, 'hobbyDue'>;

/** Everything on the list that day, and what was done but has been removed since. */
const dueFrom = (s: Logged, day: DateKey) =>
  new Set([...(s.hobbyLog[day] ?? []), ...s.hobbies.filter((h) => !h.archived && h.createdOn <= day).map((h) => h.id)]).size;

/** Call after a hobby is ticked, added or removed. Keeps how many there were, so later changes to the list don't rewrite this day. */
export function keepDue(s: Kept, day: DateKey): void {
  if (s.hobbyLog[day]?.length) s.hobbyDue[day] = dueFrom(s, day);
  else delete s.hobbyDue[day];
}

export interface DayDone { done: number; due: number }
export function doneOn(s: Kept, day: DateKey): DayDone {
  const done = new Set(s.hobbyLog[day]).size;
  // Days from before this was kept get the closest guess.
  return { done, due: Math.max(done, s.hobbyDue[day] ?? dueFrom(s, day)) };
}

/** Only a day with everything done gets the full color. */
export function levelOf({ done, due }: DayDone): Level {
  if (!done) return 0;
  return done >= due ? 4 : (Math.min(3, Math.ceil((done / due) * 3)) as Level);
}

/** The first day of each week, oldest first. The last week is the one `day` is in. */
export function weeksUntil(day: DateKey, weekStart: Settings['weekStart']): DateKey[] {
  const last = weekOf(day, weekStart)[0];
  return Array.from({ length: WEEKS }, (_, i) => addDays(last, (i - WEEKS + 1) * 7));
}

/** The weeks that get the name of a month above them: the first that begins in it. */
export function monthMarks(weeks: DateKey[]): { week: number; day: DateKey }[] {
  const marks = weeks.flatMap((day, week) => (week === 0 || day.slice(0, 7) !== weeks[week - 1].slice(0, 7) ? [{ week, day }] : []));
  // The first month is often nearly over. Its name would run into the next.
  return marks.filter(({ week }, i) => (marks[i + 1]?.week ?? WEEKS + 1) - week > 2);
}

/** Monday, Wednesday and Friday, by their row. */
export const namedRows = (week: DateKey) =>
  [0, 1, 2, 3, 4, 5, 6].map((row) => addDays(week, row)).flatMap((day, row) => ([1, 3, 5].includes(fromKey(day).getDay()) ? [{ row, day }] : []));
