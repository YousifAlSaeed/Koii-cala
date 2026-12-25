import { today } from '../core/dates';
import { clampCups, clampMl, cupMl, getState, liters, subscribe, update, updateSettings } from '../core/store';
import { MAX_CUPS, MAX_ML, MIN_CUPS, MIN_ML, STEP_ML, USUAL_ML, type Mount } from '../core/types';
import { anchorPopup } from './popup';

// Inside of the glass, in drawing units. The water surface travels from FLOOR to BRIM.
const CX = 100;
const BRIM = 32;
const FLOOR = 212;
const BRIM_RX = 65;
const FLOOR_RX = 52;
const BRIM_RY = 12;
const FLOOR_RY = 9;

const INSIDE = `M${CX - 66} 22 A66 13 0 0 1 ${CX + 66} 22 L${CX + FLOOR_RX} ${FLOOR} A${FLOOR_RX} ${FLOOR_RY} 0 0 1 ${CX - FLOOR_RX} ${FLOOR} Z`;

// The jar's own drawing starts at its spout, which is also the point it tips around.
const JAR = 'M0 0Q7 5 8 16L6 76A27 7 0 0 0 60 76L57 0';
// Where the stream meets the water, left or right of the middle.
const LANDING = 32;

const shade = (id: string, color: string, stops: [at: number, opacity: number][], down = false) =>
  `<linearGradient id="${id}" x2="${down ? 0 : 1}" y2="${down ? 1 : 0}">${stops
    .map(([at, opacity]) => `<stop offset="${at}" stop-color="var(--${color})" stop-opacity="${opacity}"/>`)
    .join('')}</linearGradient>`;

const GLASS = `
  <svg class="glass" viewBox="0 0 200 264" aria-hidden="true">
    <defs>
      <clipPath id="glass-inside"><path d="${INSIDE}"/></clipPath>
      <clipPath id="glass-above"><rect x="-200" y="-400" width="400" height="400"/></clipPath>
      <clipPath id="jar-inside"><path d="${JAR}Q43 -7 30 -7T0 0Z"/></clipPath>
      ${shade('glass-water', 'water', [[0, 0.85], [0.3, 0.5], [0.72, 0.6], [1, 0.92]])}
      ${shade('glass-wall', 'text', [[0, 0.2], [0.16, 0.04], [0.82, 0.03], [1, 0.16]])}
      ${shade('glass-shine', 'text', [[0, 0.5], [1, 0.06]], true)}
    </defs>
    <g transform="translate(0 24)">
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
      <!-- Cut off at the surface, which moves; the stream itself is moved back, so it stays at the spout. -->
      <g class="glass-level" clip-path="url(#glass-above)"><g class="glass-unlevel">
        <path class="jar-stream" pathLength="1" d="M147 -11Q134 -10 132 18V${FLOOR}"/>
      </g></g>

      <path d="M44 46 L53 196 Q57 201 62 203 L53 44 Q48 43 44 46Z" fill="url(#glass-shine)"/>
      <path d="M152 50 L145 170" class="glass-line glass-glint"/>
      <path class="glass-line" d="M30 22 L43 218 A57 11 0 0 0 157 218 L170 22"/>
      <path class="glass-line glass-front" d="M30 22 A70 14 0 0 0 170 22"/>

      <g transform="translate(146 -12) scale(0.86)">
        <g class="jar">
          <path class="glass-line jar-handle" d="M59 14C82 8 86 56 61 62"/>
          <path class="jar-back" d="${JAR}Q43 -7 30 -7T0 0Z"/>
          <path class="glass-line glass-back" d="M0 0Q14 -7 30 -7T57 0"/>
          <g clip-path="url(#jar-inside)"><g class="jar-water">
            <rect x="-150" width="300" height="200"/>
            <ellipse class="glass-top" cx="33" rx="40" ry="6"/>
          </g></g>
          <path d="${JAR}Z" fill="url(#glass-wall)"/>
          <path d="M14 20L13 72Q16 76 20 77L20 20Q17 18 14 20Z" fill="url(#glass-shine)"/>
          <path class="glass-line" d="${JAR}"/>
          <path class="glass-line glass-front" d="M0 0Q14 7 30 7T57 0"/>
        </g>
      </g>
    </g>
  </svg>`;

const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const stepper = (what: 'ml' | 'cups', label: string, less: string, more: string) => `
  <div class="wat-line" role="group" aria-label="${label}">
    <span>${label}</span>
    <button type="button" class="wat-step" data-set="${what}" data-step="-1" aria-label="${less}">&minus;</button>
    <output data-out="${what}"></output>
    <button type="button" class="wat-step" data-set="${what}" data-step="1" aria-label="${more}">+</button>
  </div>`;

// The pour, as fractions of its length: the jar arrives, leans over, pours, and leaves.
const POUR_MS = 2000;
const ARRIVED = 0.13;
const LEANT = 0.3;
const LANDED = 0.36;
const EMPTIED = 0.72;
const BACK = 0.87;

/** Where the jar is at each moment: offset, tilt, and how far its water sits below the spout. */
const JAR_PATH: [at: number, x: number, y: number, tilt: number, water: number, opacity: number][] = [
  [0, 38, -18, 0, 20, 0],
  [ARRIVED, 30, -12, 0, 20, 1],
  [LEANT, 0, 0, -48, 0, 1],
  [EMPTIED, 0, 0, -51, 0, 1],
  [BACK, 30, -12, 0, 36, 1],
  [1, 38, -18, 0, 36, 0],
];

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export const mountWater: Mount = (root) => {
  root.innerHTML = `
    <div class="wat">
      <header class="wat-head">
        <h2>Water</h2>
        <button type="button" class="panel-icon panel-open" popovertarget="wat-settings" title="Water settings" aria-label="Water settings">${icon('<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>')}</button>
      </header>
      <div class="wat-body">
        <div class="wat-glass-box">
          <button type="button" class="wat-glass" title="Add one cup">${GLASS}</button>
        </div>
        <div class="wat-info">
          <div class="wat-row">
            <p class="wat-figure" role="status"><strong></strong> <span class="wat-of"></span></p>
            <button type="button" class="panel-icon wat-undo" title="Take back one cup" aria-label="Take back one cup">${icon('<path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11H9"/>')}</button>
          </div>
          <p class="wat-note"></p>
        </div>
      </div>
      <div class="wat-settings panel-popup" id="wat-settings" popover role="dialog" aria-label="Water settings">
        ${stepper('ml', 'Water a day', 'Less water a day', 'More water a day')}
        ${stepper('cups', 'Cups a day', 'One cup less a day', 'One cup more a day')}
        <p class="wat-each"></p>
        <p class="wat-usual">2 liters is the usual amount for a day.</p>
        <button type="button" class="wat-reset">Back to the usual 2 liters</button>
      </div>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $<HTMLElement>('.wat');
  const glass = $<HTMLButtonElement>('.wat-glass');
  const undo = $<HTMLButtonElement>('.wat-undo');
  const levels = root.querySelectorAll<SVGGElement>('.glass-level');
  const unlevel = $<SVGGElement>('.glass-unlevel');
  const surface = $<SVGGElement>('.glass-surface');
  const gear = $<HTMLButtonElement>('.panel-open');
  const card = $<HTMLElement>('.wat-settings');
  const steps = root.querySelectorAll<HTMLButtonElement>('.wat-step');

  // Today's goal always follows the setting; WaterDay.goal keeps it for later days to look back on.
  const read = () => ({ cups: getState().water[today()]?.cups ?? 0, goal: getState().settings.cupsGoal, ml: getState().settings.waterMl });

  function write(cups: number, goal: number) {
    update((s) => {
      s.settings.cupsGoal = goal;
      s.water[today()] = { cups: Math.max(0, cups), goal };
    });
  }

  glass.addEventListener('click', () => {
    const { cups, goal } = read();
    // The water in the glass rises once the stream has landed.
    wait = calm.matches ? 0 : pour();
    write(cups + 1, goal);
    wait = 0;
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
      const { goal, ml } = read();
      const by = Number(step.dataset.step);
      if (step.dataset.set === 'ml') updateSettings({ waterMl: clampMl(ml + by * STEP_ML) });
      else updateSettings({ cupsGoal: clampCups(goal + by) });
    });
  }
  $('.wat-reset').addEventListener('click', () => {
    updateSettings({ waterMl: USUAL_ML });
    steps[1].focus();
  });

  const unanchor = anchorPopup(card, gear);

  let wait = 0;
  let pouring: Animation[] | undefined;

  /** Starts the jar, or keeps it pouring when it is already here. Returns the time until the stream lands. */
  function pour(): number {
    const easing = 'ease-in-out';
    pouring ??= [
      $('.jar').animate(
        JAR_PATH.map(([offset, x, y, tilt, , opacity]) => ({ offset, opacity, easing, transform: `translate(${x}px, ${y}px) rotate(${tilt}deg)` })),
        POUR_MS,
      ),
      // Turned back by the same amount, so the water stays level while the jar tips.
      $('.jar-water').animate(
        JAR_PATH.map(([offset, , , tilt, water]) => ({ offset, easing, transform: `rotate(${-tilt}deg) translate(0, ${water}px)` })),
        POUR_MS,
      ),
      $('.jar-stream').animate(
        [
          { offset: 0, strokeDashoffset: 1 },
          { offset: LEANT, strokeDashoffset: 1, easing: 'ease-in' },
          { offset: LANDED, strokeDashoffset: 0 },
          { offset: EMPTIED - 0.03, strokeDashoffset: 0, easing: 'ease-in' },
          { offset: EMPTIED + 0.04, strokeDashoffset: -1 },
          { offset: 1, strokeDashoffset: -1 },
        ],
        POUR_MS,
      ),
    ];

    const done = pouring[0].playState === 'finished';
    let at = done ? 0 : Number(pouring[0].currentTime ?? 0) / POUR_MS;
    // On its way out, it turns around from where it is.
    if (at > BACK) at = (ARRIVED * (1 - at)) / (1 - BACK);
    else if (at > EMPTIED) at = LEANT - ((LEANT - ARRIVED) * (at - EMPTIED)) / (BACK - EMPTIED);
    else if (at > LANDED) at = LANDED;
    for (const part of pouring) {
      part.currentTime = at * POUR_MS;
      part.play();
    }
    return Math.max(0, LANDED - at) * POUR_MS;
  }

  function slosh() {
    const tilt = [0, 2.6, -2, 1.2, -0.6, 0].map((deg) => ({ transform: `rotate(${deg}deg)` }));
    $('.glass-slosh').animate(tilt, { duration: 1500, delay: wait, easing: 'ease-in-out' });
    $('.glass-ripple').animate(
      [
        { opacity: 0, transform: `translateX(${LANDING}px) scale(0.1)` },
        { opacity: 0.8, transform: `translateX(${LANDING / 2}px) scale(0.45)`, offset: 0.35 },
        { opacity: 0, transform: 'none' },
      ],
      { duration: 1100, delay: wait, easing: 'ease-out' },
    );
  }

  let shown = -1;
  function render() {
    const { cups, goal, ml } = read();
    const fill = Math.min(1, cups / goal);
    const reached = cups >= goal;

    if (fill !== shown) {
      const y = FLOOR + (BRIM - FLOOR) * fill;
      panel.style.setProperty('--wait', `${wait}ms`);
      for (const level of levels) level.style.transform = `translate(${CX}px, ${y}px)`;
      unlevel.style.transform = `translate(${-CX}px, ${-y}px)`;
      // The glass widens towards the brim, and so does the surface.
      const sx = (FLOOR_RX + (BRIM_RX - FLOOR_RX) * fill) / BRIM_RX;
      const sy = (FLOOR_RY + (BRIM_RY - FLOOR_RY) * fill) / BRIM_RY;
      surface.style.transform = `scale(${sx}, ${sy})`;
      if (shown >= 0 && !calm.matches) slosh();
      shown = fill;
    }
    panel.classList.toggle('is-dry', cups === 0);

    $('.wat-figure strong').textContent = String(cups);
    $('.wat-of').textContent = `of ${goal} cups`;
    glass.setAttribute('aria-label', `Add one cup. ${cups} of ${goal} cups today`);
    undo.hidden = cups === 0;

    $('.wat-note').textContent = reached
      ? `That's your ${liters(ml).replace('L', ml === 1000 ? 'liter' : 'liters')} for today`
      : cups === 0
        ? `Click the glass for each cup, about ${cupMl(getState().settings)} ml`
        : `${liters((cups * ml) / goal)} of ${liters(ml)}`;

    $('[data-out="ml"]').textContent = liters(ml);
    $('[data-out="cups"]').textContent = String(goal);
    [ml <= MIN_ML, ml >= MAX_ML, goal <= MIN_CUPS, goal >= MAX_CUPS].forEach((end, i) => steps[i].setAttribute('aria-disabled', String(end)));
    $('.wat-each').textContent = `Each cup is about ${cupMl(getState().settings)} ml.`;
    $<HTMLElement>('.wat-usual').hidden = ml !== USUAL_ML;
    $<HTMLElement>('.wat-reset').hidden = ml === USUAL_ML;
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    unanchor();
    root.replaceChildren();
  };
};
