import { activeDays, dayNumber } from './progression';
import type { AppState, DateKey } from './types';

/** The tree grows in steps: first the wood, then green leaves, then the leaves turn sakura pink. */
export const FULL_WOOD = 30;
export const FULL_GREEN = 65;
export const FULL_BLOOM = 100;

/**
 * XP that step number `step` needs. One hobby a day on an unbroken streak earns exactly enough
 * for the wood (10 XP at first, 20 from day 11). Leaves, green or pink, take more than one hobby a day.
 */
export const xpForStep = (step: number) => (step <= 10 ? 10 : step <= FULL_WOOD ? 20 : step <= FULL_GREEN ? 30 : 40);

export interface Tree {
  /** 0 is bare ground, FULL_BLOOM is the finished tree. */
  step: number;
  /** XP collected for the next step, and what that step needs. */
  have: number;
  need: number;
  earnedToday: number;
  /** Already grew today, so the next step has to wait for tomorrow. */
  grewToday: boolean;
}

/**
 * The tree grows at most one step a day, and only when that day's XP fills the step. A step that is
 * not full yet keeps its XP, but XP beyond it is not saved up: one big day can't replace later ones.
 * Missed days only pause the tree. It never shrinks.
 */
export function getTree(state: Pick<AppState, 'hobbyLog'>, today: DateKey): Tree {
  let step = 0;
  let have = 0;
  let grewOn = NaN;
  const now = dayNumber(today);
  const days = activeDays(state.hobbyLog, today);
  for (const { day, xp } of days) {
    if (step === FULL_BLOOM) break;
    have += xp;
    if (have < xpForStep(step + 1)) continue;
    step++;
    have = 0;
    grewOn = day;
  }
  const latest = days.at(-1);
  return { step, have, need: xpForStep(step + 1), earnedToday: latest?.day === now ? latest.xp : 0, grewToday: grewOn === now };
}

/** What step number `step` brings, to follow "until" or come before "tomorrow". */
function brings(step: number): string {
  if (step === 1) return 'a sprout';
  if (step === FULL_WOOD) return 'a full-grown tree';
  if (step === FULL_WOOD + 1) return 'the first leaf';
  if (step === FULL_GREEN) return 'a fully green tree';
  if (step === FULL_GREEN + 1) return 'the first sakura leaf';
  if (step === FULL_BLOOM) return 'full bloom';
  if (step < 10) return 'a taller sprout';
  return step < FULL_WOOD ? 'more branches' : step < FULL_GREEN ? 'more leaves' : 'more sakura leaves';
}

/** What comes next, to follow the level. */
export function treeSays(tree: Tree): string {
  if (tree.step === FULL_BLOOM) return 'in full bloom';
  const next = brings(tree.step + 1);
  return tree.grewToday ? `${next} tomorrow` : `${tree.need - tree.have} XP until ${next}`;
}
