/** Rest the mouse on a book in the shelf: it comes out a little, turned and leaning as if held in a hand, and a card says what it is. */
const REST_MS = 280;
/** With one book out already, the next one is faster. */
const NEXT_MS = 110;
const MOVE_MS = 480;
/** How the book is held, in degrees: turned to its cover, leaning to the side, and with a little of its top showing. */
const TURN = 46;
const LEAN = 7;
const TIP = 17;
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
  cover: string;
  card: string;
}

function takeOut(spine: HTMLElement, host: HTMLElement, { look, cover, card }: Peek, gone: () => void) {
  const box = document.createElement('div');
  box.className = 'lib-peek';
  // On top of everything, and never in the way of the mouse.
  box.popover = 'manual';
  box.setAttribute('aria-hidden', 'true');
  box.innerHTML = `<div class="lib-held" style="${look}"><i class="lib-pages"></i><span class="lib-side">${cover}</span><span class="lib-spine">${spine.innerHTML}</span></div><div class="lib-tag">${card}</div>`;
  const [book, tag] = box.children as unknown as HTMLElement[];
  const [pages, side, front] = book.children as unknown as HTMLElement[];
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

  // The three sides turn around the same point, the middle of the book's foot.
  const sides = [front, pages, side];
  const deep = `perspective(${height * 5}px)`;
  const held = (to: 1 | -1) => {
    side.classList.toggle('is-back', to < 0);
    const places = ['', `translateY(${-height}px) rotateX(90deg)`, `translateX(${(to * width) / 2}px) rotateY(${to * 90}deg)`];
    // The mouse has lifted it a little already, see .is-out.
    const from = places.map((place) => `${deep} translate3d(0, -5px, 0) rotateZ(0deg) rotateX(0deg) rotateY(0deg) ${place}`);
    const until = places.map((place) => `${deep} translate3d(0, -4px, ${height * 0.3}px) rotateZ(${-to * LEAN}deg) rotateX(${-TIP}deg) rotateY(${-to * TURN}deg) ${place}`);
    sides.forEach((el, i) => (el.style.transform = until[i]));
    const all = sides.map((el) => el.getBoundingClientRect());
    const left = Math.min(...all.map((at) => at.left));
    const top = Math.min(...all.map((at) => at.top));
    const place = { left, top, width: Math.max(...all.map((at) => at.right)) - left, height: Math.max(...all.map((at) => at.bottom)) - top };
    return { from, until, place };
  };
  let hold = held(1);
  // No room for its cover at the end of the window: it turns the other way, and shows its back.
  if (hold.place.left + hold.place.width > innerWidth - EDGE) hold = held(-1);
  const at = placeCard(hold.place, { width: tag.offsetWidth, height: tag.offsetHeight }, { width: innerWidth, height: innerHeight });
  tag.style.left = `${at.left}px`;
  tag.style.top = `${at.top}px`;
  spine.classList.add('is-out');

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const move = (el: HTMLElement, frames: Keyframe[], delay = 0) =>
    el.animate(frames, { delay: calm ? 0 : delay, duration: calm ? 0 : MOVE_MS - delay, easing: 'cubic-bezier(0.3, 0.5, 0.2, 1)', fill: 'both' });
  const moves = [
    // The light falls on the cover, so the spine gets darker as it turns away.
    ...sides.map((el, i) => move(el, [{ transform: hold.from[i], filter: 'brightness(1)' }, { transform: hold.until[i], filter: `brightness(${i ? 1 : 0.78})` }])),
    move(tag, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], MOVE_MS * 0.35),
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
      moves[0].onfinish = drop;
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
  let out: ReturnType<typeof takeOut> | undefined;
  /** With the books on their way back. */
  const all = new Set<ReturnType<typeof takeOut>>();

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
    const take = () => {
      // Still on its way back from the last time.
      if (spine.classList.contains('is-out')) return void (timer = setTimeout(take, 60));
      const what = spine.isConnected && peek(spine.dataset.book!);
      if (!what) return;
      const taken = takeOut(spine, host, what, () => all.delete(taken));
      all.add((out = taken));
    };
    timer = setTimeout(take, wait);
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
  // The books move under a mouse that stands still. Once they stop, the one that is there now comes out.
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
