import { formatDay, formatTime, plural } from '../calendar/format';
import { addDays, fromKey, toKey } from './dates';
import { platform } from './platform';
import { getState } from './store';
import type { CalEvent, Settings } from './types';

const MINUTE = 60_000;
const DAY_MINUTES = 24 * 60;
const ALL_DAY_AT = '09:00';
/** A reminder missed through sleep or a restart is still shown this long after it was due, or until the event starts. */
export const GRACE = 15 * MINUTE;
export const WATER_GAP = 90 * MINUTE;
/** Far longer than GRACE, so a forgotten record can never come due again. */
const KEEP = 3 * DAY_MINUTES * MINUTE;

/** Which reminders were shown, and when each was due. */
export type Fired = Record<string, number>;

function startOf(event: CalEvent): Date {
  const start = fromKey(event.date);
  const [h, m] = (event.time ?? ALL_DAY_AT).split(':').map(Number);
  start.setHours(h, m);
  return start;
}

export function dueAt(event: CalEvent): number | null {
  if (event.remindBefore === null) return null;
  const due = startOf(event);
  // Whole days keep the same clock time across a daylight saving change.
  due.setDate(due.getDate() - Math.floor(event.remindBefore / DAY_MINUTES));
  return due.getTime() - (event.remindBefore % DAY_MINUTES) * MINUTE;
}

/** Moving an event or its reminder makes it a new reminder; renaming does not. */
export const reminderKey = (e: CalEvent) => [e.id, e.date, e.time ?? 'all-day', e.remindBefore].join('|');

/** When a late reminder stops being useful: once the event starts, or at the end of an all-day event. */
function lateUntil(event: CalEvent): number {
  return (event.time === null ? fromKey(addDays(event.date, 1)) : startOf(event)).getTime();
}

export function dueReminders(events: readonly CalEvent[], now: number, fired: Fired): CalEvent[] {
  return events.filter((e) => {
    const due = dueAt(e);
    return due !== null && due <= now && (now - due <= GRACE || now < lateUntil(e)) && !(reminderKey(e) in fired);
  });
}

export const pruneFired = (fired: Fired, now: number): Fired =>
  Object.fromEntries(Object.entries(fired).filter(([, due]) => now - due < KEEP));

export function reminderText(event: CalEvent, now: Date): string {
  const today = toKey(now);
  const day =
    event.date === today ? 'Today' : event.date === addDays(today, 1) ? 'Tomorrow' : formatDay(event.date);
  if (event.time === null) return `${day}, all day`;

  const at = formatTime(event.time);
  const minutes = Math.ceil((startOf(event).getTime() - now.getTime()) / MINUTE);
  if (minutes < 0) return `Started at ${at}`;
  if (minutes === 0) return `Now, ${at}`;
  if (minutes < 60) return `In ${plural(minutes, 'minute')}, at ${at}`;
  return `${day} at ${at}`;
}

type WaterSettings = Pick<Settings, 'cupsGoal' | 'dayStartHour' | 'dayEndHour'>;

/** Cups an even pace through the waking hours would have reached by now, or null outside them. */
export function expectedCups(now: Date, s: WaterSettings): number | null {
  const hour = now.getHours() + now.getMinutes() / 60;
  if (hour < s.dayStartHour || hour >= s.dayEndHour) return null;
  return (s.cupsGoal * (hour - s.dayStartHour)) / (s.dayEndHour - s.dayStartHour);
}

export function waterReminderDue(now: Date, cups: number, s: WaterSettings, last: number | null): boolean {
  if (cups >= s.cupsGoal) return false;
  const expected = expectedCups(now, s);
  if (expected === null || expected - cups < 1) return false;
  // The clock may have been set back since the last one.
  return last === null || now.getTime() < last || now.getTime() - last >= WATER_GAP;
}

const RECORD = 'koi-calendar-reminders';

function readRecord(): { fired: Fired; water: number | null } {
  try {
    const saved = JSON.parse(localStorage.getItem(RECORD) ?? '{}');
    return { fired: saved.fired ?? {}, water: saved.water ?? null };
  } catch {
    return { fired: {}, water: null };
  }
}

/** For a plan the user has just saved: a reminder time already long past was not missed, so don't show it. */
export function skipPastReminder(event: CalEvent, now: number): void {
  const due = dueAt(event);
  if (due === null || now - due <= GRACE) return;
  const record = readRecord();
  record.fired = { ...pruneFired(record.fired, now), [reminderKey(event)]: due };
  localStorage.setItem(RECORD, JSON.stringify(record));
}

/** Called every 30 s by the shell, also while hidden. */
export function checkReminders(now: Date): void {
  const { settings, events, water } = getState();
  const record = readRecord();
  const time = now.getTime();

  const due = settings.eventReminders ? dueReminders(events, time, record.fired) : [];
  const cups = water[toKey(now)]?.cups ?? 0;
  const thirsty = settings.waterReminders && waterReminderDue(now, cups, settings, record.water);
  if (!due.length && !thirsty) return;

  // Recorded before showing: a missed notification is better than one that repeats every 30 s.
  record.fired = pruneFired(record.fired, time);
  for (const e of due) record.fired[reminderKey(e)] = dueAt(e)!;
  if (thirsty) record.water = time;
  localStorage.setItem(RECORD, JSON.stringify(record));

  for (const e of due) void platform.notify(e.title, reminderText(e, now));
  if (thirsty) {
    const pace = Math.floor(expectedCups(now, settings)!);
    void platform.notify(
      'Time for some water',
      `You've had ${cups} of ${plural(settings.cupsGoal, 'cup')}. About ${pace} by now keeps you on pace.`,
    );
  }
}
