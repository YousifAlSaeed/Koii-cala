import { startPlan } from '../calendar/day-panel';
import { el, userText } from '../calendar/dom';
import { formatDay, formatFullDay, formatTime } from '../calendar/format';
import { chosenPlan, comingUp, countedPlan, daysUntil } from '../core/countdown';
import { today } from '../core/dates';
import { getState, subscribe, update } from '../core/store';
import type { CalEvent } from '../core/types';
import { FPS, IDLE_AFTER, IDLE_FPS } from '../pond/pond';
import { anchorPopup } from './popup';
import { createTrain, type Trip } from './train';
import { clamp } from './train-view';

/** At the station only the sea moves. */
const STATION_FPS = 12;
/** From this many characters the name gets smaller letters. */
const LONG = 14;
/** Further away than this, the year says which day it is. */
const SAME_YEAR = 300;
const SEEN = 'koi-calendar-train';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** What was on the glass when it was last seen, so a new day can bring the train a little further in front of you. */
function readSeen(): { id?: string; left?: number } {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

const whenOf = (plan: CalEvent, left: number) =>
  `${left > SAME_YEAR ? formatFullDay(plan.date) : formatDay(plan.date)}${plan.time === null ? '' : `, ${formatTime(plan.time)}`}`;

/** The days until the next plan of the calendar, or one the user chose, on the foggy window of a train. */
export function mountCountdown(root: HTMLElement, openCalendar: () => void) {
  root.innerHTML = `
    <div class="train">
      <canvas aria-hidden="true"></canvas>
      <header class="train-head">
        <h2>Coming up</h2>
        <button type="button" class="panel-icon panel-open" popovertarget="train-plans" title="Choose a plan" aria-label="Choose a plan"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01"/></svg></button>
      </header>
      <p class="train-none">Where to next?</p>
      <div class="train-foot">
        <p class="train-what"></p>
        <p class="train-when"></p>
        <button type="button" class="train-btn" data-do="add">Add a plan</button>
      </div>
      <div class="train-plans panel-popup" id="train-plans" popover role="dialog" aria-label="Count down to">
        <h3>Count down to</h3>
        <ul></ul>
        <button type="button" class="home-btn" data-do="add">Add a plan</button>
      </div>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const box = $('.train');
  const canvas = $<HTMLCanvasElement>('canvas');
  const head = $('.train-head');
  const foot = $('.train-foot');
  const what = $('.train-what');
  const when = $('.train-when');
  const card = $('.train-plans');
  const unanchor = anchorPopup(card, $('.panel-open'));
  const train = createTrain(canvas);

  // --- The loop. It only runs while the window can be seen ---
  let running = false;
  let inView = false;
  let moving = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let last = 0;
  let touchedAt = -Infinity;
  let left: number | undefined;
  let plan: CalEvent | undefined;

  function schedule(now: number) {
    const { quality } = getState().settings;
    const active = train.isBusy() || now - touchedAt < IDLE_AFTER * 1000;
    const fps = active ? FPS[quality] : left === 0 ? STATION_FPS : IDLE_FPS[quality];
    // Sleeps through the frames it skips.
    const wait = 1000 / fps - (performance.now() - now) - 8;
    if (wait < 4) frame = requestAnimationFrame(next);
    else timer = setTimeout(() => (frame = requestAnimationFrame(next)), wait);
  }
  function next(now: number) {
    train.step(clamp((now - last) / 1000, 0, 0.1));
    train.draw();
    last = now;
    schedule(now);
  }
  function run() {
    const on = running && inView && !calm.matches;
    if (on === moving) return;
    moving = on;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (!on) return;
    last = performance.now();
    frame = requestAnimationFrame(next);
  }
  /** Keeps what is on the glass, once it is seen. */
  function see() {
    if (running && inView) localStorage.setItem(SEEN, JSON.stringify({ id: plan?.id, left }));
  }

  function fit() {
    const { clientWidth: width, clientHeight: height } = box;
    if (!width || !height) return;
    const unit = clamp(Math.min(width, height) / 320, 0.6, 2.2);
    const x = 24 * unit;
    const y = head.offsetTop + head.offsetHeight + 11 * unit;
    const end = foot.offsetTop - 19 * unit - 3;
    const sharp = Math.min(devicePixelRatio, getState().settings.quality === 'eco' ? 1 : 2);
    train.fit({ width, height, unit, sharp, window: { x, y, width: width - 2 * x, height: Math.max(40, end - y) } });
    box.style.setProperty('--middle', `${(y + end) / 2}px`);
    if (!moving) train.draw();
  }

  // --- The words ---
  function planButton(text: string, says: string, id: string | undefined, on: boolean) {
    const button = el('button', 'train-plan');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(on));
    button.append(id === undefined ? el('span', 'train-plan-name', text) : userText('span', 'train-plan-name', text), el('span', 'train-plan-when', says));
    button.addEventListener('click', () => {
      card.hidePopover();
      update((s) => {
        if (id === undefined) delete s.countTo;
        else s.countTo = id;
      });
    });
    const item = el('li');
    item.append(button);
    return item;
  }

  let first = true;
  function render() {
    const s = getState();
    const day = today();
    const plans = comingUp(s.events, day);
    const chosen = chosenPlan(s, day);
    plan = countedPlan(s, day);
    left = plan && daysUntil(plan.date, day);

    box.classList.toggle('is-none', !plan);
    what.classList.toggle('is-long', (plan?.title.length ?? 0) >= LONG);
    what.replaceChildren();
    when.textContent = '';
    if (plan && left !== undefined) {
      const name = el('bdi', '', plan.title);
      // The number itself is on the glass.
      if (left) what.append(el('span', 'sr-only', `${left} `), left === 1 ? 'day until ' : 'days until ', name);
      else what.append(name, ' is today');
      what.title = plan.title;
      when.textContent = whenOf(plan, left);
    }

    const inDays = (n: number) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);
    card.querySelector('ul')!.replaceChildren(
      planButton('Always the next plan', plans.length ? plans[0].title : 'Nothing planned yet', undefined, !chosen),
      ...plans.map((p) => planButton(p.title, `${inDays(daysUntil(p.date, day))}, ${whenOf(p, daysUntil(p.date, day))}`, p.id, p.id === chosen?.id)),
    );

    train.setTheme(s.settings.theme);
    const trip: Trip = { left, name: plan?.title ?? '' };
    if (first) {
      const seen = readSeen();
      const further = !calm.matches && !!plan && seen.id === plan.id && typeof seen.left === 'number' && seen.left !== left;
      train.go(further ? { left: seen.left, name: trip.name } : trip, true);
      first = false;
    }
    train.go(trip, calm.matches);
    see();
    fit();
    if (!moving) train.draw();
  }

  root.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('[data-do="add"]')) return;
    startPlan(today());
    openCalendar();
  });
  const touch = (e: PointerEvent) => {
    if (calm.matches) return;
    touchedAt = performance.now();
    const at = canvas.getBoundingClientRect();
    train.touch({ x: e.clientX - at.left, y: e.clientY - at.top });
  };
  canvas.addEventListener('pointerdown', touch);
  canvas.addEventListener('pointermove', touch);
  canvas.addEventListener('pointerleave', () => train.touch());

  const sizes = new ResizeObserver(fit);
  sizes.observe(box);
  sizes.observe(foot);
  const views = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    see();
    run();
  });
  views.observe(canvas);
  calm.addEventListener('change', run);
  let gone = false;
  // The sign of the station is written in it.
  void document.fonts.load("29px 'Instrument Serif'").then(() => !gone && !moving && train.draw());
  render();
  const off = subscribe(render);

  return {
    setRunning(on: boolean) {
      running = on;
      see();
      run();
    },
    destroy() {
      gone = true;
      running = false;
      run();
      off();
      unanchor();
      sizes.disconnect();
      views.disconnect();
      calm.removeEventListener('change', run);
    },
  };
}
