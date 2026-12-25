import { fromKey } from '../core/dates';
import type { CalEvent, DateKey } from '../core/types';

// Words are English like the rest of the app; the clock follows the PC (14:30 or 2:30 pm).
const hour12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
/** Names the cycle because `hour12: true` with en-GB writes noon as 0:00 pm. */
export const clockFormat = (hour12: boolean) =>
  new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hourCycle: hour12 ? 'h12' : 'h23' });
const clock = clockFormat(!!hour12);

const dates = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-GB', options);
  return (key: DateKey) => format.format(fromKey(key));
};

export const formatMonth = dates({ month: 'long', year: 'numeric' });
export const formatDay = dates({ weekday: 'long', day: 'numeric', month: 'long' });
export const formatFullDay = dates({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const formatWeekday = dates({ weekday: 'long' });

/** "14:30" in the PC's own clock style. */
export function formatTime(time: string): string {
  const [h, m] = time.split(':').map(Number);
  return clock.format(new Date(2000, 0, 1, h, m));
}

/** All-day plans first, then by time. */
export const byTime = (a: CalEvent, b: CalEvent) => (a.time ?? '').localeCompare(b.time ?? '');

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
