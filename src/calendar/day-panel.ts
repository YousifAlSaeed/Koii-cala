import { today } from '../core/dates';
import { getState, update } from '../core/store';
import type { CalEvent, DateKey } from '../core/types';
import { el, icons, userText } from './dom';
import { newEvent, openForm, reminderLabel, type PlanForm } from './form';
import { byTime, formatDay, formatTime, plural } from './format';

const UNDO_MS = 10_000;

/** A half-written plan, kept while the user looks at another screen. */
let draft: { event: CalEvent; values: CalEvent } | undefined;

export const hasDraft = () => draft?.values.date;

/** The calendar opens with the form for a new plan, or with the one that is still half-written. */
export function startPlan(day: DateKey): void {
  const event = newEvent(day);
  draft ??= { event, values: event };
}

export interface DayPanel {
  select(day: DateKey): void;
  refresh(): void;
  /** Whether the form of a plan is open. */
  isWriting(): boolean;
  add(): void;
  destroy(): void;
}

/** The side panel: one day's plans, or the form for one of them. */
export function createDayPanel(root: HTMLElement, day: DateKey, closed: (saved: CalEvent | null) => void): DayPanel {
  let form: PlanForm | undefined;
  let editing: CalEvent | undefined;
  let deleted: CalEvent | undefined;
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  function open(event: CalEvent, values = event) {
    forgetDeleted();
    editing = event;
    form = openForm(root, event, values, (saved) => {
      form = undefined;
      renderDay();
      closed(saved);
    });
    form.focus();
  }

  function forgetDeleted() {
    clearTimeout(undoTimer);
    deleted = undefined;
  }

  function armUndo() {
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => {
      // Not while the user is about to use it.
      if (root.querySelector('.plan-deleted:is(:hover, :focus-within)')) return armUndo();
      deleted = undefined;
      if (!form) renderDay();
    }, UNDO_MS);
  }

  function remove(event: CalEvent) {
    deleted = event;
    armUndo();
    update((s) => {
      s.events = s.events.filter((e) => e.id !== event.id);
    });
    root.querySelector<HTMLElement>('.plan-deleted button')?.focus();
  }

  function restore(event: CalEvent) {
    forgetDeleted();
    update((s) => void s.events.push(event));
    root.querySelector<HTMLElement>(`[data-edit="${event.id}"]`)?.focus();
  }

  function renderDay() {
    const state = getState();
    const isToday = day === today();
    const plans = state.events.filter((e) => e.date === day);
    if (deleted?.date === day) plans.push(deleted);
    plans.sort(byTime);

    const head = el('header', 'day-head');
    head.append(el('h2', '', formatDay(day)));
    if (isToday) head.append(el('p', 'day-today', 'Today'));

    const list = el('ul', 'plans');
    list.append(...plans.map((e) => (e === deleted ? deletedRow(e) : planRow(e))));

    const addButton = el('button', 'btn day-add', 'Add a plan');
    addButton.addEventListener('click', () => open(newEvent(day)));

    const body = el('div', 'day-body');
    body.append(
      plans.length ? list : el('p', 'day-empty', 'Nothing planned. Double-click a day, or press Enter on it, to add a plan.'),
    );
    if (day <= today()) body.append(dayRecord());
    root.replaceChildren(head, body, addButton);
  }

  function planRow(event: CalEvent) {
    const row = el('li', 'plan');
    const text = el('div', 'plan-text');
    text.append(
      el('p', 'plan-time', event.time === null ? 'All day' : formatTime(event.time)),
      userText('p', 'plan-title', event.title),
    );
    if (event.notes) text.append(userText('p', 'plan-notes', event.notes));
    if (event.remindBefore !== null) text.append(el('p', 'plan-remind', `Reminder: ${reminderLabel(event).toLowerCase()}`));

    const button = (icon: string, label: string, act: () => void) => {
      const b = el('button', 'icon-btn');
      b.innerHTML = icon;
      b.title = label;
      b.setAttribute('aria-label', `${label} ${event.title}`);
      b.addEventListener('click', act);
      return b;
    };
    const edit = button(icons.edit, 'Edit', () => open(event));
    edit.dataset.edit = event.id;
    const actions = el('div', 'plan-actions');
    actions.append(edit, button(icons.remove, 'Delete', () => remove(event)));
    row.append(text, actions);
    return row;
  }

  function deletedRow(event: CalEvent) {
    const row = el('li', 'plan plan-deleted');
    const text = el('p', '', 'Deleted ');
    text.setAttribute('role', 'status');
    text.append(userText('bdi', '', event.title));
    const undo = el('button', 'btn', 'Undo');
    undo.addEventListener('click', () => restore(event));
    row.append(text, undo);
    return row;
  }

  /** What was done that day: hobbies and water. */
  function dayRecord() {
    const { hobbies, hobbyLog, water, settings } = getState();
    const done = (hobbyLog[day] ?? []).flatMap((id) => hobbies.find((h) => h.id === id) ?? []);
    const cups = water[day]?.cups ?? 0;
    const goal = day === today() ? settings.cupsGoal : (water[day]?.goal ?? settings.cupsGoal);

    const record = el('dl', 'day-record');
    const names = el('dd');
    if (done.length) names.append(...done.map((h) => userText('span', 'record-hobby', h.name)));
    else names.textContent = day === today() ? 'None yet' : 'None';
    const term = (icon: string, className: string, text: string) => {
      const dt = el('dt', className);
      dt.innerHTML = icon;
      dt.append(text);
      return dt;
    };
    record.append(
      term(icons.hobby, 'is-hobby', 'Hobbies done'),
      names,
      term(icons.water, 'is-water', 'Water'),
      el('dd', '', `${cups} of ${plural(goal, 'cup')}${cups >= goal ? ', goal reached' : ''}`),
    );
    return record;
  }

  if (draft) {
    const { event, values } = draft;
    draft = undefined;
    open(event, values);
  } else {
    renderDay();
  }

  return {
    select(next) {
      if (next === day) return;
      day = next;
      forgetDeleted();
      if (form?.isNew) form.setDate(day);
      else if (!form?.isDirty()) {
        form = undefined;
        renderDay();
      }
    },
    refresh() {
      if (!form) renderDay();
    },
    isWriting: () => !!form,
    add() {
      if (form?.isNew) form.focus();
      else if (!form?.isDirty()) open(newEvent(day));
    },
    destroy() {
      clearTimeout(undoTimer);
      if (form?.isDirty()) draft = { event: editing!, values: form.read() };
    },
  };
}
