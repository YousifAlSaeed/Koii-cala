import { getState, update } from '../core/store';
import { today } from '../core/dates';
import { skipPastReminder } from '../core/reminders';
import type { CalEvent, DateKey } from '../core/types';
import { el } from './dom';

const REMINDERS: [minutes: number | null, label: string][] = [
  [null, 'None'],
  [0, 'At the time'],
  [10, '10 minutes before'],
  [30, '30 minutes before'],
  [60, '1 hour before'],
  [1440, '1 day before'],
];
const ALL_DAY_REMINDERS: typeof REMINDERS = [
  [null, 'None'],
  [0, 'On the day at 9:00'],
  [1440, '1 day before at 9:00'],
];

export const reminderLabel = (e: CalEvent) =>
  (e.time === null ? ALL_DAY_REMINDERS : REMINDERS).find(([m]) => m === e.remindBefore)?.[1] ?? '';

export function newEvent(date: DateKey): CalEvent {
  const hour = date === today() ? Math.min(23, new Date().getHours() + 1) : 9;
  return {
    id: crypto.randomUUID(),
    title: '',
    date,
    time: `${String(hour).padStart(2, '0')}:00`,
    notes: '',
    remindBefore: 10,
  };
}

export interface PlanForm {
  isNew: boolean;
  isDirty(): boolean;
  read(): CalEvent;
  setDate(date: DateKey): void;
  focus(): void;
}

/** Add or edit one plan. `values` may be an unsaved draft of `event`. */
export function openForm(
  root: HTMLElement,
  event: CalEvent,
  values: CalEvent,
  done: (saved: CalEvent | null) => void,
): PlanForm {
  const isNew = !getState().events.some((e) => e.id === event.id);
  root.innerHTML = `
    <form class="plan-form" novalidate>
      <h2>${isNew ? 'New plan' : 'Edit plan'}</h2>
      <label class="field"><span>Title</span><input name="title" type="text" maxlength="200" dir="auto" autocomplete="off" /></label>
      <label class="field"><span>Date</span><input name="date" type="date" min="1900-01-01" max="9999-12-31" /></label>
      <div class="field-row">
        <label class="field"><span>Time</span><input name="time" type="time" /></label>
        <label class="check"><input name="allDay" type="checkbox" /><span>All day</span></label>
      </div>
      <label class="field"><span>Reminder</span><select name="remind"></select></label>
      <p class="field-hint" hidden>Event reminders are switched off in Settings.</p>
      <label class="field"><span>Notes</span><textarea name="notes" rows="3" maxlength="2000" dir="auto"></textarea></label>
      <p class="field-error" id="plan-error" role="alert"></p>
      <div class="form-actions">
        <button class="btn btn-main" type="submit">${isNew ? 'Add plan' : 'Save'}</button>
        <button class="btn" type="button" data-act="cancel">Cancel</button>
      </div>
    </form>`;
  const form = root.querySelector('form')!;
  const field = <T extends HTMLElement = HTMLInputElement>(name: string) => form.elements.namedItem(name) as unknown as T;
  const title = field('title');
  const date = field('date');
  const time = field('time');
  const allDay = field('allDay');
  const remind = field<HTMLSelectElement>('remind');
  const notes = field<HTMLTextAreaElement>('notes');
  const error = form.querySelector<HTMLElement>('.field-error')!;

  function showReminders(selected: number | null) {
    const options = allDay.checked ? ALL_DAY_REMINDERS : REMINDERS;
    // Minutes before mean little for an all-day plan, so they become "on the day".
    const value = options.some(([m]) => m === selected) ? selected : 0;
    remind.replaceChildren(
      ...options.map(([minutes, label]) => {
        const option = el('option', '', label);
        option.value = String(minutes);
        option.selected = minutes === value;
        return option;
      }),
    );
    showHint();
  }
  const remindValue = () => (remind.value === 'null' ? null : Number(remind.value));
  const showHint = () => {
    form.querySelector<HTMLElement>('.field-hint')!.hidden =
      remindValue() === null || getState().settings.eventReminders;
  };

  title.value = values.title;
  date.value = values.date;
  time.value = values.time ?? '09:00';
  allDay.checked = values.time === null;
  time.disabled = allDay.checked;
  notes.value = values.notes;
  showReminders(values.remindBefore);

  const read = (): CalEvent => ({
    id: event.id,
    title: title.value.trim(),
    date: date.value,
    time: allDay.checked ? null : time.value,
    notes: notes.value.trim(),
    remindBefore: remindValue(),
  });

  allDay.addEventListener('change', () => {
    time.disabled = allDay.checked;
    showReminders(remindValue());
  });
  remind.addEventListener('change', showHint);

  function problem(): [HTMLInputElement, string] | null {
    if (!title.value.trim()) return [title, 'Give the plan a title.'];
    if (!date.value || !date.validity.valid) return [date, 'Pick a date.'];
    if (!allDay.checked && !time.value) return [time, 'Pick a time, or tick All day.'];
    return null;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const found = problem();
    for (const input of [title, date, time]) {
      const bad = input === found?.[0];
      input.setAttribute('aria-invalid', String(bad));
      if (bad) input.setAttribute('aria-describedby', 'plan-error');
      else input.removeAttribute('aria-describedby');
    }
    error.textContent = found?.[1] ?? '';
    if (found) {
      found[0].focus();
      return;
    }
    const saved = read();
    skipPastReminder(saved, Date.now());
    update((s) => {
      const i = s.events.findIndex((other) => other.id === saved.id);
      if (i < 0) s.events.push(saved);
      else s.events[i] = saved;
    });
    done(saved);
  });
  form.querySelector('[data-act="cancel"]')!.addEventListener('click', () => done(null));
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') done(null);
  });

  return {
    isNew,
    isDirty: () => {
      const now = read();
      // A new plan's date follows the selected day, so it alone is not the user's work.
      return JSON.stringify({ ...now, date: isNew ? '' : now.date }) !== JSON.stringify({ ...event, date: isNew ? '' : event.date });
    },
    read,
    setDate: (key) => {
      date.value = key;
    },
    focus: () => title.focus(),
  };
}
