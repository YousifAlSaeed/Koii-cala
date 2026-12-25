import { addDays, fromKey, toKey } from '../core/dates';
import type { DateKey } from '../core/types';

export const WEEKS = 6;

/** First day of the month `key` falls in. */
export const monthStart = (key: DateKey): DateKey => `${key.slice(0, 7)}-01`;

export const sameMonth = (a: DateKey, b: DateKey) => a.slice(0, 7) === b.slice(0, 7);

/** How many days `key` is past the start of its week. */
export const weekOffset = (key: DateKey, weekStart: number) => (fromKey(key).getDay() - weekStart + 7) % 7;

/** The 42 days shown for a month, always 6 full weeks. */
export function monthGrid(key: DateKey, weekStart: number): DateKey[] {
  const first = monthStart(key);
  const start = addDays(first, -weekOffset(first, weekStart));
  return Array.from({ length: WEEKS * 7 }, (_, i) => addDays(start, i));
}

/** Same day in another month, or that month's last day if it is shorter. */
export function addMonths(key: DateKey, months: number): DateKey {
  const [y, m, d] = key.split('-').map(Number);
  const lastDay = new Date(y, m + months, 0).getDate();
  return toKey(new Date(y, m - 1 + months, Math.min(d, lastDay)));
}

/** Where a key press moves the selected day, or null if the key is not for moving. */
export function moveDay(key: DateKey, pressed: string, weekStart: number): DateKey | null {
  switch (pressed) {
    case 'ArrowLeft':
      return addDays(key, -1);
    case 'ArrowRight':
      return addDays(key, 1);
    case 'ArrowUp':
      return addDays(key, -7);
    case 'ArrowDown':
      return addDays(key, 7);
    case 'Home':
      return addDays(key, -weekOffset(key, weekStart));
    case 'End':
      return addDays(key, 6 - weekOffset(key, weekStart));
    case 'PageUp':
      return addMonths(key, -1);
    case 'PageDown':
      return addMonths(key, 1);
    default:
      return null;
  }
}
