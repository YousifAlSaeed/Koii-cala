import { cleanGood, goodDate, GOOD_COLORS, MAX_GOOD, paperFor } from '../core/good';
import { today } from '../core/dates';
import type { DateKey, GoodThing } from '../core/types';
import { FACETS, PAPERS, paperOf, STAR } from './good-art';

/** Milliseconds: the star flies out, its points open, it becomes a folded paper, and then every fold opens. */
const FLY = 620;
const PINCH = 280;
const SQUARE = 240;
const FLAP = 420;
const BAND = 400;
/** It folds up again this much faster. */
const BACK = 2.3;

type Point = readonly [number, number];
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
/** The star with its points let go. */
const PENTAGON = STAR.map((p, i) => (i % 2 ? middle(STAR[i - 1], STAR[(i + 1) % 10]) : p));
/** The same ten points around a rectangle, as parts of half its size. */
const RECTANGLE: Point[] = [[0, -1], [1, -1], [1, -0.33], [1, 0.33], [1, 1], [0, 1], [-1, 1], [-1, 0.33], [-1, -0.33], [-1, -1]];

export interface PaperView {
  /** Takes a star out of `spot`, and opens it. */
  read(thing: GoodThing, spot: () => DOMRect | undefined, more: boolean): void;
  write(): void;
  /** After midnight, so a paper being written shows the day it will be saved under. */
  newDay(): void;
  destroy(): void;
}

export interface PaperEvents {
  /** The paper went back into the jar, or `next` when another one was asked for. */
  onBack(thing: GoodThing, next: boolean): void;
  onRemove(thing: GoodThing): void;
  /** Must put it in its jar, and say where that star is. */
  onFold(text: string, color: number): { thing: GoodThing; spot: () => DOMRect | undefined };
  onOpen(open: boolean): void;
}

/** The sheet over the page that a good thing is read from and written on. */
export function createPaper(on: PaperEvents): PaperView {
  const view = document.createElement('dialog');
  view.className = 'paper-view';
  view.innerHTML = `
    <div class="paper-room"><div class="paper-stage"><div class="paper-sheet"></div></div></div>
    <p class="paper-problem" role="alert"></p>
    <div class="paper-actions"></div>`;
  document.body.append(view);
  const stage = view.querySelector<HTMLElement>('.paper-stage')!;
  const sheet = view.querySelector<HTMLElement>('.paper-sheet')!;
  const actions = view.querySelector<HTMLElement>('.paper-actions')!;
  const problem = view.querySelector<HTMLElement>('.paper-problem')!;

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let reading: { thing: GoodThing; spot: () => DOMRect | undefined } | undefined;
  let moving: Animation[] = [];
  let draft = '';
  let color = Math.floor(Math.random() * GOOD_COLORS);

  const open = () => {
    if (view.open) return;
    view.showModal();
    on.onOpen(true);
  };
  const close = () => {
    reading = undefined;
    if (view.open) view.close();
  };
  view.addEventListener('close', () => {
    on.onOpen(false);
    // The browser can close it by itself, when Escape is pressed twice.
    if (!reading) return;
    const { thing } = reading;
    reading = undefined;
    tidy();
    on.onBack(thing, false);
  });

  function dress(paper: number, text: string) {
    const [, outside, inside] = paperOf(paper);
    stage.style.setProperty('--outside', outside);
    stage.style.setProperty('--inside', inside);
    stage.dataset.paper = paperFor(text);
  }
  function show(text: string, day: DateKey, paper: number) {
    dress(paper, text);
    const [date, words] = ['paper-date', 'paper-text'].map((name) => Object.assign(document.createElement('p'), { className: name }));
    date.textContent = goodDate(day, today());
    words.textContent = text;
    words.dir = 'auto';
    sheet.replaceChildren(date, words);
    stage.style.setProperty('--bands', String(bandsOf(sheet.offsetHeight)));
  }
  const button = (does: string, label: string, main = false) => `<button type="button" class="paper-btn${main ? ' is-main' : ''}" data-do="${does}">${label}</button>`;

  /** How many times a paper of this height folds downwards. */
  const bandsOf = (height: number) => (height < 200 ? 2 : height < 340 ? 3 : 4);

  /** Everything between the star in the jar and the open paper, paused at its start. */
  function folding(spot: DOMRect | undefined) {
    const [width, height] = [sheet.offsetWidth, sheet.offsetHeight];
    const bands = bandsOf(height);
    const [w, h] = [width / 3, height / bands];
    const flat = FLY + PINCH + SQUARE;
    const down = flat + FLAP + 130;
    const total = down + BAND + (bands - 2) * BAND * 0.72;
    const all: Animation[] = [];
    // They all end together, so they can also run backwards together.
    const move = (el: Element, frames: Keyframe[] | PropertyIndexedKeyframes, delay: number, duration: number, easing = 'cubic-bezier(0.45, 0, 0.3, 1)') => {
      const one = el.animate(frames, { delay, duration, easing, endDelay: total - delay - duration, fill: 'both' });
      one.pause();
      all.push(one);
    };
    const appear = (el: Element, at: number) => move(el, { visibility: ['hidden', 'visible'] }, at, 1, 'linear');

    const folds = document.createElement('div');
    folds.className = 'paper-folds';
    folds.setAttribute('aria-hidden', 'true');
    folds.style.cssText = `width:${width}px;height:${height}px`;
    for (const [column, turn] of [[1, 0], [2, -180], [0, 180]] as const) {
      let parent: HTMLElement = folds;
      for (let band = 0; band < bands; band++) {
        const cell = document.createElement('div');
        cell.className = 'paper-fold';
        cell.style.cssText = `left:${band ? 0 : column * w}px;top:${band ? h : 0}px;width:${w}px;height:${h}px;transform-origin:${band ? 'top' : column ? 'left' : 'right'}`;
        const [front, back] = ['paper-front', 'paper-back'].map((name) => Object.assign(document.createElement('div'), { className: name }));
        const copy = sheet.cloneNode(true) as HTMLElement;
        copy.style.cssText += `;width:${width}px;height:${height}px;left:${-column * w}px;top:${-band * h}px`;
        front.append(copy);
        cell.append(front, back);
        parent.append(cell);
        parent = cell;
        const start = band ? down + (band - 1) * BAND * 0.72 : column === 2 ? flat : flat + 130;
        if (band) {
          move(cell, { transform: ['rotateX(179.5deg)', 'rotateX(0deg)'] }, start, BAND);
          // Until then it lies inside the paper, where the browser would draw it through the other side.
          if (band > 1) appear(cell, start - BAND * 0.42);
          else if (column !== 1) appear(cell, (column === 2 ? flat : flat + 130) + FLAP * 0.4);
        } else if (turn) move(cell, { transform: [`rotateY(${turn * 0.997}deg)`, 'rotateY(0deg)'] }, start, FLAP);
      }
    }
    // The folded paper lies in the middle, and moves up while it opens downwards.
    move(folds, { transform: [`translateY(${(height - h) / 2}px)`, 'translateY(0)'] }, down, total - down);
    appear(folds, flat - 1);

    const box = Math.max(w, h, 150);
    const radius = 62;
    const flyer = document.createElement('div');
    flyer.className = 'paper-flyer';
    flyer.setAttribute('aria-hidden', 'true');
    flyer.style.cssText = `width:${box}px;height:${box}px;margin:${-box / 2}px`;
    flyer.innerHTML = `<i></i><svg viewBox="-17 -17 34 34" style="width:${radius * 2}px">${FACETS}</svg>`;
    const shape = (points: readonly Point[], x: number, y = x) => `polygon(${points.map((p) => `${(box / 2 + p[0] * x).toFixed(1)}px ${(box / 2 + p[1] * y).toFixed(1)}px`).join(',')})`;
    const each = radius / 17;
    const paper = flyer.firstElementChild!;
    const ways = [shape(STAR, each), shape(PENTAGON, each), shape(RECTANGLE, w / 2, h / 2)];
    move(paper, { clipPath: [ways[0], ways[1], ways[2]], offset: [0, PINCH / (PINCH + SQUARE), 1] }, FLY, PINCH + SQUARE);
    move(flyer.lastElementChild!, { opacity: [1, 0] }, FLY, PINCH);
    const at = stage.getBoundingClientRect();
    const [dx, dy, size] = spot
      ? [spot.x + spot.width / 2 - at.x - at.width / 2, spot.y + spot.height / 2 - at.y - at.height / 2, spot.width / (radius * 2)]
      : [0, 0, 0.1];
    move(
      flyer,
      {
        transform: [
          `translate(${dx}px, ${dy}px) rotate(-200deg) scale(${size})`,
          `translate(${dx * 0.45}px, ${dy * 0.3 - 50}px) rotate(-60deg) scale(${(1 + size) / 2})`,
          'translate(0, 0) rotate(0deg) scale(1)',
        ],
      },
      0,
      FLY,
      'cubic-bezier(0.35, 0.1, 0.25, 1)',
    );
    move(flyer, { visibility: ['visible', 'hidden'] }, flat, 1, 'linear');
    stage.append(folds, flyer);
    return { all, total };
  }

  const tidy = () => {
    moving.forEach((one) => one.cancel());
    moving = [];
    stage.querySelectorAll('.paper-folds, .paper-flyer').forEach((el) => el.remove());
    view.classList.remove('is-moving');
  };
  /** Runs it forwards, or backwards into the jar. */
  async function run(spot: () => DOMRect | undefined, back: boolean): Promise<boolean> {
    tidy();
    if (still.matches) return true;
    const { all, total } = folding(spot());
    moving = all;
    view.classList.add('is-moving');
    for (const one of all) {
      if (back) {
        one.currentTime = total;
        one.playbackRate = -BACK;
      }
      one.play();
    }
    try {
      await Promise.all(all.map((one) => one.finished));
    } catch {
      return false; // something else began
    }
    // The last frame stays until the jar shows its star again.
    if (!back) tidy();
    return true;
  }

  async function putBack(next = false) {
    if (!reading || view.classList.contains('is-moving')) return;
    const { thing, spot } = reading;
    actions.replaceChildren();
    if (!(await run(spot, true))) return;
    if (!next) close();
    on.onBack(thing, next);
    if (!next) tidy();
  }

  function writeActions() {
    actions.innerHTML = button('cancel', 'Not now') + button('fold', 'Fold it into a star', true);
  }
  function write() {
    reading = undefined;
    tidy();
    problem.textContent = '';
    dress(color, draft);
    stage.style.setProperty('--bands', '1');
    sheet.innerHTML = `
      <p class="paper-date"></p>
      <textarea class="paper-text" rows="1" dir="auto" maxlength="${MAX_GOOD}" aria-label="Something good that happened" placeholder="What was good today?"></textarea>
      <div class="paper-colors" role="radiogroup" aria-label="Paper">${PAPERS.map(([name, outside], i) => `<input type="radio" name="paper" value="${i}" aria-label="${name}" title="${name}" style="--c:${outside}"${i === color ? ' checked' : ''}>`).join('')}</div>`;
    sheet.querySelector('.paper-date')!.textContent = goodDate(today(), today());
    writeActions();
    open();
    const field = sheet.querySelector('textarea')!;
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
    };
    field.value = draft;
    fit();
    field.focus();
    field.addEventListener('input', () => {
      draft = field.value;
      problem.textContent = '';
      stage.dataset.paper = paperFor(draft);
      const at = view.scrollTop;
      fit();
      // In a small window the last line stays in sight.
      view.scrollTop = field.selectionEnd === field.value.length ? view.scrollHeight : at;
    });
    field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      void fold();
    });
    sheet.querySelector('.paper-colors')!.addEventListener('change', (e) => {
      color = Number((e.target as HTMLInputElement).value);
      dress(color, draft);
    });
  }
  async function fold() {
    const text = cleanGood(draft);
    if (!text) {
      problem.textContent = 'Write a few words first.';
      sheet.querySelector('textarea')?.focus();
      return;
    }
    const { thing, spot } = on.onFold(text, color);
    draft = '';
    color = (color + 1) % GOOD_COLORS;
    show(thing.text, thing.on, thing.color);
    reading = { thing, spot };
    await putBack();
  }

  actions.addEventListener('click', (e) => {
    const does = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (does === 'back') void putBack();
    if (does === 'next') void putBack(true);
    if (does === 'cancel') close();
    if (does === 'fold') void fold();
    if (does === 'remove') {
      const ask = actions.querySelector<HTMLElement>('[data-do="remove"]')!;
      ask.dataset.do = 'remove-now';
      ask.textContent = 'Remove for good?';
    } else if (does === 'remove-now' && reading) {
      const { thing } = reading;
      close();
      on.onRemove(thing);
    }
  });
  // Escape puts the star back too.
  view.addEventListener('cancel', (e) => {
    if (!reading) return;
    e.preventDefault();
    if (view.classList.contains('is-moving')) moving.forEach((one) => one.finish());
    else void putBack();
  });
  // A click beside the paper closes it, and one during the show skips it.
  view.addEventListener('click', (e) => {
    if (view.classList.contains('is-moving')) return moving.forEach((one) => one.finish());
    if ((e.target as Element).closest('.paper-sheet, .paper-actions')) return;
    if (reading) void putBack();
    else if (!draft.trim()) close();
  });

  return {
    async read(thing, spot, more) {
      problem.textContent = '';
      actions.replaceChildren();
      show(thing.text, thing.on, thing.color);
      open();
      reading = { thing, spot };
      if (!(await run(spot, false)) || !view.open) return;
      actions.innerHTML = button('remove', 'Remove') + (more ? button('next', 'Another one') : '') + button('back', 'Put it back', true);
      actions.querySelector<HTMLElement>('[data-do="back"]')!.focus({ preventScroll: true });
    },
    write,
    newDay() {
      if (view.open && !reading) sheet.querySelector('.paper-date')!.textContent = goodDate(today(), today());
    },
    destroy() {
      tidy();
      close();
      view.remove();
    },
  };
}
