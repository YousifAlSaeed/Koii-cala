import { plural } from '../calendar/format';
import { doneOn, levelOf, monthMarks, namedRows, WEEKS, weeksUntil } from '../core/consistency';
import { addDays, today } from '../core/dates';
import { goodDate, monthShort } from '../core/good';
import { getState, subscribe } from '../core/store';
import type { DateKey, Mount } from '../core/types';

const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' });

/** A year of days, a column for each week. The more of a day's hobbies are done, the brighter its square. */
export const mountConsistency: Mount = (root) => {
  root.innerHTML = `
    <div class="con">
      <header class="con-head"><h2>Consistency</h2><p class="con-count"><b></b><span> in the last year</span></p></header>
      <div class="con-scroll">
        <div class="con-year">
          <div class="con-months" aria-hidden="true"></div>
          <div class="con-names" aria-hidden="true"></div>
          <div class="con-days" tabindex="0" role="group"></div>
        </div>
      </div>
      <footer class="con-foot">
        <p class="con-says" aria-live="polite"></p>
        <span class="con-key" aria-hidden="true">None${[0, 1, 2, 3, 4].map((level) => `<i data-level="${level}"></i>`).join('')}All</span>
      </footer>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const scroll = $('.con-scroll');
  const grid = $('.con-days');
  const says = $('.con-says');

  let day = '';
  let weekStart = -1;
  /** From the first square to today. */
  let days: DateKey[] = [];
  /** The square that the mouse or the arrow keys are on. */
  let at: number | undefined;

  /** The squares themselves, again on a new day. */
  function draw() {
    const start = getState().settings.weekStart;
    if (day === today() && weekStart === start) return;
    day = today();
    weekStart = start;
    at = undefined;
    const weeks = weeksUntil(day, start);
    days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(weeks[Math.floor(i / 7)], i % 7)).filter((d) => d <= day);
    grid.replaceChildren(...days.map(() => document.createElement('i')));
    $('.con-months').replaceChildren(
      ...monthMarks(weeks).map(({ week, day: first }) => {
        const name = document.createElement('span');
        name.textContent = monthShort(first.slice(0, 7));
        name.style.gridColumn = String(week + 1);
        return name;
      }),
    );
    $('.con-names').replaceChildren(
      ...namedRows(weeks[0]).map(({ row, day: first }) => {
        const name = document.createElement('span');
        name.textContent = weekday.format(new Date(`${first}T12:00`));
        name.style.gridRow = String(row + 1);
        return name;
      }),
    );
    toEnd();
  }

  /** In a narrow window the year is wider than the panel. Today is what matters. */
  const toEnd = () => (scroll.scrollLeft = scroll.scrollWidth);

  function tell() {
    const s = getState();
    const shown = days[at ?? days.length - 1];
    const { done, due } = doneOn(s, shown);
    const names = (s.hobbyLog[shown] ?? []).flatMap((id) => s.hobbies.find((h) => h.id === id)?.name ?? []);
    const date = document.createElement('b');
    date.textContent = shown === day ? 'Today' : goodDate(shown, day);
    const list = document.createElement('span');
    list.dir = 'auto';
    list.textContent = names.join(', ');
    if (!due) says.replaceChildren(date, 'No hobbies yet');
    else if (!done) says.replaceChildren(date, shown === day ? `0 of ${due} done` : 'Nothing done');
    else says.replaceChildren(date, `${done === due ? 'All' : `${done} of`} ${due} done`, list);
  }

  function render() {
    const first = !grid.children.length;
    const before = day;
    draw();
    const s = getState();
    let full = 0;
    days.forEach((d, i) => {
      const level = levelOf(doneOn(s, d));
      if (level === 4) full++;
      const square = grid.children[i] as HTMLElement;
      const was = Number(square.dataset.level ?? 0);
      if (square.dataset.level === String(level)) return;
      square.dataset.level = String(level);
      // Lights up when something is ticked, not when the page opens.
      if (first || before !== day) return;
      square.classList.remove('is-lit');
      if (level <= was) return;
      void square.offsetWidth; // starts the animation over
      square.classList.add('is-lit');
    });
    grid.lastElementChild!.classList.add('is-today');
    $('.con-count b').textContent = plural(full, 'full day');
    grid.setAttribute('aria-label', `The last year, ${plural(full, 'full day')}. Use the arrow keys to look at a day.`);
    tell();
  }

  function look(i: number | undefined) {
    if (i === at) return;
    if (at !== undefined) grid.children[at]?.classList.remove('is-at');
    at = i;
    if (i !== undefined) grid.children[i].classList.add('is-at');
    tell();
  }
  const indexOf = (target: EventTarget | null) => {
    const i = target === grid ? -1 : [...grid.children].indexOf(target as Element);
    return i < 0 ? undefined : i;
  };
  // Between two squares it stays on the last one, so the line does not flicker.
  grid.addEventListener('pointerover', (e) => {
    const i = indexOf(e.target);
    if (i !== undefined) look(i);
  });
  grid.addEventListener('pointerleave', () => look(undefined));
  grid.addEventListener('blur', () => look(undefined));
  grid.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    const next = at === undefined ? days.length - 1 : at + step;
    look(Math.min(days.length - 1, Math.max(0, next)));
    grid.children[at!].scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  render();
  const size = new ResizeObserver(toEnd);
  size.observe(scroll);
  const off = subscribe(render);
  return () => {
    off();
    size.disconnect();
    root.replaceChildren();
  };
};
