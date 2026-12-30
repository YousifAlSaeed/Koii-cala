import { dayNumber } from './progression';
import type { AppState, CalEvent, DateKey } from './types';

/** The train needs this many days from the city to the sea. Further away it stays in the city. */
export const JOURNEY_DAYS = 14;

type Plans = Pick<AppState, 'events' | 'countTo'>;

/** Plans of today and later, the nearest first. On one day the all-day ones come first, as in the calendar. */
export const comingUp = (events: readonly CalEvent[], day: DateKey): CalEvent[] =>
  events
    .filter((e) => e.date >= day)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));

/** The plan the user chose, until its day has passed. */
export const chosenPlan = (s: Plans, day: DateKey): CalEvent | undefined =>
  s.events.find((e) => e.id === s.countTo && e.date >= day);

/** The plan to count down to: the chosen one, or else the next. */
export const countedPlan = (s: Plans, day: DateKey): CalEvent | undefined => chosenPlan(s, day) ?? comingUp(s.events, day)[0];

export const daysUntil = (date: DateKey, day: DateKey) => dayNumber(date) - dayNumber(day);

/** How far the train has come: 0 is the rainy city, 1 the station by the sea. */
export const journey = (left: number) => 1 - Math.min(JOURNEY_DAYS, Math.max(0, left)) / JOURNEY_DAYS;
