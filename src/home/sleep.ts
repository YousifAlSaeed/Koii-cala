import { fromKey, today } from '../core/dates';
import { averageSleep, clampSleep, sleepText, weekOf } from '../core/sleep';
import { getState, subscribe, update, updateSettings } from '../core/store';
import { MAX_SLEEP, SLEEP_GOAL, STEP_SLEEP, type DateKey, type Mount, type Settings } from '../core/types';
import { anchorPopup } from './popup';

// The dial is the upper half of a circle around (100, 100): 0 hours on the left, MAX_SLEEP on the right.
const R = 82;
const ARC = `M${100 - R} 100A${R} ${R} 0 0 1 ${100 + R} 100`;
const LENGTH = Math.PI * R;
const onDial = (hours: number) => {
  const a = (hours / MAX_SLEEP) * Math.PI;
  return [100 - Math.cos(a) * R, 100 - Math.sin(a) * R].map((v) => v.toFixed(1));
};
const [goalX, goalY] = onDial(SLEEP_GOAL);

const WEEK_STARTS: [Settings['weekStart'], string][] = [[0, 'Sunday'], [1, 'Monday'], [6, 'Saturday']];
const weekday = (day: DateKey, weekday: 'narrow' | 'long') => fromKey(day).toLocaleDateString('en', { weekday });

/** Hours slept on each day of this week: a half-circle slider, and one letter for each day under it. */
export const mountSleep: Mount = (root) => {
  root.innerHTML = `
    <div class="sleep">
      <header class="sleep-head">
        <h2>Sleep</h2>
        <span class="sleep-average"></span>
        <button type="button" class="panel-icon panel-open" popovertarget="sleep-settings" title="Sleep settings" aria-label="Sleep settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/></svg></button>
      </header>
      <div class="sleep-box">
        <div class="sleep-dial" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="${MAX_SLEEP}">
          <svg viewBox="0 0 200 116" aria-hidden="true">
            <path class="sleep-track" d="${ARC}"/>
            <path class="sleep-arc" d="${ARC}"/>
            <circle class="sleep-goal" cx="${goalX}" cy="${goalY}" r="3.5"><title>Goal: ${SLEEP_GOAL} hours</title></circle>
            <circle class="sleep-knob" r="13"/>
            <text class="sleep-day" x="100" y="50"></text>
            <text class="sleep-hours" x="100" y="89"></text>
            <text class="sleep-of" x="100" y="109">of ${SLEEP_GOAL} hours</text>
          </svg>
        </div>
      </div>
      <div class="sleep-week" role="group" aria-label="Days of this week"></div>
      <div class="lib-card panel-popup" id="sleep-settings" popover role="dialog" aria-label="Sleep settings">
        <label id="sleep-week-label">The week starts on</label>
        <div class="lib-pick" role="radiogroup" aria-labelledby="sleep-week-label">
          ${WEEK_STARTS.map(([value, name]) => `<label><input type="radio" name="sleep-week" value="${value}">${name}</label>`).join('')}
        </div>
        <p class="lib-says">This changes the calendar's week too.</p>
        <div class="lib-actions"><button type="button" class="home-btn sleep-clear"></button></div>
      </div>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const dial = $<HTMLElement>('.sleep-dial');
  const week = $<HTMLElement>('.sleep-week');
  const card = $<HTMLElement>('#sleep-settings');
  const clear = $<HTMLButtonElement>('.sleep-clear');

  let now = today();
  let chosen = now;
  /** Hours under the pointer while dragging. Saved on release. */
  let dragged: number | null = null;

  function save(day: DateKey, hours: number | null) {
    update((s) => {
      if (hours === null) delete s.sleep[day];
      else s.sleep[day] = clampSleep(hours);
    });
  }

  // --- The dial ---
  function hoursAt(e: PointerEvent): { hours: number; far: number } {
    const box = dial.getBoundingClientRect();
    // In drawing units, from the middle of the circle.
    const x = ((e.clientX - box.left) * 200) / box.width - 100;
    const y = 100 - ((e.clientY - box.top) * 200) / box.width;
    // Below the half circle, the nearer end counts.
    const turn = y > 0 ? Math.atan2(y, -x) / Math.PI : Number(x > 0);
    return { hours: turn * MAX_SLEEP, far: Math.hypot(x, y) };
  }
  function drag(hours: number) {
    dragged = clampSleep(hours);
    drawDial();
  }
  dial.addEventListener('pointerdown', (e) => {
    const { hours, far } = hoursAt(e);
    // Only the ring slides, not the number in the middle.
    if (e.button || far < R - 20 || far > R + 20) return;
    dial.setPointerCapture(e.pointerId);
    drag(hours);
  });
  dial.addEventListener('pointermove', (e) => {
    if (dragged !== null) drag(hoursAt(e).hours);
  });
  dial.addEventListener('pointerup', () => {
    if (dragged === null) return;
    const hours = dragged;
    dragged = null;
    save(chosen, hours);
  });
  dial.addEventListener('pointercancel', () => {
    dragged = null;
    drawDial();
  });
  dial.addEventListener('keydown', (e) => {
    const hours = getState().sleep[chosen] ?? 0;
    const to = {
      ArrowUp: hours + STEP_SLEEP, ArrowRight: hours + STEP_SLEEP, ArrowDown: hours - STEP_SLEEP, ArrowLeft: hours - STEP_SLEEP,
      PageUp: hours + 1, PageDown: hours - 1, Home: 0, End: MAX_SLEEP,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    save(chosen, to);
  });

  // --- The week and settings ---
  week.addEventListener('click', (e) => {
    const day = (e.target as Element).closest<HTMLElement>('[data-day]')?.dataset.day;
    if (!day) return;
    chosen = day;
    render();
    week.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
  });
  card.addEventListener('change', (e) => updateSettings({ weekStart: Number((e.target as HTMLInputElement).value) as Settings['weekStart'] }));
  clear.addEventListener('click', () => {
    save(chosen, null);
    card.hidePopover();
  });
  const unanchor = anchorPopup(card, $<HTMLElement>('.panel-open'));

  function drawDial() {
    const hours = dragged ?? getState().sleep[chosen];
    const name = chosen === now ? 'Today' : weekday(chosen, 'long');
    const [x, y] = onDial(hours ?? 0);
    $('.sleep-knob').setAttribute('cx', x);
    $('.sleep-knob').setAttribute('cy', y);
    $('.sleep-arc').setAttribute('stroke-dasharray', `${((hours ?? 0) / MAX_SLEEP) * LENGTH} ${2 * LENGTH}`);
    $('.sleep-day').textContent = name;
    $('.sleep-hours').textContent = hours === undefined ? '–' : String(hours);
    dial.classList.toggle('is-empty', !hours);
    dial.setAttribute('aria-label', `Hours slept, ${name}`);
    dial.setAttribute('aria-valuenow', String(hours ?? 0));
    dial.setAttribute('aria-valuetext', hours === undefined ? 'Not logged' : `${sleepText(hours)} of ${SLEEP_GOAL}`);
  }

  function render() {
    const { sleep, settings } = getState();
    if (now !== today()) {
      if (chosen === now) chosen = today();
      now = today();
    }
    const days = weekOf(now, settings.weekStart);
    // A new week, or another first day, can leave the chosen day outside.
    if (!days.includes(chosen)) chosen = now;

    const focused = (document.activeElement as HTMLElement | null)?.dataset?.day;
    week.innerHTML = days
      .map((day) => {
        const hours = sleep[day];
        const says = `${weekday(day, 'long')}, ${hours === undefined ? 'not logged' : sleepText(hours)}`;
        return `<button type="button" data-day="${day}" style="--full:${Math.min(1, (hours ?? 0) / SLEEP_GOAL) * 100}%" aria-pressed="${day === chosen}" aria-label="${says}" title="${says}"${day === now ? ' class="is-today" aria-current="date"' : ''}${day > now ? ' disabled' : ''}><span>${weekday(day, 'narrow')}</span></button>`;
      })
      .join('');
    if (focused) week.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus();

    const average = averageSleep(sleep, days);
    $('.sleep-average').textContent = average === null ? '' : `${Number(average.toFixed(1))} h a day this week`;
    for (const radio of card.querySelectorAll<HTMLInputElement>('input')) radio.checked = Number(radio.value) === settings.weekStart;
    clear.textContent = `Clear ${chosen === now ? 'today' : weekday(chosen, 'long')}`;
    clear.disabled = sleep[chosen] === undefined;
    drawDial();
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    unanchor();
    root.replaceChildren();
  };
};
