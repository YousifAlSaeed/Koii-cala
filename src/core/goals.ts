import type { AppState, DateKey, Goal } from './types';

export const MAX_GOALS = 3;
export const MAX_GOAL_TEXT = 80;

type Goals = Pick<AppState, 'goals'>;

/**
 * The goal that stands in a place, from 0 to 2. A reached goal makes room when a new year begins, but stays saved.
 * One that is not reached yet stays where it is, so a goal written in December is still there in January.
 */
export const goalAt = (s: Goals, place: number, day: DateKey): Goal | undefined =>
  s.goals.find((g) => g.place === place && (!g.doneOn || g.doneOn.slice(0, 4) >= day.slice(0, 4)));

export const cleanGoal = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, MAX_GOAL_TEXT).trim();

/** Writes the goal of a place, or takes it away when nothing is left of it. */
export function writeGoal(s: Goals, place: number, text: string, day: DateKey, newId: () => string): void {
  const goal = goalAt(s, place, day);
  const clean = cleanGoal(text);
  if (!clean) s.goals = s.goals.filter((g) => g !== goal);
  else if (goal) goal.text = clean;
  else s.goals.push({ id: newId(), text: clean, place, createdOn: day });
}

export function markGoal(s: Goals, place: number, done: boolean, day: DateKey): void {
  const goal = goalAt(s, place, day);
  if (!goal) return;
  if (done) goal.doneOn = day;
  else delete goal.doneOn;
}
