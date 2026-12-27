import { bookSeed, clampPage, finishedBooks, finishedInYear, moveBook, readingNow, upNext } from '../core/books';
import { fromKey, today } from '../core/dates';
import { getState, subscribe, update, updateSettings } from '../core/store';
import { MAX_BOOK_GOAL, type Book } from '../core/types';
import { BOWL, COVERS, LOTUS, ring } from './library-art';
import { watchSpines } from './library-peek';
import { anchorPopup } from './popup';

const NOTICE_MS = 8000;
/** The small shelf shows this many books in progress; the open library shows them all. */
const SMALL_READING = 2;
const SMALL_FINISHED = 40;

/** Name, cover and the color of its lettering. */
const COLORS = [
  ['Blue', '#35607f', '#f3efe4'],
  ['Gold', '#d6ab5c', '#17222d'],
  ['Pink', '#d98a9c', '#17222d'],
  ['Green', '#6f9159', '#101a12'],
  ['Orange', '#e0764c', '#17222d'],
  ['Teal', '#3f7470', '#f3efe4'],
  ['Purple', '#8f8ac4', '#17222d'],
  ['White', '#dfe3dc', '#17222d'],
] as const;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const PLUS = icon('<path d="M12 5v14M5 12h14"/>');
const OPEN = icon('<path d="M7 17 17 7M9 7h8v8"/>');
const CLOSE = icon('<path d="m7 7 10 10M17 7 7 17"/>');

/** Titles are typed by the user, so they never reach the page as HTML. */
const esc = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cleanText = (text: FormDataEntryValue | null) => String(text ?? '').trim().replace(/\s+/g, ' ');
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Color and size. Thicker books have wider spines. */
function look(book: Book): string {
  const [, color, ink] = COLORS[book.color] ?? COLORS[0];
  const seed = bookSeed(book.id);
  const width = 0.165 + Math.min(book.pages, 900) / 14000;
  return `--c:${color};--ink:${ink};--h:${(0.86 + seed * 0.14).toFixed(3)};--w:${width.toFixed(3)}`;
}

const faceHtml = (book: Book) =>
  `<span class="lib-face">${COVERS[Math.floor(bookSeed(book.id) * COVERS.length)]}<span class="lib-face-text"><b dir="auto">${esc(book.title)}</b><i dir="auto">${esc(book.author)}</i></span></span>`;

const coverHtml = (book: Book) => {
  const title = esc(book.title);
  const mark = 16 + (62 * book.page) / book.pages;
  return `
    <li class="lib-now">
      <button type="button" data-book="${book.id}" aria-label="${title}, page ${book.page} of ${book.pages}" title="Update your page">
        <span class="lib-cover" style="${look(book)}">
          ${faceHtml(book)}
          <span class="lib-ribbon" style="height:${mark}%"></span>
        </span>
        <span class="lib-info"><b dir="auto">${title}</b><span>Page ${book.page} of ${book.pages}</span></span>
      </button>
    </li>`;
};

const finishedDay = (book: Book) => book.finishedOn && fromKey(book.finishedOn).toLocaleDateString(undefined, { dateStyle: 'long' });

/** Beside a book that is pulled out of the shelf. */
const tagHtml = (book: Book) => {
  const day = finishedDay(book);
  return `<b dir="auto">${esc(book.title)}</b>${book.author ? `<span dir="auto">${esc(book.author)}</span>` : ''}<p>${plural(book.pages, 'page')}</p><p>${day ? `Finished on ${day}` : 'Up next'}</p>`;
};

const spineHtml = (book: Book, says: string) => `
  <li class="lib-slot">
    <button type="button" class="lib-spine" data-book="${book.id}" style="${look(book)}" aria-label="${esc([book.title, book.author, plural(book.pages, 'page'), says].filter(Boolean).join(', '))}"><span dir="auto">${esc(book.title)}</span></button>
  </li>`;

type Card = 'add' | 'goal' | 'book' | 'edit';

/** The shelf under the hobbies, and the full library it opens over the whole screen. */
export function mountLibrary(root: HTMLElement, onOpen: (open: boolean) => void): () => void {
  const home = root.closest<HTMLElement>('.home')!;
  root.innerHTML = '<div class="lib"></div>';
  const page = document.createElement('section');
  page.className = 'lib-page';
  page.setAttribute('aria-label', 'Your library');
  const card = document.createElement('form');
  card.className = 'lib-card panel-popup';
  card.popover = 'auto';
  card.noValidate = true;
  card.setAttribute('role', 'dialog');
  home.append(page, card);
  const small = root.querySelector<HTMLElement>('.lib')!;

  let open = false;
  let drawn = '';

  // --- Notice in the header: "Removed Wintering [Undo]" ---
  let notice: { text: string; undo: () => void } | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  function setNotice(next?: typeof notice) {
    clearTimeout(noticeTimer);
    notice = next;
    render();
    if (!next) return;
    const expire = () => {
      // Never vanish from under the pointer or the keyboard focus.
      if (home.querySelector('.lib-notice:is(:hover, :focus-within)')) noticeTimer = setTimeout(expire, NOTICE_MS);
      else setNotice();
    };
    noticeTimer = setTimeout(expire, NOTICE_MS);
  }

  // --- Drawing ---
  function header(full: boolean): string {
    const state = getState();
    const done = finishedInYear(state, today());
    const says = notice
      ? `<span class="lib-notice"><span role="status" dir="auto">${esc(notice.text)}</span><button type="button" class="home-btn" data-act="undo">Undo</button></span>`
      : `<span class="lib-count">${state.books.length ? `${done} finished this year` : ''}</span>`;
    return `
      <header class="lib-head">
        <h2>Library</h2>${says}
        <button type="button" class="panel-icon panel-open" data-act="add" title="Add a book" aria-label="Add a book">${PLUS}</button>
        ${
          full
            ? `<button type="button" class="panel-icon panel-open" data-act="close" title="Back to the pond" aria-label="Back to the pond">${CLOSE}</button>`
            : `<button type="button" class="panel-icon panel-open" data-act="open" title="Open the library" aria-label="Open the library">${OPEN}</button>`
        }
      </header>`;
  }

  const EMPTY = `
    <div class="lib-empty">
      <p>What are you reading?</p>
      <p class="lib-empty-more">Add a book, and keep your page as you go. Finished books stay on your shelf.</p>
      <button type="button" class="home-btn" data-act="add">Add a book</button>
    </div>`;

  /** Two shelves in both sizes: reading and up next on top, finished books and the goal below. */
  function shelves(full: boolean): string {
    const state = getState();
    const done = finishedInYear(state, today());
    const goal = state.settings.bookGoal;
    const year = today().slice(0, 4);
    const now = readingNow(state).slice(0, full ? undefined : SMALL_READING).map(coverHtml).join('');
    const next = upNext(state).map((b) => spineHtml(b, 'up next')).join('');
    const finished = finishedBooks(state).slice(0, full ? undefined : SMALL_FINISHED).map((b) => spineHtml(b, 'finished')).join('');
    const none = '<li class="lib-none">Nothing in progress. Pick a book or add one.</li>';
    const top = full
      ? `<ul class="lib-row" aria-label="Reading now and up next">${now || none}<li class="lib-gap" role="presentation"></li>${next}</ul>`
      : `<ul class="lib-reading" aria-label="Reading now">${now || none}</ul><ul class="lib-rest lib-next" aria-label="Up next">${next}</ul>`;
    return `
      <div class="lib-shelf">${top}${LOTUS}</div>
      <div class="lib-shelf">
        <ul class="${full ? 'lib-row' : 'lib-rest'}" aria-label="Finished">${finished || '<li class="lib-none">Books you finish stand here.</li>'}</ul>
        <button type="button" class="lib-frame" data-act="goal" title="Change your goal" aria-label="${done} of ${plural(goal, 'book')} in ${year}. Change your goal"><span>${ring(done, Math.min(1, done / goal))}of ${goal} in ${year}</span></button>
        ${BOWL}
      </div>`;
  }

  const drawSmall = () => header(false) + (getState().books.length ? shelves(false) : EMPTY);
  const drawFull = () => header(true) + shelves(true);

  /** Fades the end of a row that has more books than fit. */
  function markEnds() {
    for (const row of page.querySelectorAll<HTMLElement>('.lib-row')) {
      const left = Math.abs(row.scrollLeft);
      row.classList.toggle('has-before', left > 2);
      row.classList.toggle('has-after', left + row.clientWidth < row.scrollWidth - 2);
    }
  }

  function render() {
    const { books, settings } = getState();
    if (settings.compact && open) setOpen(false);
    const key = JSON.stringify([books, settings.bookGoal, today().slice(0, 4), notice?.text]);
    if (key === drawn) return;
    drawn = key;
    spines.drop();

    // The focused button and the scrolled rows survive being drawn again.
    const focused = document.activeElement as HTMLElement | null;
    const host = focused && [small, page].find((el) => el.contains(focused));
    const { book, act } = focused?.dataset ?? {};
    const scrolled = [...page.querySelectorAll<HTMLElement>('.lib-row')].map((row) => row.scrollLeft);
    small.innerHTML = drawSmall();
    page.innerHTML = drawFull();
    page.querySelectorAll<HTMLElement>('.lib-row').forEach((row, i) => (row.scrollLeft = scrolled[i] ?? 0));
    markEnds();
    if (!host) return;
    const again = book
      ? host.querySelector<HTMLElement>(`[data-book="${CSS.escape(book)}"]`)
      : act && host.querySelector<HTMLElement>(`[data-act="${act}"]`);
    (again || host.querySelector<HTMLElement>('[data-act="add"]'))?.focus({ preventScroll: true });
  }

  // --- Full view ---
  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    page.classList.toggle('is-open', open);
    for (const el of home.children) if (el !== page && el !== card) (el as HTMLElement).inert = open;
    page.inert = !open;
    onOpen(open);
    (open ? page : small).querySelector<HTMLElement>(open ? '[data-act="close"]' : '[data-act="open"]')?.focus({ preventScroll: true });
  }
  page.inert = true;

  // --- The little window: add a book, update a page, edit, or change the goal ---
  let opener: HTMLElement = root;
  let closed = { by: opener, at: 0 };
  let submit: (data: FormData) => string | void = () => {};
  const unanchor = anchorPopup(card, () => opener);
  card.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState === 'closed') closed = { by: opener, at: performance.now() };
  });

  const field = (label: string, name: string, attrs: string) => `<label>${label}<input name="${name}" autocomplete="off" ${attrs} /></label>`;
  const swatches = (chosen: number) =>
    `<div class="lib-colors" role="radiogroup" aria-label="Cover color">${COLORS.map(
      ([name, color], i) =>
        `<input type="radio" name="color" value="${i}" style="--c:${color}" aria-label="${name}" title="${name}"${i === chosen ? ' checked' : ''} />`,
    ).join('')}</div>`;
  const ERROR = '<p class="lib-error" role="status"></p>';
  const details = (b?: Book) =>
    field('Title', 'title', `type="text" maxlength="120" dir="auto" value="${esc(b?.title ?? '')}"`) +
    field('Author', 'author', `type="text" maxlength="80" dir="auto" value="${esc(b?.author ?? '')}"`) +
    field('Number of pages', 'pages', `type="number" min="1" max="99999" inputmode="numeric" value="${b?.pages ?? ''}"`) +
    swatches(b?.color ?? getState().books.length % COLORS.length);

  /** What was typed about a book, or what is wrong with it. */
  function readDetails(data: FormData): Pick<Book, 'title' | 'author' | 'pages' | 'color'> | string {
    const title = cleanText(data.get('title'));
    const pages = Math.floor(Number(data.get('pages')));
    if (!title) return 'Enter a title';
    if (!(pages >= 1 && pages <= 99999)) return 'Enter how many pages it has';
    return { title, author: cleanText(data.get('author')), pages, color: Number(data.get('color')) || 0 };
  }

  const change = (id: string, edit: (book: Book) => void) =>
    update((s) => {
      const book = s.books.find((b) => b.id === id);
      if (book) edit(book);
    });

  function remove(book: Book) {
    const at = getState().books.findIndex((b) => b.id === book.id);
    if (at < 0) return;
    update((s) => void s.books.splice(at, 1));
    setNotice({
      text: `Removed ${book.title}`,
      undo: () => update((s) => void s.books.splice(at, 0, book)),
    });
  }

  function fill(kind: Card, book?: Book): void {
    if (kind === 'add') {
      card.setAttribute('aria-label', 'Add a book');
      card.innerHTML = `<h3>Add a book</h3>${details()}
        <div class="lib-pick" role="radiogroup" aria-label="Shelf">
          <label><input type="radio" name="shelf" value="reading" checked />Reading now</label>
          <label><input type="radio" name="shelf" value="next" />Up next</label>
        </div>${ERROR}
        <div class="lib-actions"><button class="home-btn lib-main">Add book</button></div>`;
      submit = (data) => {
        const typed = readDetails(data);
        if (typeof typed === 'string') return typed;
        const shelf = data.get('shelf') === 'next' ? 'next' : 'reading';
        update((s) => void s.books.push({ id: crypto.randomUUID(), ...typed, page: 0, shelf }));
      };
      return;
    }
    if (kind === 'goal') {
      card.setAttribute('aria-label', 'Your goal');
      card.innerHTML = `<h3>Your goal</h3>${field('Books to finish in a year', 'goal', `type="number" min="1" max="${MAX_BOOK_GOAL}" inputmode="numeric" value="${getState().settings.bookGoal}"`)}${ERROR}
        <div class="lib-actions"><button class="home-btn lib-main">Save</button></div>`;
      submit = (data) => {
        const goal = Math.floor(Number(data.get('goal')));
        if (!(goal >= 1 && goal <= MAX_BOOK_GOAL)) return `Enter a number from 1 to ${MAX_BOOK_GOAL}`;
        updateSettings({ bookGoal: goal });
      };
      return;
    }
    if (!book) return;
    const { id } = book;
    if (kind === 'edit') {
      card.setAttribute('aria-label', 'Edit book');
      card.innerHTML = `<h3>Edit book</h3>${details(book)}${ERROR}
        <div class="lib-actions"><button class="home-btn lib-main">Save</button></div>`;
      submit = (data) => {
        const typed = readDetails(data);
        if (typeof typed === 'string') return typed;
        change(id, (b) => Object.assign(b, typed, { page: clampPage(b.page, typed.pages) }));
      };
      return;
    }

    const head = `<h3 dir="auto">${esc(book.title)}</h3>${book.author ? `<p class="lib-by" dir="auto">${esc(book.author)}</p>` : ''}`;
    const foot = `<div class="lib-foot"><button type="button" data-do="edit">Edit</button><button type="button" data-do="remove">Remove</button></div>`;
    card.setAttribute('aria-label', book.title);
    if (book.shelf === 'reading') {
      card.innerHTML = `${head}${field(`I'm on page (of ${book.pages})`, 'page', `type="number" min="0" max="${book.pages}" inputmode="numeric" value="${book.page}"`)}${ERROR}
        <div class="lib-actions"><button type="button" class="home-btn" data-do="finished">Finished it</button><button class="home-btn lib-main">Save</button></div>${foot}`;
      submit = (data) => {
        const typed = String(data.get('page'));
        const at = Number(typed);
        if (!typed || !(at >= 0 && at <= book.pages)) return `Enter a page from 0 to ${book.pages}`;
        change(id, (b) => (b.page = clampPage(at, b.pages)));
      };
      return;
    }
    const day = finishedDay(book);
    card.innerHTML = `${head}<p class="lib-says">${day ? `Finished on ${day}` : `Up next, ${plural(book.pages, 'page')}`}</p>
      <div class="lib-actions"><button type="button" class="home-btn${day ? '' : ' lib-main'}" data-do="reading">${day ? 'Back to reading' : 'Start reading'}</button></div>${foot}`;
    submit = () => {};
  }

  const spines = watchSpines([small, page], home, (id) => {
    const book = getState().books.find((b) => b.id === id);
    // The little window says it all already.
    return book && !card.matches(':popover-open') ? { look: look(book), cover: faceHtml(book), card: tagHtml(book) } : undefined;
  });

  let shown: Book | undefined;
  function showCard(kind: Card, from: HTMLElement, book?: Book) {
    // A second click on the same button has just closed it.
    if (closed.by === from && performance.now() - closed.at < 150) return;
    opener = from;
    shown = book;
    fill(kind, book);
    card.showPopover();
    card.querySelector<HTMLInputElement>('input, button')?.focus();
    if (kind === 'book') card.querySelector<HTMLInputElement>('input')?.select();
  }

  /** Back to the button that opened the little window, which may have been drawn again since. */
  function refocus() {
    const { book, act } = opener.dataset;
    const host = open ? page : small;
    const again = book ? `[data-book="${CSS.escape(book)}"]` : `[data-act="${act}"]`;
    (host.querySelector<HTMLElement>(again) ?? host.querySelector<HTMLElement>('[data-act="add"]'))?.focus({ preventScroll: true });
  }

  card.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = new FormData(card);
    const problem = submit(data);
    if (problem) {
      card.querySelector('.lib-error')!.textContent = problem;
      return;
    }
    card.hidePopover();
    refocus();
  });
  card.addEventListener('input', () => {
    const error = card.querySelector('.lib-error');
    if (error) error.textContent = '';
  });
  card.addEventListener('click', (e) => {
    const what = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (!what || !shown) return;
    const book = shown;
    if (what === 'edit') {
      fill('edit', book);
      card.querySelector('input')?.focus();
      // It is taller now, so it is placed again.
      card.dispatchEvent(new Event('toggle'));
      return;
    }
    card.hidePopover();
    if (what === 'remove') remove(book);
    else update((s) => moveBook(s, book.id, what as Book['shelf'], today()));
    refocus();
  });

  function onClick(e: MouseEvent) {
    const button = (e.target as Element).closest<HTMLElement>('[data-act], [data-book]');
    if (!button) return;
    const { act, book: id } = button.dataset;
    if (id) return showCard('book', button, getState().books.find((b) => b.id === id));
    if (act === 'open' || act === 'close') return setOpen(act === 'open');
    if (act === 'add' || act === 'goal') return showCard(act, button);
    if (act === 'undo') {
      const undo = notice?.undo;
      setNotice();
      undo?.();
    }
  }
  small.addEventListener('click', onClick);
  page.addEventListener('click', onClick);

  // --- Rows scroll sideways with an ordinary mouse wheel ---
  page.addEventListener(
    'wheel',
    (e) => {
      const row = (e.target as Element).closest<HTMLElement>('.lib-row');
      if (!row || row.scrollWidth <= row.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      row.scrollLeft += e.deltaY;
      e.preventDefault();
    },
    { passive: false },
  );
  page.addEventListener('scroll', markEnds, { capture: true, passive: true });
  const resized = new ResizeObserver(markEnds);
  resized.observe(page);

  const onKey = (e: KeyboardEvent) => {
    // An open little window closes first.
    if (e.key === 'Escape' && open && !e.defaultPrevented && !document.querySelector(':popover-open:not(.lib-peek)')) setOpen(false);
  };
  /** "Pond" in the side bar also leads back to the pond. */
  const onNav = (e: MouseEvent) => {
    if (open && (e.target as Element).closest('nav [data-view="home"]')) setOpen(false);
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('click', onNav);

  render();
  const off = subscribe(render);
  return () => {
    off();
    unanchor();
    spines.stop();
    clearTimeout(noticeTimer);
    resized.disconnect();
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('click', onNav);
    page.remove();
    card.remove();
    root.replaceChildren();
  };
}
