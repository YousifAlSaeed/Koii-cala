import { plural } from '../calendar/format';
import { fromKey, today } from '../core/dates';
import { addMonths, drawOne, firstJar, inMonth, inYear, lastJar, monthName, monthOf, monthsBetween, monthShort, yearOf, type MonthKey } from '../core/good';
import { getState, subscribe, update } from '../core/store';
import type { GoodThing } from '../core/types';
import { jarArt, SYMBOLS, WINDOW } from './good-art';
import { createPaper } from './good-paper';
import { saveYear } from './good-pdf';

/** How far a jar is from the middle, its size and its light, by how many months away it is. */
const PLACES = [[0, 2.9, 1], [122, 1.6, 0.92], [205, 1.25, 0.78], [274, 1, 0.6], [330, 0.8, 0.45], [380, 0.7, 0]] as const;
const FAR = PLACES.length - 1;
const SAYS_MS = 9000;
const SEASONS = ['winter', 'spring', 'summer', 'autumn'];

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

/** A shelf with a jar for every month since the user began. Each good thing is a folded star in the jar of its month. */
export function mountGood(root: HTMLElement, onOpen: (open: boolean) => void): () => void {
  root.innerHTML = `
    <div class="good">
      ${SYMBOLS}
      <div class="good-stage"><div class="good-room">
        ${WINDOW}
        <div class="good-shelf"></div>
        <div class="good-jars"></div>
        <button type="button" class="good-step" data-step="-1" aria-label="Month before" title="Month before">${icon('<path d="m14.5 6-6 6 6 6"/>')}</button>
        <button type="button" class="good-step" data-step="1" aria-label="Month after" title="Month after">${icon('<path d="m9.5 6 6 6-6 6"/>')}</button>
      </div></div>
      <header class="good-head"><h2>Good things</h2><span class="good-count"></span>
        <button type="button" class="panel-icon good-pdf">${icon('<path d="M13 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-9zM13 3.5V9.5h6M12 12v5M9.7 14.9 12 17.2l2.3-2.3"/>')}</button>
      </header>
      <footer class="good-foot">
        <p class="good-says" aria-live="polite"></p>
        <button type="button" class="good-btn" data-do="pull">Pull one out</button>
        <button type="button" class="good-btn is-main" data-do="add">Add a good thing</button>
      </footer>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const jars = $('.good-jars');
  const says = $('.good-says');
  const pdf = $('.good-pdf');

  let now = monthOf(today());
  /** The month in the middle. */
  let at = now;
  /** The star that is out of its jar. */
  let away: string | undefined;
  /** Already pulled out, so the same one does not come back at once. */
  const seen = new Set<string>();
  const drawn = new Map<MonthKey, HTMLButtonElement>();
  let notice = '';
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;

  const say = (text: string) => {
    notice = text;
    clearTimeout(noticeTimer);
    if (text) noticeTimer = setTimeout(() => say(''), SAYS_MS);
    render();
  };

  /** Where a star is on the screen, or its jar when it is under too many others. */
  const spotOf = (thing: GoodThing) => () =>
    (jars.querySelector(`[data-id="${thing.id}"]`) ?? drawn.get(monthOf(thing.on))?.querySelector('.good-glass'))?.getBoundingClientRect();

  const paper = createPaper({
    onOpen,
    onBack(thing, next) {
      away = undefined;
      if (next) pull();
      else render();
      if (!next && thing.id === added) say('It is in the jar.');
      added = undefined;
    },
    onRemove(thing) {
      away = undefined;
      update((s) => void (s.goodThings = s.goodThings.filter((g) => g.id !== thing.id)));
      say('Removed.');
    },
    onFold(text, color) {
      const thing: GoodThing = { id: crypto.randomUUID(), text, on: today(), color };
      at = now = monthOf(thing.on);
      away = added = thing.id;
      update((s) => void s.goodThings.push(thing));
      return { thing, spot: spotOf(thing) };
    },
  });
  let added: string | undefined;

  function pull(id?: string) {
    const here = inMonth(getState(), at);
    const thing = here.find((g) => g.id === id) ?? drawOne(here, seen);
    if (!thing) return say(at === now ? 'This jar is still empty. Add something first.' : 'This jar is empty.');
    if (here.every((g) => seen.has(g.id))) here.forEach((g) => seen.delete(g.id));
    seen.add(thing.id);
    const spot = spotOf(thing)();
    away = thing.id;
    render();
    paper.read(thing, () => spotOf(thing)() ?? spot, here.length > 1);
  }

  function go(month: MonthKey) {
    const s = getState();
    const [first, last] = [firstJar(s, today()), lastJar(s, today())];
    at = month < first ? first : month > last ? last : month;
    render();
  }

  function render() {
    const s = getState();
    const day = today();
    if (monthOf(day) !== now) {
      if (at === now) at = monthOf(day);
      now = monthOf(day);
    }
    const [first, last] = [firstJar(s, day), lastJar(s, day)];
    // After the newest jar stands the one of the next month, still empty.
    const next = addMonths(last, 1);
    const wanted = new Set<MonthKey>();
    for (let i = -FAR; i <= FAR; i++) {
      const month = addMonths(at, i);
      if (month < first || month > next) continue;
      wanted.add(month);
      const things = inMonth(s, month);
      let jar = drawn.get(month);
      if (!jar) {
        jar = document.createElement('button');
        jar.type = 'button';
        jar.className = 'good-jar';
        jar.dataset.month = month;
        jar.innerHTML = '<span class="good-art"></span><span class="good-label"></span>';
        drawn.set(month, jar);
        jars.append(jar);
      }
      const look = things.map((g) => `${g.id}${g.color}`).join() + (things.some((g) => g.id === away) ? away : '');
      if (jar.dataset.look !== look) {
        jar.dataset.look = look;
        jar.firstElementChild!.innerHTML = jarArt(things, away);
      }
      const [x, size, light] = PLACES[Math.abs(i)];
      jar.style.cssText = `--x:${Math.sign(i) * x};--s:${size};--o:${light};z-index:${FAR - Math.abs(i)}`;
      jar.dataset.far = String(Math.abs(i));
      const ahead = month === next;
      jar.classList.toggle('is-next', ahead);
      jar.disabled = ahead || Math.abs(i) === FAR;
      const name = i ? monthShort(month) : `${monthName(month)}${yearOf(month) === yearOf(day) ? '' : ` ${yearOf(month)}`}`;
      const label = jar.lastElementChild!;
      const days = Math.round((fromKey(`${month}-01`).getTime() - fromKey(day).getTime()) / 864e5);
      const more = ahead ? `in ${plural(days, 'day')}` : things.length ? plural(things.length, 'star') : 'empty';
      label.innerHTML = `${name}<span class="good-more">, ${more}</span>`;
      jar.title = ahead ? '' : i ? `${monthName(month)} ${yearOf(month)}` : things.length ? 'Pull one out' : '';
      jar.setAttribute('aria-label', `${monthName(month)} ${yearOf(month)}, ${plural(things.length, 'good thing')}`);
    }
    for (const [month, jar] of drawn) {
      if (wanted.has(month)) continue;
      jar.remove();
      drawn.delete(month);
    }

    $('.good-room').dataset.season = SEASONS[Math.floor((Number(at.slice(5)) % 12) / 3)];
    for (const step of root.querySelectorAll<HTMLElement>('.good-step')) {
      const end = monthsBetween(at, step.dataset.step === '1' ? last : first) === 0;
      step.setAttribute('aria-disabled', String(end));
    }
    const year = yearOf(at);
    const count = inYear(s, year).length;
    $('.good-count').textContent = `${count} ${year === yearOf(day) ? 'this year' : `in ${year}`}`;
    pdf.title = `Save ${year} as a PDF`;
    pdf.setAttribute('aria-label', pdf.title);

    const newest = s.goodThings.filter((g) => g.id !== away).at(-1);
    const words = document.createElement('b');
    words.textContent = newest?.text ?? '';
    words.dir = 'auto';
    if (notice) says.replaceChildren(notice);
    else if (newest) says.replaceChildren(newest.on === day ? 'Newest, today' : 'Newest', words);
    else says.replaceChildren('Your first star goes in this jar.');
  }

  jars.addEventListener('click', (e) => {
    const jar = (e.target as Element).closest<HTMLElement>('.good-jar');
    if (!jar) return;
    const month = jar.dataset.month!;
    if (month === at) pull((e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id);
    else go(month);
  });
  root.addEventListener('click', (e) => {
    const target = e.target as Element;
    const step = target.closest<HTMLElement>('[data-step]')?.dataset.step;
    if (step) go(addMonths(at, Number(step)));
    const does = target.closest<HTMLElement>('[data-do]')?.dataset.do;
    if (does === 'pull') pull();
    if (does === 'add') paper.write();
  });
  pdf.addEventListener('click', async () => {
    const year = yearOf(at);
    if (!inYear(getState(), year).length) return say(`There is nothing in ${year} yet.`);
    say('Saving…');
    try {
      say(`Saved: ${await saveYear(year)}`);
    } catch (err) {
      console.error('Could not save the PDF', err);
      say("The PDF couldn't be saved. Check that your disk is not full, and that no other program has it open.");
    }
  });

  render();
  const off = subscribe(() => {
    render();
    paper.newDay();
  });
  return () => {
    off();
    clearTimeout(noticeTimer);
    paper.destroy();
    root.replaceChildren();
  };
}
