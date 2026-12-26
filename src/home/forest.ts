import { today } from '../core/dates';
import { FULL_BLOOM, FULL_WOOD, getTree, treeSays } from '../core/forest';
import { DAYS_PER_FREEZE, getProgress, MAX_FREEZES } from '../core/progression';
import { getState, subscribe } from '../core/store';
import { createSchool } from './forest-koi';
import { anchorPopup } from './popup';
import { FLAME, SNOWFLAKE } from './stats';
import { backSvg, frontSvg, viewFor, WATER_TOP } from './tree-art';

const GROW_MS = 1400;
/** Calm enough to look smooth, and half the work of every frame. */
const KOI_FRAME_MS = 1000 / 31;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Add ?tree=48 to the preview's address to see the tree at that step, 0 to 100. Only the drawing changes. */
const devTree = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search).get('tree') : null;

const BADGES = [
  ['level', '<svg viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="13"/><circle class="tree-ring" cx="15" cy="15" r="13" pathLength="100" transform="rotate(-90 15 15)"/></svg>'],
  ['streak', FLAME],
  ['freeze', SNOWFLAKE],
] as const;
type Badge = (typeof BADGES)[number][0];

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** A box with one tree by a pond that grows with each day's XP. The rules are in core/forest.ts. */
export function mountForest(root: HTMLElement) {
  root.innerHTML = `
    <div class="tree">
      <header class="tree-head">
        <h2>Forest</h2>
        <div class="tree-badges">
          ${BADGES.map(([name, icon]) => `<button type="button" class="tree-badge" data-badge="${name}" popovertarget="tree-${name}">${icon}<b></b></button>`).join('')}
        </div>
        <p class="tree-next" role="status"></p>
      </header>
      <div class="tree-box">
        <div class="tree-layer"></div>
        <button type="button" class="tree-water" title="Feed the koi" aria-label="Feed the koi"><canvas></canvas></button>
        <div class="tree-layer"></div>
      </div>
      ${BADGES.map(([name]) => `<div class="tree-tip panel-popup" id="tree-${name}" popover role="dialog" aria-label="${name[0].toUpperCase()}${name.slice(1)}"><b></b><p></p></div>`).join('')}
    </div>`;
  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const badge = (name: Badge) => $<HTMLElement>(`[data-badge="${name}"]`);
  const box = $<HTMLElement>('.tree-box');
  const [back, front] = root.querySelectorAll<HTMLElement>('.tree-layer');
  const water = $<HTMLButtonElement>('.tree-water');
  const canvas = $<HTMLCanvasElement>('canvas');
  const unanchor = BADGES.map(([name]) => anchorPopup($<HTMLElement>(`#tree-${name}`), badge(name)));

  // --- The tree ---
  let shown = -1;
  let growing = 0;
  let view = viewFor(1, 1);

  /** Shows the part of the drawing that suits the box. */
  function aim() {
    for (const layer of [back, front]) layer.firstElementChild?.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  }

  function paintTree(step: number, before = step) {
    back.innerHTML = backSvg(step);
    front.innerHTML = frontSvg(step, before);
    aim();
  }

  function draw(step: number) {
    cancelAnimationFrame(growing);
    const before = shown;
    shown = step;
    if (before < 0 || step <= before || step > FULL_WOOD || calm.matches) {
      paintTree(step, before < 0 ? step : before);
      return;
    }
    // The wood grows to its new size in front of you.
    const start = performance.now();
    const next = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GROW_MS));
      paintTree(before + (step - before) * (1 - (1 - t) ** 3));
      if (t < 1) growing = requestAnimationFrame(next);
    };
    growing = requestAnimationFrame(next);
  }

  // --- The koi. They only swim while they can be seen ---
  const school = createSchool();
  const c = canvas.getContext('2d')!;
  let running = false;
  let inView = false;
  let swimming = 0;
  let last = 0;

  /** The koi are drawn on a canvas over the water, which has to match the drawing around it. */
  function fit() {
    const { clientWidth: width, clientHeight: height } = box;
    if (!width || !height) return;
    view = viewFor(width, height);
    aim();
    const deep = (view.y + view.height - WATER_TOP) * view.scale;
    water.style.height = `${deep}px`;
    canvas.width = Math.round(width * devicePixelRatio);
    canvas.height = Math.round(deep * devicePixelRatio);
    const s = view.scale * devicePixelRatio;
    c.setTransform(s, 0, 0, s, -view.x * s, -WATER_TOP * s);
    school.draw(c);
  }

  function swim(now: number) {
    swimming = 0;
    if (now - last >= KOI_FRAME_MS - 2) {
      school.step(Math.min(0.06, (now - last) / 1000));
      school.draw(c);
      last = now;
    }
    run();
  }
  function run() {
    // Without motion they rest, and only come for food.
    const on = running && inView && (!calm.matches || !school.settled());
    if (on && !swimming) swimming = requestAnimationFrame(swim);
    if (!on) cancelAnimationFrame(swimming), (swimming = 0);
  }

  water.addEventListener('click', (e) => {
    // Enter and Space also click, without a place.
    if (e.detail === 0) school.feedAnywhere();
    else {
      const at = water.getBoundingClientRect();
      school.feed(view.x + (e.clientX - at.left) / view.scale, WATER_TOP + (e.clientY - at.top) / view.scale);
    }
    run();
  });
  calm.addEventListener('change', run);
  const sizes = new ResizeObserver(fit);
  sizes.observe(box);
  const views = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    run();
  });
  views.observe(water);

  // --- The badges ---
  function say(name: Badge, value: number, title: string, text: string) {
    badge(name).querySelector('b')!.textContent = String(value);
    badge(name).setAttribute('aria-label', title);
    badge(name).classList.toggle('is-none', !value);
    $(`#tree-${name} b`).textContent = title;
    $(`#tree-${name} p`).textContent = text;
  }

  function render() {
    const tree = getTree(getState(), today());
    const step = devTree === null ? tree.step : Math.max(0, Math.min(FULL_BLOOM, Math.round(Number(devTree)) || 0));
    if (step !== shown) draw(step);
    const next = treeSays(tree);
    $('.tree-next').textContent = next[0].toUpperCase() + next.slice(1);

    const { level, levelXp, levelSize, streak, freezes, savedDays } = getProgress(getState(), today());
    $<SVGElement>('.tree-ring').style.strokeDashoffset = String(100 - (levelXp / levelSize) * 100);
    say('level', level, `Level ${level}`, `${levelSize - levelXp} XP until level ${level + 1}. The ring fills as you earn XP.`);
    say('streak', streak, `${days(streak)} in a row`, streak ? 'Do a hobby each day to keep it going.' : 'Do a hobby to start a new streak.');
    const saved = savedDays ? `You missed ${days(savedDays)}, and your streak was saved. ` : '';
    say(
      'freeze',
      freezes,
      `${freezes} of ${MAX_FREEZES} freezes`,
      `${saved}A freeze saves your streak when you miss a day. You earn one every ${DAYS_PER_FREEZE} days in a row.`,
    );
  }

  render();
  const off = subscribe(render);
  return {
    /** Rests while the window is hidden or something covers the page. */
    setRunning(on: boolean) {
      running = on;
      run();
    },
    destroy() {
      off();
      running = false;
      run();
      cancelAnimationFrame(growing);
      calm.removeEventListener('change', run);
      sizes.disconnect();
      views.disconnect();
      unanchor.forEach((fn) => fn());
      root.replaceChildren();
    },
  };
}
