import { today } from './dates';
import { platform } from './platform';
import { MAX_CUPS, MIN_CUPS, type AppState, type Settings } from './types';

export function defaultState(): AppState {
  return {
    version: 1,
    settings: {
      cupsGoal: 8,
      windowLayer: 'normal',
      compact: false,
      quality: 'balanced',
      waterReminders: true,
      dayStartHour: 9,
      dayEndHour: 22,
      eventReminders: true,
      autostart: false,
      weekStart: 0,
    },
    hobbies: [],
    hobbyLog: {},
    water: {},
    events: [],
  };
}

export const clampCups = (n: number) =>
  Math.min(MAX_CUPS, Math.max(MIN_CUPS, Math.round(Number.isFinite(n) ? n : MIN_CUPS)));

type Listener = (state: Readonly<AppState>) => void;

let state = defaultState();
const listeners = new Set<Listener>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Set when the save file could not be read, so it is never overwritten with blanks. */
let writable = false;

export const getState = (): Readonly<AppState> => state;

export async function loadState(): Promise<void> {
  const raw = await platform.loadState();
  if (raw) {
    const saved = JSON.parse(raw) as Partial<AppState>;
    const base = defaultState();
    state = { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
    state.settings.cupsGoal = clampCups(state.settings.cupsGoal);
  }
  writable = true;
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
  for (const fn of [...listeners]) fn(state);
}

let day = today();
/** Cheap day-rollover check. Shell calls this every 30 s and whenever the app is shown. */
export function checkDayRollover(): void {
  const now = today();
  if (now !== day) {
    day = now;
    notify();
  }
}
