import { describe, expect, it } from 'vitest';
import { chosenPlan, comingUp, countedPlan, daysUntil, journey, JOURNEY_DAYS } from '../src/core/countdown';
import type { CalEvent } from '../src/core/types';

const plan = (id: string, date: string, time: string | null = null): CalEvent => ({ id, title: id, date, time, notes: '', remindBefore: null });
const events = [
  plan('trip', '2027-01-11'),
  plan('lunch', '2026-12-30', '13:00'),
  plan('exam', '2027-01-04', '09:30'),
  plan('old', '2026-12-29'),
  plan('birthday', '2026-12-30'),
];

describe('countdown', () => {
  it('lists what is still to come, with today in it', () => {
    expect(comingUp(events, '2026-12-30').map((e) => e.id)).toEqual(['birthday', 'lunch', 'exam', 'trip']);
    expect(comingUp(events, '2027-01-12')).toEqual([]);
  });

  it('counts to the next plan, or to the one that was chosen', () => {
    expect(countedPlan({ events }, '2026-12-31')?.id).toBe('exam');
    expect(countedPlan({ events, countTo: 'trip' }, '2026-12-31')?.id).toBe('trip');
    expect(countedPlan({ events: [] }, '2026-12-31')).toBeUndefined();
  });

  it('goes back to the next plan when the chosen one has passed or is deleted', () => {
    expect(countedPlan({ events, countTo: 'exam' }, '2027-01-04')?.id).toBe('exam');
    expect(chosenPlan({ events, countTo: 'exam' }, '2027-01-05')).toBeUndefined();
    expect(countedPlan({ events, countTo: 'exam' }, '2027-01-05')?.id).toBe('trip');
    expect(countedPlan({ events, countTo: 'gone' }, '2026-12-31')?.id).toBe('exam');
  });

  it('counts whole days, over the new year and when the clocks change', () => {
    expect(daysUntil('2027-01-11', '2026-12-30')).toBe(12);
    expect(daysUntil('2027-01-11', '2027-01-11')).toBe(0);
    expect(daysUntil('2027-04-01', '2027-03-01')).toBe(31);
  });

  it('brings the train from the city to the sea in the last two weeks', () => {
    expect(journey(400)).toBe(0);
    expect(journey(JOURNEY_DAYS)).toBe(0);
    expect(journey(7)).toBe(0.5);
    expect(journey(0)).toBe(1);
  });
});
