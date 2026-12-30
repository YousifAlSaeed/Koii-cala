import { clampBookGoal } from './books';
import { today } from './dates';
import { firstUse } from './good';
import { platform } from './platform';
import { MAX_CUPS, MAX_ML, MIN_CUPS, MIN_ML, STEP_ML, USUAL_BOOK_GOAL, USUAL_ML, type AppState, type Settings } from './types';

export function defaultState(): AppState {
  return {
    version: 1,
    settings: {
      name: '',
      cupsGoal: 8,
      waterMl: USUAL_ML,
      bookGoal: USUAL_BOOK_GOAL,
      windowLayer: 'normal',
      compact: false,
      quality: 'balanced',
      theme: 'dark',
      waterReminders: true,
      dayStartHour: 9,
      dayEndHour: 22,
      eventReminders: true,
      autostart: false,
      weekStart: 0,
    },
    hobbies: [],
    hobbyLog: {},
    hobbyDue: {},
    water: {},
    sleep: {},
    events: [],
    books: [],
    startedOn: today(),
    goodThings: [],
    goodYears: [],
    goals: [],
    pictures: [],
  };
}

export const clampCups = (n: number) =>
  Math.min(MAX_CUPS, Math.max(MIN_CUPS, Math.round(Number.isFinite(n) ? n : MIN_CUPS)));

export const clampMl = (n: number) =>
  Number.isFinite(n) ? Math.min(MAX_ML, Math.max(MIN_ML, Math.round(n / STEP_ML) * STEP_ML)) : USUAL_ML;

/** Size of one cup, to the nearest 5 ml. */
export const cupMl = (s: Pick<Settings, 'cupsGoal' | 'waterMl'>) => Math.round(s.waterMl / s.cupsGoal / 5) * 5;

/** 2250 becomes "2.25 L". */
export const liters = (ml: number) => `${Number((ml / 1000).toFixed(2))} L`;

type Listener = (state: Readonly<AppState>) => void;

let state = defaultState();
const listeners = new Set<Listener>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Set when the save file could not be read, so it is never overwritten with blanks. */
let writable = false;

export const getState = (): Readonly<AppState> => state;

export async function loadState(): Promise<void> {
  const raw = await platform.loadState();
  let started: string | undefined;
  if (raw) {
    const saved = JSON.parse(raw) as Partial<AppState>;
    started = saved.startedOn;
    const base = defaultState();
    state = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
    state.settings.cupsGoal = clampCups(state.settings.cupsGoal);
    state.settings.waterMl = clampMl(state.settings.waterMl);
    state.settings.bookGoal = clampBookGoal(state.settings.bookGoal);
  }
  writable = true;
  // Kept at once, or someone who only looks around would start again every month.
  if (!started) update((s) => void (s.startedOn = firstUse(s, today())));
}

/** The only way to change state. Mutate the draft; listeners run synchronously afterwards. */
export function update(change: (draft: AppState) => void): void {
  const draft = structuredClone(state);
  change(draft);
  state = draft;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    flush().catch((err) => console.error('Could not save', err)); // platform tells the user
  }, 250);
  notify();
}

export const updateSettings = (patch: Partial<Settings>) =>
  update((s) => {
    Object.assign(s.settings, patch);
    s.settings.cupsGoal = clampCups(s.settings.cupsGoal);
    s.settings.waterMl = clampMl(s.settings.waterMl);
    s.settings.bookGoal = clampBookGoal(s.settings.bookGoal);
    const water = s.water[today()];
    if (water) water.goal = s.settings.cupsGoal;
  });

export async function flush(): Promise<void> {
  clearTimeout(saveTimer);
  if (writable) await platform.saveState(JSON.stringify(state));
}

/** Called after every change, and when the local day rolls over. Returns unsubscribe. */
export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  // One may remove another, as when a setting changes the page.
  for (const fn of [...listeners]) {
    if (!listeners.has(fn)) continue;
    try {
      fn(state);
    } catch (err) {
      // One square that can't be drawn must not leave the others on yesterday.
      console.error('Could not show a change', err);
    }
  }
}

let day = today();
/** Cheap day-rollover check. The shell calls this at midnight, every 30 s, and whenever the app is shown or used. */
export function checkDayRollover(): void {
  const now = today();
  if (now !== day) {
    day = now;
    notify();
  }
}
