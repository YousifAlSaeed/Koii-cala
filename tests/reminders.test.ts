import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { platform } from '../src/core/platform';
import {
  checkReminders,
  dueAt,
  dueReminders,
  expectedCups,
  GRACE,
  pruneFired,
  reminderKey,
  reminderText,
  skipPastReminder,
  WATER_GAP,
  waterReminderDue,
} from '../src/core/reminders';
import { update } from '../src/core/store';
import type { CalEvent } from '../src/core/types';

// Every date below is in New York time, which has daylight saving changes.
vi.stubEnv('TZ', 'America/New_York');

const MIN = 60_000;
const at = (h: number, m = 0, day = 10) => new Date(2026, 5, day, h, m);
const event = (patch: Partial<CalEvent> = {}): CalEvent => ({
  id: 'a',
  title: 'Dentist',
  date: '2026-06-10',
  time: '14:30',
  notes: '',
  remindBefore: 10,
  ...patch,
});

describe('dueAt', () => {
  it('counts back from the event', () => {
    expect(dueAt(event())).toBe(at(14, 20).getTime());
    expect(dueAt(event({ remindBefore: 0 }))).toBe(at(14, 30).getTime());
    expect(dueAt(event({ remindBefore: 1440 }))).toBe(at(14, 30, 9).getTime());
    expect(dueAt(event({ remindBefore: null }))).toBeNull();
  });

  it('counts all-day plans from 09:00', () => {
    expect(dueAt(event({ time: null, remindBefore: 0 }))).toBe(at(9).getTime());
    expect(dueAt(event({ time: null, remindBefore: 1440 }))).toBe(at(9, 0, 9).getTime());
  });

  it('keeps the clock time a day before when the clocks change', () => {
    // Clocks went forward on 8 March 2026, so that day has 23 hours.
    expect(+new Date(2026, 2, 9) - +new Date(2026, 2, 8)).toBe(23 * 60 * MIN);
    const due = new Date(dueAt(event({ date: '2026-03-08', time: '14:30', remindBefore: 1440 }))!);
    expect([due.getDate(), due.getHours(), due.getMinutes()]).toEqual([7, 14, 30]);
  });
});

describe('dueReminders', () => {
  const due = dueAt(event())!;

  it('fires from the due moment until the grace period ends', () => {
    expect(dueReminders([event()], due - 1, {})).toHaveLength(0);
    expect(dueReminders([event()], due, {})).toHaveLength(1);
    expect(dueReminders([event()], due + GRACE, {})).toHaveLength(1);
    expect(dueReminders([event()], due + GRACE + 1, {})).toHaveLength(0);
  });

  it('still fires late, after sleep or a morning start, while the event is ahead', () => {
    const count = (e: CalEvent, now: Date) => dueReminders([e], now.getTime(), {}).length;
    const hourBefore = event({ remindBefore: 60 });
    expect(count(hourBefore, at(14, 10))).toBe(1);
    expect(count(hourBefore, at(14, 30))).toBe(0);
    expect(count(event({ remindBefore: 1440 }), at(8))).toBe(1);
    const allDay = event({ time: null, remindBefore: 0 });
    expect(count(allDay, at(11))).toBe(1);
    expect(count(allDay, at(0, 0, 11))).toBe(0);
    expect(count(event({ time: null, remindBefore: 1440 }), at(20))).toBe(1);
  });

  it('does not repeat, unless the event moved', () => {
    const fired = { [reminderKey(event())]: due };
    expect(dueReminders([event()], due + MIN, fired)).toHaveLength(0);
    expect(dueReminders([event({ title: 'Renamed' })], due + MIN, fired)).toHaveLength(0);
    expect(dueReminders([event({ time: '15:00' })], due + 30 * MIN, fired)).toHaveLength(1);
    expect(dueReminders([event({ date: '2026-06-11' })], due + 1440 * MIN, fired)).toHaveLength(1);
  });

  it('forgets old records only', () => {
    const now = at(12).getTime();
    expect(pruneFired({ recent: now - 1440 * MIN, old: now - 4 * 1440 * MIN }, now)).toEqual({
      recent: now - 1440 * MIN,
    });
  });
});

describe('reminderText', () => {
  it('says when the event is, from now', () => {
    expect(reminderText(event(), at(14, 20))).toMatch(/^In 10 minutes, at /);
    expect(reminderText(event(), at(14, 30))).toMatch(/^Now/);
    expect(reminderText(event(), at(14, 40))).toMatch(/^Started at /);
    expect(reminderText(event(), at(14, 30, 9))).toMatch(/^Tomorrow at /);
    expect(reminderText(event({ time: null }), at(9))).toBe('Today, all day');
  });
});

describe('water pace', () => {
  const s = { cupsGoal: 8, dayStartHour: 8, dayEndHour: 24 };

  it('spreads the goal over the waking hours', () => {
    expect(expectedCups(at(8), s)).toBe(0);
    expect(expectedCups(at(16), s)).toBe(4);
    expect(expectedCups(at(7, 59), s)).toBeNull();
    expect(expectedCups(at(22), { ...s, dayEndHour: 22 })).toBeNull();
  });

  it('reminds only when a full cup behind, before the goal and in waking hours', () => {
    expect(waterReminderDue(at(9, 59), 0, s, null)).toBe(false);
    expect(waterReminderDue(at(10), 0, s, null)).toBe(true);
    expect(waterReminderDue(at(16), 3, s, null)).toBe(true);
    expect(waterReminderDue(at(16), 4, s, null)).toBe(false);
    expect(waterReminderDue(at(23, 59), 8, s, null)).toBe(false);
    expect(waterReminderDue(at(3), 0, s, null)).toBe(false);
  });

  it('waits 90 minutes between reminders, but not forever if the clock was set back', () => {
    const last = at(12).getTime();
    expect(waterReminderDue(new Date(last + WATER_GAP - 1), 0, s, last)).toBe(false);
    expect(waterReminderDue(new Date(last + WATER_GAP), 0, s, last)).toBe(true);
    expect(waterReminderDue(new Date(last - MIN), 0, s, last)).toBe(true);
  });
});

describe('checkReminders', () => {
  let stored: Record<string, string>;
  let notify: MockInstance<typeof platform.notify>;

  beforeEach(() => {
    stored = {};
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => stored[k] ?? null,
      setItem: (k: string, v: string) => (stored[k] = v),
    });
    notify = vi.spyOn(platform, 'notify').mockResolvedValue();
    update((s) => {
      s.events = [event()];
      s.settings.waterReminders = false;
      s.settings.eventReminders = true;
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows each event once, even though the record is read back from disk', () => {
    for (let m = 15; m < 45; m++) checkReminders(at(14, m));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('Dentist', expect.stringContaining('In 10 minutes'));
  });

  it('stays quiet about a reminder time that was already past when the plan was saved', () => {
    const tomorrow = event({ date: '2026-06-11', time: '09:00', remindBefore: 1440 });
    update((s) => void (s.events = [tomorrow]));
    skipPastReminder(tomorrow, at(15).getTime());
    checkReminders(at(15));
    expect(notify).not.toHaveBeenCalled();
    // Barely past, or still ahead: shown as usual.
    skipPastReminder(event(), at(14, 25).getTime());
    update((s) => void (s.events = [event()]));
    checkReminders(at(14, 25));
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('stays quiet when switched off', () => {
    update((s) => void (s.settings.eventReminders = false));
    checkReminders(at(14, 20));
    expect(notify).not.toHaveBeenCalled();
  });

  it('paces water through a whole day', () => {
    update((s) => {
      s.events = [];
      s.settings.waterReminders = true;
    });
    const times: string[] = [];
    for (let m = 0; m < 1440; m++) {
      const now = at(0, m);
      const before = notify.mock.calls.length;
      checkReminders(now);
      if (notify.mock.calls.length > before) times.push(`${now.getHours()}:${now.getMinutes()}`);
    }
    // 8 cups over 9:00-22:00 is one per 97.5 minutes.
    expect(times).toEqual(['10:38', '12:8', '13:38', '15:8', '16:38', '18:8', '19:38', '21:8']);
  });

  it('survives a damaged record', () => {
    stored['koi-calendar-reminders'] = 'nonsense';
    checkReminders(at(14, 20));
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
