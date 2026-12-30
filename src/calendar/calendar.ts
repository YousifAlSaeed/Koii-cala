import { today } from '../core/dates';
import { getState, subscribe } from '../core/store';
import type { CalEvent, DateKey, Mount } from '../core/types';
import { createDayPanel, hasDraft } from './day-panel';
import { el, icons, userText } from './dom';
import { byTime, formatFullDay, formatMonth, formatWeekday, plural } from './format';
import { addMonths, monthGrid, monthStart, moveDay, sameMonth, WEEKS } from './month';

/** Must match .cal-titles li and the space above them in calendar.css. */
const LINE = 18;
const ABOVE_LINES = 38;

export const mountCalendar: Mount = (root) => {
  const cells = (role: string, className: string) => `<div role="${role}" class="${className}"></div>`.repeat(7);
  root.innerHTML = `
    <div class="cal">
      <section class="panel cal-month" aria-label="Month">
        <header class="cal-head">
          <h1 id="cal-title" aria-live="polite"></h1>
          <button class="btn" data-act="today">Today</button>
          <button class="icon-btn" data-act="previous" title="Previous month" aria-label="Previous month">${icons.previous}</button>
          <button class="icon-btn" data-act="next" title="Next month" aria-label="Next month">${icons.next}</button>
        </header>
        <div class="cal-grid" role="grid" aria-labelledby="cal-title">
          <div role="row" class="cal-weekdays">${cells('columnheader', 'cal-weekday')}</div>
          ${`<div role="row" class="cal-week">${cells('gridcell', 'cal-day')}</div>`.repeat(WEEKS)}
        </div>
      </section>
      <aside class="panel cal-side" aria-label="Selected day"></aside>
    </div>`;
  const heading = root.querySelector('h1')!;
  const grid = root.querySelector<HTMLElement>('.cal-grid')!;
  const weekdays = [...grid.querySelectorAll<HTMLElement>('.cal-weekday')];
  const dayCells = [...grid.querySelectorAll<HTMLElement>('.cal-day')];

  let selected = hasDraft() || today();
  let month = monthStart(selected);
  let days: DateKey[] = [];
  let lines = 2;

  const cellOf = (day: DateKey) => dayCells[days.indexOf(day)];
  const side = createDayPanel(root.querySelector<HTMLElement>('.cal-side')!, selected, (saved) => {
    if (saved) select(saved.date);
    cellOf(selected)?.focus();
  });

  function render() {
    const state = getState();
    const { weekStart, cupsGoal } = state.settings;
    const now = today();
    days = monthGrid(month, weekStart);
    heading.textContent = formatMonth(month);
    weekdays.forEach((cell, i) => {
      const name = formatWeekday(days[i]);
      cell.textContent = name.slice(0, 3);
      cell.setAttribute('aria-label', name);
    });

    const plansByDay = new Map<DateKey, CalEvent[]>();
    for (const e of state.events) {
      const plans = plansByDay.get(e.date);
      if (plans) plans.push(e);
      else plansByDay.set(e.date, [e]);
    }

    dayCells.forEach((cell, i) => {
      const day = days[i];
      const isToday = day === now;
      const plans = (plansByDay.get(day) ?? []).sort(byTime);
      const hobbies = state.hobbyLog[day]?.length ?? 0;
      const water = state.water[day];
      const watered = !!water && water.cups >= (isToday ? cupsGoal : water.goal);

      const top = el('div', 'cal-top');
      top.append(el('span', 'cal-num', String(Number(day.slice(8)))));
      if (hobbies) top.append(mark(icons.hobby, 'is-hobby', `${plural(hobbies, 'hobby', 'hobbies')} done`));
      if (watered) top.append(mark(icons.water, 'is-water', 'Water goal reached'));

      const titles = el('ul', 'cal-titles');
      const shown = plans.length > lines ? plans.slice(0, lines - 1) : plans;
      for (const plan of shown) {
        const item = userText('li', '', plan.title);
        item.title = plan.title;
        titles.append(item);
      }
      if (shown.length < plans.length) titles.append(el('li', 'cal-more', `+${plans.length - shown.length} more`));

      cell.replaceChildren(top, titles);
      cell.classList.toggle('is-outside', !sameMonth(day, month));
      if (isToday) cell.setAttribute('aria-current', 'date');
      else cell.removeAttribute('aria-current');
      cell.setAttribute(
        'aria-label',
        [
          formatFullDay(day),
          isToday && 'today',
          plans.length && `${plural(plans.length, 'plan')}: ${plans.map((p) => p.title).join(', ')}`,
          hobbies && `${plural(hobbies, 'hobby', 'hobbies')} done`,
          watered && 'water goal reached',
        ]
          .filter(Boolean)
          .join(', '),
      );
    });
    renderSelection();
  }

  function mark(icon: string, className: string, label: string) {
    const span = el('span', `cal-mark ${className}`);
    span.innerHTML = icon;
    span.title = label;
    return span;
  }

  // Kept apart from render() so a click does not replace what is under the pointer before a double-click.
  function renderSelection() {
    dayCells.forEach((cell, i) => {
      const on = days[i] === selected;
      cell.setAttribute('aria-selected', String(on));
      cell.tabIndex = on ? 0 : -1;
    });
  }

  function select(day: DateKey, showMonth = true) {
    selected = day;
    side.select(day);
    if (showMonth && !sameMonth(day, month)) {
      month = monthStart(day);
      render();
    } else {
      renderSelection();
    }
  }

  root.querySelector('.cal-head')!.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'today') select(today());
    // From the month on show, which can differ from the selected day's month.
    if (act === 'previous') select(addMonths(month.slice(0, 8) + selected.slice(8), -1));
    if (act === 'next') select(addMonths(month.slice(0, 8) + selected.slice(8), 1));
  });

  const clickedDay = (e: Event) => days[dayCells.indexOf((e.target as Element).closest<HTMLElement>('.cal-day')!)];
  grid.addEventListener('click', (e) => {
    const day = clickedDay(e);
    // Days of the neighbouring months are selected in place, so nothing jumps under a double-click.
    if (day) select(day, false);
  });
  grid.addEventListener('dblclick', (e) => {
    if (clickedDay(e)) side.add();
  });
  grid.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const to = moveDay(selected, e.key, getState().settings.weekStart);
    if (e.key !== 'Enter' && !to) return;
    // Also keeps the Enter from landing in the form it opens.
    e.preventDefault();
    if (to) {
      select(to);
      cellOf(to).focus();
    } else {
      side.add();
    }
  });

  const sizes = new ResizeObserver(() => {
    const fit = Math.max(1, Math.floor((dayCells[0].clientHeight - ABOVE_LINES) / LINE));
    if (fit !== lines) {
      lines = fit;
      render();
    }
  });
  sizes.observe(grid);

  render();
  let now = today();
  const off = subscribe(() => {
    const was = now;
    now = today();
    // Someone looking at today still is after midnight. A plan being written keeps its day.
    const follows = was !== now && selected === was && !side.isWriting();
    if (follows) {
      const focused = document.activeElement === cellOf(was);
      if (sameMonth(was, month)) month = monthStart(now);
      selected = now;
      side.select(now);
      render();
      if (focused) cellOf(now)?.focus();
    } else render();
    side.refresh();
  });

  return () => {
    off();
    sizes.disconnect();
    side.destroy();
    root.replaceChildren();
  };
};
