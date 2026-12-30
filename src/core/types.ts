/** Local calendar day, always "YYYY-MM-DD" in the PC's own time zone. */
export type DateKey = string;

export type WindowLayer = 'normal' | 'pinned' | 'top';
export type PondQuality = 'eco' | 'balanced' | 'high';

export type Theme = 'dark' | 'light';

export interface Settings {
  /** What the greeting calls the user. Empty means their username on this computer. */
  name: string;
  /** Cups that add up to a full day of water. Never below MIN_CUPS. */
  cupsGoal: number;
  /** Water to drink in a day, in milliliters. One cup is this divided by cupsGoal. */
  waterMl: number;
  /** Books to finish in a year. */
  bookGoal: number;
  /** normal = regular window, pinned = stays behind other windows, top = always above. */
  windowLayer: WindowLayer;
  /** Small desktop widget layout. Independent of windowLayer. */
  compact: boolean;
  quality: PondQuality;
  /** The night blue the app began with, or the light blue of pond water. */
  theme: Theme;
  waterReminders: boolean;
  /** Waking hours used to judge whether the day's water is on pace, 0-23. */
  dayStartHour: number;
  dayEndHour: number;
  eventReminders: boolean;
  autostart: boolean;
  /** 0 = Sunday, 1 = Monday, 6 = Saturday */
  weekStart: 0 | 1 | 6;
}

export interface Hobby {
  id: string;
  name: string;
  createdOn: DateKey;
  /** Which color its card has. Without one, colors go round in the order hobbies were added. */
  color?: number;
  /** Removed hobbies are archived, so past days keep their XP. */
  archived: boolean;
}

export interface WaterDay {
  cups: number;
  /** Goal on that day, so changing the goal does not rewrite history. */
  goal: number;
}

export interface Book {
  id: string;
  title: string;
  /** Can be empty. */
  author: string;
  pages: number;
  /** The page the reader is on, 0 before they start. */
  page: number;
  color: number;
  shelf: 'next' | 'reading' | 'finished';
  /** Only on finished books. */
  finishedOn?: DateKey;
}

/** Something good that happened, kept as a folded star. */
export interface GoodThing {
  id: string;
  text: string;
  /** The day it was written. */
  on: DateKey;
  color: number;
}

/** One of up to three goals for the year. */
export interface Goal {
  id: string;
  text: string;
  /** Which of the three places it stands in, from 0 to 2. */
  place: number;
  createdOn: DateKey;
  /** Only on goals that are reached. */
  doneOn?: DateKey;
}

/** A picture on the vision board. The picture itself is a file of its own, see savePicture in platform.ts. */
export interface Picture {
  id: string;
  /** Can be empty. */
  caption: string;
  /** Its width for each unit of height. */
  ratio: number;
}

export interface CalEvent {
  id: string;
  title: string;
  date: DateKey;
  /** "HH:MM" 24h, or null for all-day. */
  time: string | null;
  notes: string;
  /** Minutes before `time`; null = no reminder. All-day events are reminded at 09:00. */
  remindBefore: number | null;
}

export interface AppState {
  version: 1;
  settings: Settings;
  hobbies: Hobby[];
  /** Hobby ids completed on each day. XP and streaks are derived from this. */
  hobbyLog: Record<DateKey, string[]>;
  /** How many hobbies there were on each day that has any done. */
  hobbyDue: Record<DateKey, number>;
  water: Record<DateKey, WaterDay>;
  /** Hours slept, by the day the sleeper woke up. A day that was not logged is left out. */
  sleep: Record<DateKey, number>;
  events: CalEvent[];
  /** In the order they reached their shelf. */
  books: Book[];
  /** The day the app was first used. The first jar of good things is of this month. */
  startedOn: DateKey;
  /** In the order they were written. */
  goodThings: GoodThing[];
  /** Years of good things that were saved as a PDF. */
  goodYears: number[];
  /** Also those reached in earlier years, which no longer show. */
  goals: Goal[];
  /** In the order they were pinned up. */
  pictures: Picture[];
  /** The id of the plan the user chose to count down to. Without one, or once its day has passed, it is the next plan. */
  countTo?: string;
}

/** Everything the pond renderer needs to know. Derived in core/progression.ts. */
export interface PondLook {
  level: number;
  /** 0 = murky and neglected, 1 = crystal clear. */
  clarity: number;
  koi: number;
  lilyPads: number;
  lotus: number;
  /** 0-1 density of ambient extras. */
  petals: number;
  fireflies: number;
}

/** Every screen or panel: fills `root`, returns a cleanup function. */
export type Mount = (root: HTMLElement) => () => void;

export const MAX_NAME = 40;
export const MIN_CUPS = 5;
export const MAX_CUPS = 30;
export const USUAL_ML = 2000;
export const MIN_ML = 1000;
export const MAX_ML = 5000;
export const STEP_ML = 250;
export const SLEEP_GOAL = 8;
export const MAX_SLEEP = 12;
/** Sleep is logged to the half hour. */
export const STEP_SLEEP = 0.5;
export const USUAL_BOOK_GOAL = 24;
export const MAX_BOOK_GOAL = 999;
