/** Rest the mouse on a book in the shelf: it tips out by its top, as if pulled with a finger, and a card says what it is. */
const REST_MS = 280;
/** With one book out already, the next one is faster. */
const NEXT_MS = 110;
const TIP_MS = 420;
/** How far it leans out, and how far it turns to the side, in degrees. */
const LEAN = 24;
const TURN = 17;
/** From the spine to the other edge, as a part of its height. Covers have the same shape. */
const DEPTH = 0.7;
const EDGE = 8;
const GAP = 12;

export interface Size { width: number; height: number }
export interface Box extends Size { left: number; top: number }

const within = (n: number, size: number, room: number) => Math.max(EDGE, Math.min(n, room - size - EDGE));

/** Where the card goes: above the book, or beside it when there is no room, and always inside the window. */
export function placeCard(book: Box, card: Size, room: Size): { left: number; top: number } {
  const above = book.top - GAP - card.height;
  if (above >= EDGE) return { left: within(book.left + (book.width - card.width) / 2, card.width, room.width), top: above };
  const top = within(book.top + (book.height - card.height) / 2, card.height, room.height);
  const right = book.left + book.width + GAP;
  const left = book.left - GAP - card.width;
  // Where neither side has enough room, the one with the most, so it covers as little of the book as it can.
  const onRight = right + card.width <= room.width - EDGE || (left < EDGE && book.left + book.width / 2 < room.width / 2 + EDGE);
  return { left: within(onRight ? right : left, card.width, room.width), top };
}

export interface Peek {
  /** Color and lettering, as on the spine. */
  look: string;
  card: string;
}

function tipOut(spine: HTMLElement, host: HTMLElement, { look, card }: Peek, gone: () => void) {
  const box = document.createElement('div');
  box.className = 'lib-peek';
  // On top of everything, and never in the way of the mouse.
  box.popover = 'manual';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="lib-tipped" style="${look}"><i class="lib-side"></i><i class="lib-pages"></i><span class="lib-spine">${spine.innerHTML}</span></div><div class="lib-tag">${card}</div>`;
  const [book, tag] = box.children as unknown as HTMLElement[];
  const [side, pages, front] = book.children as unknown as HTMLElement[];
  host.append(box);
  box.showPopover();

  const slot = spine.parentElement!.getBoundingClientRect();
  const width = spine.offsetWidth;
  const height = spine.offsetHeight;
  const depth = height * DEPTH;
  book.style.cssText += `;left:${slot.left}px;top:${slot.bottom - height}px;width:${width}px;height:${height}px`;
  // The spine takes its sizes from these.
  book.style.setProperty('--bh', `${height / parseFloat(book.style.getPropertyValue('--h'))}px`);
  book.style.setProperty('--fs', getComputedStyle(spine.firstElementChild!).fontSize);
  pages.style.height = `${depth}px`;
  side.style.width = `${depth}px`;
  // Only what is in front of the other books: nothing at the bottom, the most at the top.
  const lean = (LEAN * Math.PI) / 180;
  side.style.clipPath = `polygon(0 0, ${(Math.tan(lean) / DEPTH) * 100}% 0, 0 100%)`;
  const tall = height * (Math.cos(lean) + DEPTH * Math.sin(lean)) * 1.06;
  const at = placeCard({ left: slot.left, top: slot.bottom - tall, width: width + height * 0.16, height: tall }, { width: tag.offsetWidth, height: tag.offsetHeight }, { width: innerWidth, height: innerHeight });
  tag.style.left = `${at.left}px`;
  tag.style.top = `${at.top}px`;
  spine.classList.add('is-out');

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const move = (el: HTMLElement, frames: Keyframe[], delay = 0) =>
    el.animate(frames, { delay: calm ? 0 : delay, duration: calm ? 0 : TIP_MS - delay, easing: 'cubic-bezier(0.25, 0.6, 0.3, 1)', fill: 'both' });
  // The three sides of the book turn around the same point, the middle of its foot. The mouse has lifted it a little already, see .is-out.
  const tip = (el: HTMLElement, place: string) =>
    move(el, [
      { transform: `perspective(${height * 6}px) translate3d(0, -5px, 0) rotateY(0deg) rotateX(0deg) ${place}` },
      { transform: `perspective(${height * 6}px) translate3d(0, 0, ${height * 0.12}px) rotateY(${-TURN}deg) rotateX(${-LEAN}deg) ${place}` },
    ]);
  const main = tip(front, '');
  const moves = [
    main,
    tip(pages, `translateY(${-height}px) rotateX(90deg)`),
    tip(side, `translateX(${width / 2}px) rotateY(90deg)`),
    move(tag, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], TIP_MS * 0.35),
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
      main.onfinish = drop;
      for (const each of moves) {
        each.updatePlaybackRate(-1.5);
        each.play();
      }
    },
  };
}

/** `peek` says what to show for a book, or nothing while the mouse should be left alone. */
export function watchSpines(shelves: HTMLElement[], host: HTMLElement, peek: (id: string) => Peek | undefined) {
  /** Where the mouse is, while it is on the shelves, and the spine under it. */
  let mouse: { x: number; y: number } | undefined;
  let over: HTMLElement | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let out: ReturnType<typeof tipOut> | undefined;
  /** With the books on their way back. */
  const all = new Set<ReturnType<typeof tipOut>>();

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
    const tip = () => {
      // Still on its way back from the last time.
      if (spine.classList.contains('is-out')) return void (timer = setTimeout(tip, 60));
      const what = spine.isConnected && peek(spine.dataset.book!);
      if (!what) return;
      const tipped = tipOut(spine, host, what, () => all.delete(tipped));
      all.add((out = tipped));
    };
    timer = setTimeout(tip, wait);
  }

  const spineOf = (el: EventTarget | null) => (el as Element | null)?.closest?.<HTMLElement>('.lib-spine') ?? undefined;
  const onOver = (e: PointerEvent) => {
    // A finger has no way to rest on a book. A tap opens it.
    if (e.pointerType === 'touch') return;
    mouse = { x: e.clientX, y: e.clientY };
    const spine = spineOf(e.target);
    if (spine === over) return;
    over = spine;
    if (spine) rest(spine);
    else back();
  };
  const onLeave = () => {
    mouse = over = undefined;
    back();
  };
  // The Tab key too, but not when the page itself moves the focus.
  const onKeyUp = (e: KeyboardEvent) => {
    const spine = e.key === 'Tab' && spineOf(e.target);
    if (spine) rest(spine);
  };
  for (const shelf of shelves) {
    shelf.addEventListener('pointerover', onOver);
    shelf.addEventListener('pointermove', onOver);
    shelf.addEventListener('pointerleave', onLeave);
    shelf.addEventListener('click', back);
    shelf.addEventListener('focusout', back);
    shelf.addEventListener('keyup', onKeyUp);
  }
  const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && back();
  // The books move under a mouse that stands still. Once they stop, the one that is there now tips out.
  const onScroll = () => {
    drop();
    if (!mouse) return;
    const { x, y } = mouse;
    timer = setTimeout(() => {
      const spine = spineOf(document.elementFromPoint(x, y));
      over = spine && shelves.some((shelf) => shelf.contains(spine)) ? spine : undefined;
      if (over) rest(over);
    }, 120);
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
