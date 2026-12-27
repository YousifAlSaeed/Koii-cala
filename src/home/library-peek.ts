/** Rest the mouse on a book in the shelf: it slides out and turns to its cover, and a card says what it is. */
const REST_MS = 280;
/** With one book out already, the next one is faster. */
const NEXT_MS = 110;
const TURN_MS = 520;
/** A small book comes closer until its cover can be seen well. */
const TALL = 170;
const EDGE = 8;
const GAP = 12;

export interface Size { width: number; height: number }
export interface Box extends Size { left: number; top: number }

const within = (n: number, size: number, room: number) => Math.max(EDGE, Math.min(n, room - size - EDGE));

/** Where the open book and its card go: over the gap it left, beside each other, always inside the window. */
export function placeBook(spine: Box, card: Size, room: Size) {
  const height = Math.min(Math.max(spine.height, TALL), room.height - 2 * EDGE);
  // The pages stick out a little past the cover.
  const width = height * 0.7 * 1.05;
  const top = within(spine.top + spine.height * 0.65 - height, height, room.height);
  let left = within(spine.left + (spine.width - width) / 2, width, room.width);
  const both = width + GAP + card.width;
  let cardLeft = left + width + GAP;
  let cardTop = within(top + (height - card.height) / 2, card.height, room.height);
  if (left + both > room.width - EDGE) {
    if (left - GAP - card.width >= EDGE) cardLeft = left - GAP - card.width;
    else if (both <= room.width - 2 * EDGE) {
      left = room.width - EDGE - both;
      cardLeft = left + width + GAP;
    } else {
      // No room beside it.
      cardLeft = within(left + (width - card.width) / 2, card.width, room.width);
      const above = top - GAP - card.height;
      cardTop = above >= EDGE ? above : within(top + height + GAP, card.height, room.height);
    }
  }
  return { book: { left, top, width, height }, card: { left: cardLeft, top: cardTop } };
}

export interface Peek {
  /** Color and lettering, as on the spine. */
  look: string;
  cover: string;
  card: string;
}

function pullOut(spine: HTMLElement, host: HTMLElement, { look, cover, card }: Peek, gone: () => void) {
  const box = document.createElement('div');
  box.className = 'lib-peek';
  // On top of everything, and never in the way of the mouse.
  box.popover = 'manual';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="lib-pulled" style="${look}"><span class="lib-spine">${spine.innerHTML}</span><span class="lib-cover">${cover}</span></div><div class="lib-tag">${card}</div>`;
  const [book, tag] = box.children as unknown as HTMLElement[];
  const [back, front] = book.children as unknown as HTMLElement[];
  host.append(box);
  box.showPopover();

  // It is lifted a little by the mouse already, see .is-out.
  const slot = spine.parentElement!.getBoundingClientRect();
  const from = { left: slot.left, top: slot.bottom - spine.offsetHeight - 5, width: spine.offsetWidth, height: spine.offsetHeight };
  const to = placeBook(from, { width: tag.offsetWidth, height: tag.offsetHeight }, { width: innerWidth, height: innerHeight });
  const small = from.height / to.book.height;
  book.style.setProperty('--bh', `${to.book.height}px`);
  book.style.left = `${to.book.left}px`;
  book.style.top = `${to.book.top}px`;
  back.style.width = `${from.width / small}px`;
  back.style.setProperty('--fs', `${parseFloat(getComputedStyle(spine.firstElementChild!).fontSize) / small}px`);
  tag.style.left = `${to.card.left}px`;
  tag.style.top = `${to.card.top}px`;
  spine.classList.add('is-out');

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const move = (el: HTMLElement, frames: Keyframe[], delay = 0) =>
    el.animate(frames, { delay: calm ? 0 : delay, duration: calm ? 0 : TURN_MS - delay, fill: 'both' });
  const x = from.left + from.width - to.book.left;
  const y = from.top + from.height - to.book.top - to.book.height;
  // Out of the shelf first, then the spine turns away and the cover comes round.
  const slide = move(book, [
    { transform: `translate(${x}px, ${y}px) scale(${small})`, easing: 'cubic-bezier(0.3, 0, 0.4, 1)' },
    { transform: `translate(${x}px, ${y * 0.3}px) scale(${small + (1 - small) * 0.4})`, offset: 0.4, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
    { transform: 'translate(0, 0) scale(1)' },
  ]);
  const moves = [
    slide,
    move(back, [
      { transform: 'scaleX(1)' },
      { transform: 'scaleX(1)', offset: 0.36 },
      { transform: 'scaleX(0.7)', offset: 0.6 },
      { transform: 'scaleX(0)', offset: 0.92 },
      { transform: 'scaleX(0)' },
    ]),
    move(front, [
      { transform: 'scaleX(0)', filter: 'brightness(0.55)' },
      { transform: 'scaleX(0)', filter: 'brightness(0.55)', offset: 0.36 },
      { transform: 'scaleX(0.7)', filter: 'brightness(0.8)', offset: 0.6 },
      { transform: 'scaleX(1)', filter: 'brightness(1)', offset: 0.92 },
      { transform: 'scaleX(1)', filter: 'brightness(1)' },
    ]),
    move(tag, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], TURN_MS * 0.55),
  ];

  const drop = () => {
    box.remove();
    spine.classList.remove('is-out');
    gone();
  };
  return {
    drop,
    /** Back into its place, the same way. */
    putBack() {
      if (calm) return drop();
      slide.onfinish = drop;
      for (const each of moves) {
        each.updatePlaybackRate(-1.7);
        each.play();
      }
    },
  };
}

/** `peek` says what to show for a book, or nothing while the mouse should be left alone. */
export function watchSpines(shelves: HTMLElement[], host: HTMLElement, peek: (id: string) => Peek | undefined) {
  /** The spine under the mouse. */
  let over: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let out: ReturnType<typeof pullOut> | undefined;
  /** With the books on their way back. */
  const all = new Set<ReturnType<typeof pullOut>>();

  const back = () => {
    clearTimeout(timer);
    out?.putBack();
    out = undefined;
  };
  const drop = () => {
    clearTimeout(timer);
    all.forEach((each) => each.drop());
    out = undefined;
  };
  function rest(spine: HTMLElement) {
    const wait = out ? NEXT_MS : REST_MS;
    back();
    const pull = () => {
      // Still on its way back from the last time.
      if (spine.classList.contains('is-out')) return void (timer = setTimeout(pull, 60));
      const what = spine.isConnected && peek(spine.dataset.book!);
      if (!what) return;
      const pulled = pullOut(spine, host, what, () => all.delete(pulled));
      all.add((out = pulled));
    };
    timer = setTimeout(pull, wait);
  }

  const spineOf = (e: Event) => (e.target as Element).closest?.<HTMLElement>('.lib-spine') ?? undefined;
  const onOver = (e: PointerEvent) => {
    // A finger has no way to rest on a book. A tap opens it.
    if (e.pointerType === 'touch') return;
    const spine = spineOf(e);
    if (spine === over) return;
    over = spine;
    if (spine) rest(spine);
    else back();
  };
  const onLeave = () => {
    over = undefined;
    back();
  };
  // The Tab key too, but not when the page itself moves the focus.
  const onKeyUp = (e: KeyboardEvent) => {
    const spine = e.key === 'Tab' && spineOf(e);
    if (spine) rest(spine);
  };
  for (const shelf of shelves) {
    shelf.addEventListener('pointerover', onOver);
    shelf.addEventListener('pointerleave', onLeave);
    shelf.addEventListener('click', back);
    shelf.addEventListener('focusout', back);
    shelf.addEventListener('keyup', onKeyUp);
  }
  const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && back();
  const onScroll = () => {
    over = undefined;
    drop();
  };
  document.addEventListener('keydown', onKeyDown);
  addEventListener('scroll', onScroll, true);
  addEventListener('resize', drop);
  return {
    drop,
    stop() {
      drop();
      document.removeEventListener('keydown', onKeyDown);
      removeEventListener('scroll', onScroll, true);
      removeEventListener('resize', drop);
    },
  };
}
