import { fromKey, today } from '../core/dates';
import { averageSleep, clampSleep, sleepGap, sleepText, weekOf } from '../core/sleep';
import { getState, subscribe, update, updateSettings } from '../core/store';
import { MAX_SLEEP, SLEEP_GOAL, STEP_SLEEP, type DateKey, type Mount, type Settings } from '../core/types';
import { anchorPopup } from './popup';
import { stars } from './stars';

// The dial is the upper half of a circle around (100, 100): 0 hours on the left, MAX_SLEEP on the right.
const R = 82;
const ARC = `M${100 - R} 100A${R} ${R} 0 0 1 ${100 + R} 100`;
const LENGTH = Math.PI * R;
const MOON = 18;
const onDial = (hours: number, r = R) => {
  const a = (hours / MAX_SLEEP) * Math.PI;
  return [100 - Math.cos(a) * r, 100 - Math.sin(a) * r].map((v) => v.toFixed(1));
};

/** A dot for each hour, inside the arc. The goal's is larger and gold. */
const DOTS = Array.from({ length: MAX_SLEEP + 1 }, (_, hour) => {
  const [x, y] = onDial(hour, 68);
  return hour === SLEEP_GOAL
    ? `<circle class="sleep-goal" cx="${x}" cy="${y}" r="2.5"/>`
    : `<circle class="sleep-dot" cx="${x}" cy="${y}" r="1.1"/>`;
}).join('');

const WEEK_STARTS: [Settings['weekStart'], string][] = [[0, 'Sunday'], [1, 'Monday'], [6, 'Saturday']];
const weekday = (day: DateKey, weekday: 'narrow' | 'long') => fromKey(day).toLocaleDateString('en', { weekday });

/** Hours slept on each day of this week: a moon that slides along a half circle, and a pill for each day under it. */
export const mountSleep: Mount = (root) => {
  root.innerHTML = `
    <div class="sleep">
      ${stars(24, 19)}${stars(14, 77)}
      <header class="sleep-head">
        <h2>Sleep</h2>
        <span class="sleep-gap"></span>
        <button type="button" class="panel-icon panel-open" popovertarget="sleep-settings" title="Sleep settings" aria-label="Sleep settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/></svg></button>
      </header>
      <div class="sleep-box">
        <div class="sleep-dial" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="${MAX_SLEEP}">
          <svg viewBox="-10 -6 220 122" aria-hidden="true">
            <defs>
              <linearGradient id="sleep-arc-fill" gradientUnits="userSpaceOnUse" x1="${100 - R}" x2="${100 + R}"><stop stop-color="#9b80e2"/><stop offset="0.52" stop-color="#ecd0bb"/></linearGradient>
              <radialGradient id="sleep-moon-fill" cx="0.35" cy="0.3" r="0.9"><stop stop-color="#fcfbff"/><stop offset="1" stop-color="#c3bde8"/></radialGradient>
            </defs>
            <path class="sleep-track" d="${ARC}"/>
            <path class="sleep-arc" d="${ARC}"/>
            ${DOTS}
            <text class="sleep-hours" x="100" y="82"><tspan class="sleep-number"></tspan><tspan class="sleep-unit" dx="1">h</tspan></text>
            <text class="sleep-hint" x="100" y="100"></text>
            <g class="sleep-moon">
              <circle r="${MOON * 1.9}" fill="#fff" opacity="0.09"/>
              <circle r="${MOON * 1.45}" fill="#fff" opacity="0.14"/>
              <circle r="${MOON}" fill="url(#sleep-moon-fill)"/>
              <g fill="#9a93c9" transform="scale(${MOON / 22})"><circle cx="-6.6" cy="-4.4" r="4.4" opacity="0.45"/><circle cx="6.2" cy="5.5" r="5.9" opacity="0.4"/><circle cx="7.5" cy="-11" r="3.5" opacity="0.3"/><circle cx="-5.5" cy="11" r="2.9" opacity="0.35"/></g>
            </g>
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
        <p class="lib-says sleep-average"></p>
        <div class="lib-actions"><button type="button" class="home-btn sleep-clear"></button></div>
      </div>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const dial = $<HTMLElement>('.sleep-dial');
  const drawing = $<SVGSVGElement>('.sleep-dial svg');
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
    // In drawing units, from the middle of the circle.
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(drawing.getScreenCTM()!.inverse());
    const x = at.x - 100;
    const y = 100 - at.y;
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
    if (e.button || far < R - MOON || far > R + MOON) return;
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
    $('.sleep-moon').setAttribute('transform', `translate(${onDial(hours ?? 0).join(' ')})`);
    $('.sleep-arc').setAttribute('stroke-dasharray', `${((hours ?? 0) / MAX_SLEEP) * LENGTH} ${2 * LENGTH}`);
    $('.sleep-number').textContent = hours === undefined ? '–' : String(hours);
    $('.sleep-unit').textContent = hours === undefined ? '' : 'h';
    $('.sleep-hint').textContent = chosen === now ? 'Drag the moon' : name;
    $('.sleep-gap').textContent = sleepGap(hours);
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
        return `<button type="button" data-day="${day}" style="--full:${Math.min(1, (hours ?? 0) / SLEEP_GOAL) * 100}%" aria-pressed="${day === chosen}" aria-label="${says}" title="${says}"${day === now ? ' class="is-today" aria-current="date"' : ''}${day > now ? ' disabled' : ''}><i></i><span>${weekday(day, 'narrow')}</span></button>`;
      })
      .join('');
    if (focused) week.querySelector<HTMLElement>(`[data-day="${focused}"]`)?.focus();

    const average = averageSleep(sleep, days);
    $('.sleep-average').textContent = average === null ? 'Nothing logged this week yet.' : `This week you slept ${Number(average.toFixed(1))} hours a day on average.`;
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
