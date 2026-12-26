/** One breath: what to do, and for how many seconds. A longer breath out is the calming part. */
export const BREATH = [
  { says: 'Breathe in', seconds: 4 },
  { says: 'Breathe out', seconds: 6 },
] as const;
const BREATH_SECONDS = BREATH.reduce((sum, step) => sum + step.seconds, 0);

/** How long a session can be, in minutes. Each is a whole number of breaths. */
export const BREATHE_MINUTES = [1, 3, 5, 10] as const;

export interface BreathNow {
  /** Which step of BREATH it is. */
  step: number;
  /** Whole seconds until the next step, counting down to 1. */
  left: number;
}

/** Where a session is, `seconds` after it began. */
export function breathAt(seconds: number): BreathNow {
  let into = seconds % BREATH_SECONDS;
  let step = 0;
  while (into >= BREATH[step].seconds) into -= BREATH[step++].seconds;
  return { step, left: Math.ceil(BREATH[step].seconds - into) };
}

/** 125 becomes "2:05". */
export const clockText = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
