import { fromKey } from './dates';
import type { AppState, DateKey, GoodThing } from './types';

/** A month as "YYYY-MM". */
export type MonthKey = string;

/** Long enough for a few sentences. */
export const MAX_GOOD = 500;
export const GOOD_COLORS = 6;

export const monthOf = (day: DateKey): MonthKey => day.slice(0, 7);
export const yearOf = (key: DateKey | MonthKey) => Number(key.slice(0, 4));

const months = (month: MonthKey) => yearOf(month) * 12 + Number(month.slice(5, 7)) - 1;
export const addMonths = (month: MonthKey, by: number): MonthKey => {
  const n = months(month) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
};
export const monthsBetween = (from: MonthKey, to: MonthKey) => months(to) - months(from);

type Used = Pick<AppState, 'hobbies' | 'hobbyLog' | 'water'>;
/** The first day there is any sign of. For people who used the app before it kept `startedOn`. */
export function firstUse(s: Used, day: DateKey): DateKey {
  return [day, ...s.hobbies.map((h) => h.createdOn), ...Object.keys(s.hobbyLog), ...Object.keys(s.water)].reduce((a, b) => (b < a ? b : a));
}

type Jars = Pick<AppState, 'goodThings' | 'startedOn'>;
/** The month of the first jar. Never after a month that has something in it, also when the computer's clock was wrong. */
export function firstJar(s: Jars, day: DateKey): MonthKey {
  return [s.startedOn, ...s.goodThings.map((g) => g.on)].map(monthOf).reduce((a, b) => (b < a ? b : a), monthOf(day));
}
export function lastJar(s: Jars, day: DateKey): MonthKey {
  return s.goodThings.map((g) => monthOf(g.on)).reduce((a, b) => (b > a ? b : a), monthOf(day));
}

export const inMonth = (s: Pick<AppState, 'goodThings'>, month: MonthKey) => s.goodThings.filter((g) => monthOf(g.on) === month);
export const inYear = (s: Pick<AppState, 'goodThings'>, year: number) =>
  s.goodThings.filter((g) => yearOf(g.on) === year).sort((a, b) => a.on.localeCompare(b.on));

/** Finished years with something in them that have no PDF yet. */
export function yearsToKeep(s: Pick<AppState, 'goodThings' | 'goodYears'>, day: DateKey): number[] {
  const years = new Set(s.goodThings.map((g) => yearOf(g.on)));
  return [...years].filter((year) => year < yearOf(day) && !s.goodYears.includes(year)).sort((a, b) => a - b);
}

/** Tidies what was typed. Line breaks stay, but not empty lines. */
export const cleanGood = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_GOOD);

export type Paper = 'note' | 'card' | 'letter';
/** A few words are a sticky note, two sentences a card, and more a letter. */
export function paperFor(text: string): Paper {
  const clean = cleanGood(text);
  // Some languages put no spaces between words.
  const words = Math.max(clean.split(/\s+/).length, clean.length / 9);
  const sentences = clean.split(/[.!?…؟]+(?=\s|$)|[。！？\n]+/).filter((part) => part.trim()).length;
  if (sentences > 2 || words > 32) return 'letter';
  return sentences > 1 || words > 12 ? 'card' : 'note';
}

const ordinal = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const part = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-US', options);
  return (key: DateKey) => format.format(fromKey(key));
};
const weekday = part({ weekday: 'long' });
const long = part({ month: 'long' });
const short = part({ month: 'short' });
/** "Sunday, November 8th", and the year too when it is not the one of `now`. */
export const goodDate = (day: DateKey, now?: DateKey) =>
  `${weekday(day)}, ${long(day)} ${ordinal(Number(day.slice(8)))}${now && yearOf(now) === yearOf(day) ? '' : `, ${yearOf(day)}`}`;
export const monthName = (month: MonthKey) => long(`${month}-01`);
export const monthShort = (month: MonthKey) => short(`${month}-01`);

/** One to draw, but not one of `seen` while there are others. */
export function drawOne(from: GoodThing[], seen: ReadonlySet<string>, random = Math.random): GoodThing | undefined {
  const fresh = from.filter((g) => !seen.has(g.id));
  const pool = fresh.length ? fresh : from;
  return pool[Math.floor(random() * pool.length)];
}

export interface StarSpot { x: number; y: number; size: number; turn: number }
/** The jar inside is 46 wide and 52 high, with 0, 0 in the middle of its floor. */
const WIDE = 45;
const HIGH = 51;
/** Where each star lies. The stars get smaller as the jar fills, so there is always room. */
export function pileOf(count: number): StarSpot[] {
  let across = 4;
  const rows = () => Math.floor(HIGH / ((WIDE / across) * 0.74));
  while (across < 12 && across * rows() < count) across++;
  const step = WIDE / across;
  return Array.from({ length: Math.min(count, across * rows()) }, (_, i) => {
    const row = Math.floor(i / across);
    const sway = Math.sin(i * 12.9) * step * 0.07;
    return {
      x: -WIDE / 2 + step * ((i % across) + 0.5) + (row % 2 ? 0.07 : -0.05) * step + sway,
      y: -step * (0.62 + row * 0.74),
      size: step / 28,
      turn: (i * 47) % 72,
    };
  });
}
