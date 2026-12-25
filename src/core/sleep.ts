import { addDays, fromKey } from './dates';
import { MAX_SLEEP, STEP_SLEEP, type AppState, type DateKey, type Settings } from './types';

/** The seven days of the week that `day` is in. */
export function weekOf(day: DateKey, weekStart: Settings['weekStart']): DateKey[] {
  const since = (fromKey(day).getDay() - weekStart + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => addDays(day, i - since));
}

export const clampSleep = (hours: number) =>
  Number.isFinite(hours) ? Math.min(MAX_SLEEP, Math.max(0, Math.round(hours / STEP_SLEEP) * STEP_SLEEP)) : 0;

/** Average of the days that were logged, or null when none were. */
export function averageSleep(sleep: AppState['sleep'], days: DateKey[]): number | null {
  const logged = days.map((day) => sleep[day]).filter((hours) => hours !== undefined);
  return logged.length ? logged.reduce((sum, hours) => sum + hours, 0) / logged.length : null;
}

/** 7.5 becomes "7 h 30 min". */
export function sleepText(hours: number): string {
  const minutes = Math.round(hours * 60);
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}
