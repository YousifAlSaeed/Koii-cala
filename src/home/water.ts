import { today } from '../core/dates';
import { clampCups, getState, subscribe, update } from '../core/store';
import { MAX_CUPS, MIN_CUPS, type Mount } from '../core/types';

const DAILY_ML = 2000;

// Inside of the glass, in viewBox units. The water surface travels from FLOOR to BRIM.
const CX = 100;
const BRIM = 32;
const FLOOR = 212;
const BRIM_RX = 65;
const FLOOR_RX = 52;
const BRIM_RY = 12;
const FLOOR_RY = 9;

const INSIDE = `M${CX - 66} 22 A66 13 0 0 1 ${CX + 66} 22 L${CX + FLOOR_RX} ${FLOOR} A${FLOOR_RX} ${FLOOR_RY} 0 0 1 ${CX - FLOOR_RX} ${FLOOR} Z`;

const GLASS = `
  <svg class="glass" viewBox="0 0 200 240" aria-hidden="true">
    <defs>
      <clipPath id="glass-inside"><path d="${INSIDE}"/></clipPath>
      <linearGradient id="glass-water" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="var(--water)" stop-opacity=".85"/>
        <stop offset=".3" stop-color="var(--water)" stop-opacity=".5"/>
        <stop offset=".72" stop-color="var(--water)" stop-opacity=".6"/>
        <stop offset="1" stop-color="var(--water)" stop-opacity=".92"/>
      </linearGradient>
      <linearGradient id="glass-wall" x1="0" x2="1" y1="0" y2="0">
        <stop offset="0" stop-color="var(--text)" stop-opacity=".2"/>
        <stop offset=".16" stop-color="var(--text)" stop-opacity=".04"/>
        <stop offset=".82" stop-color="var(--text)" stop-opacity=".03"/>
        <stop offset="1" stop-color="var(--text)" stop-opacity=".16"/>
      </linearGradient>
      <linearGradient id="glass-shine" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0" stop-color="var(--text)" stop-opacity=".5"/>
        <stop offset="1" stop-color="var(--text)" stop-opacity=".06"/>
      </linearGradient>
    </defs>

    <ellipse class="glass-shadow" cx="${CX}" cy="224" rx="66" ry="10"/>
    <path d="M30 22 L43 218 A57 11 0 0 0 157 218 L170 22 A70 14 0 0 0 30 22Z" fill="url(#glass-wall)"/>
    <path class="glass-line glass-back" d="M30 22 A70 14 0 0 1 170 22"/>
    <ellipse class="glass-line glass-floor" cx="${CX}" cy="${FLOOR}" rx="${FLOOR_RX}" ry="${FLOOR_RY}"/>

    <g clip-path="url(#glass-inside)">
      <g class="glass-level">
        <g class="glass-slosh">
          <rect x="-110" y="0" width="220" height="260" fill="url(#glass-water)"/>
          <g class="glass-surface">
            <ellipse class="glass-top" rx="${BRIM_RX}" ry="${BRIM_RY}"/>
            <ellipse class="glass-ripple" rx="${BRIM_RX - 6}" ry="${BRIM_RY - 1.5}"/>
          </g>
        </g>
      </g>
    </g>
    <g class="glass-level"><rect class="glass-pour" x="-3" y="-240" width="6" height="240" rx="3"/></g>

    <path d="M44 46 L53 196 Q57 201 62 203 L53 44 Q48 43 44 46Z" fill="url(#glass-shine)"/>
    <path d="M152 50 L145 170" class="glass-line glass-glint"/>
    <path class="glass-line" d="M30 22 L43 218 A57 11 0 0 0 157 218 L170 22"/>
    <path class="glass-line glass-front" d="M30 22 A70 14 0 0 0 170 22"/>
  </svg>`;

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const mountWater: Mount = (root) => {
  root.innerHTML = `
    <div class="wat">
      <header class="wat-head">
        <h2>Water</h2>
        <button type="button" class="home-btn wat-undo" title="Take back one cup" aria-label="Undo cup">Undo<span> cup</span></button>
      </header>
      <div class="wat-body">
        <div class="wat-glass-box">
          <button type="button" class="wat-glass" title="Add one cup">${GLASS}</button>
        </div>
        <div class="wat-info">
          <p class="wat-figure" role="status"><strong></strong> <span class="wat-of"></span> <span class="wat-side"></span></p>
          <div class="wat-goal" role="group" aria-label="Cups a day">
            <span>Daily goal</span>
            <button type="button" class="home-btn wat-step" data-step="-1" aria-label="One cup less a day">&minus;</button>
            <output></output>
            <button type="button" class="home-btn wat-step" data-step="1" aria-label="One cup more a day">+</button>
          </div>
          <p class="wat-note"></p>
        </div>
      </div>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $<HTMLElement>('.wat');
  const glass = $<HTMLButtonElement>('.wat-glass');
  const undo = $<HTMLButtonElement>('.wat-undo');
  const levels = root.querySelectorAll<SVGGElement>('.glass-level');
  const surface = $<SVGGElement>('.glass-surface');
  const steps = root.querySelectorAll<HTMLButtonElement>('.wat-step');

  // Today's goal always follows the setting; WaterDay.goal keeps it for later days to look back on.
  const read = () => ({ cups: getState().water[today()]?.cups ?? 0, goal: getState().settings.cupsGoal });

  function write(cups: number, goal: number) {
    update((s) => {
      s.settings.cupsGoal = goal;
      s.water[today()] = { cups: Math.max(0, cups), goal };
    });
  }

  glass.addEventListener('click', () => {
    const { cups, goal } = read();
    write(cups + 1, goal);
    if (!calm.matches) pour();
  });
  // Holding Enter must not count as many cups.
  glass.addEventListener('keydown', (e) => e.repeat && e.key === 'Enter' && e.preventDefault());
  undo.addEventListener('click', () => {
    const { cups, goal } = read();
    write(cups - 1, goal);
    if (cups <= 1) glass.focus();
  });
  for (const step of steps) {
    step.addEventListener('click', () => {
      const { cups, goal } = read();
      const next = clampCups(goal + Number(step.dataset.step));
      if (next !== goal) write(cups, next);
    });
  }

  function pour() {
    $('.glass-pour').animate(
      [
        { opacity: 0, transform: 'translateY(-200px)' },
        { opacity: 0.8, transform: 'none', offset: 0.35 },
        { opacity: 0.8, transform: 'none', offset: 0.7 },
        { opacity: 0, transform: 'scaleX(0.3)' },
      ],
      { duration: 650, easing: 'ease-in' },
    );
  }

  function slosh() {
    const tilt = [0, 2.6, -2, 1.2, -0.6, 0].map((deg) => ({ transform: `rotate(${deg}deg)` }));
    $('.glass-slosh').animate(tilt, { duration: 1500, easing: 'ease-in-out' });
    $('.glass-ripple').animate(
      [
        { opacity: 0, transform: 'scale(0.1)' },
        { opacity: 0.8, transform: 'scale(0.4)', offset: 0.3 },
        { opacity: 0, transform: 'scale(1)' },
      ],
      { duration: 1100, delay: 200, easing: 'ease-out' },
    );
  }

  let shown = -1;
  function render() {
    const { cups, goal } = read();
    const fill = Math.min(1, cups / goal);
    const reached = cups >= goal;

    if (fill !== shown) {
      const y = FLOOR + (BRIM - FLOOR) * fill;
      for (const level of levels) level.style.transform = `translate(${CX}px, ${y}px)`;
      // The glass widens towards the brim, and so does the surface.
      const sx = (FLOOR_RX + (BRIM_RX - FLOOR_RX) * fill) / BRIM_RX;
      const sy = (FLOOR_RY + (BRIM_RY - FLOOR_RY) * fill) / BRIM_RY;
      surface.style.transform = `scale(${sx}, ${sy})`;
      if (shown >= 0 && !calm.matches) slosh();
      shown = fill;
    }
    panel.classList.toggle('is-dry', cups === 0);
    panel.classList.toggle('is-reached', reached);

    $('.wat-figure strong').textContent = String(cups);
    $('.wat-of').textContent = `of ${goal} cups`;
    $('.wat-side').textContent = `${Math.round((cups / goal) * 100)}%`;
    glass.setAttribute('aria-label', `Add one cup. ${cups} of ${goal} cups today`);
    undo.hidden = cups === 0;

    $('.wat-goal output').textContent = `${goal} cups`;
    steps[0].setAttribute('aria-disabled', String(goal <= MIN_CUPS));
    steps[1].setAttribute('aria-disabled', String(goal >= MAX_CUPS));
    const ml = Math.round(DAILY_ML / goal / 5) * 5;
    $('.wat-note').textContent = reached
      ? "That's your water for today. Well done."
      : cups === 0
        ? `Click the glass for each cup, about ${ml} ml. The usual target is about 2 liters a day.`
        : `About ${ml} ml a cup. The usual target is about 2 liters a day.`;
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    root.replaceChildren();
  };
};
