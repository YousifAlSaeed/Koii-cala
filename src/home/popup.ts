/** Keeps a popover under its button, always inside the window, which can be very small as a widget. */
export function anchorPopup(card: HTMLElement, opener: HTMLElement | (() => HTMLElement)): () => void {
  const within = (n: number, size: number, room: number) => Math.max(8, Math.min(n, room - size - 8));
  const isOpen = () => card.matches(':popover-open');
  const button = () => (typeof opener === 'function' ? opener() : opener);
  const place = () => {
    if (!isOpen()) return;
    const at = button().getBoundingClientRect();
    if (!at.width) return close(); // the widget has no room for some of these buttons
    card.style.left = `${within(at.right - card.offsetWidth, card.offsetWidth, innerWidth)}px`;
    card.style.top = `${within(at.bottom + 8, card.offsetHeight, innerHeight)}px`;
  };
  card.addEventListener('toggle', () => {
    button().classList.toggle('is-open', isOpen());
    place();
  });
  const close = () => {
    if (isOpen()) card.hidePopover();
  };
  // The page under it can scroll, which would leave it behind. Its own lists may scroll.
  const onScroll = (e: Event) => (e.target as Element).classList?.contains('home-scroll') && close();
  // Stays open, because a tiling desktop resizes the window whenever another one opens.
  addEventListener('resize', place);
  addEventListener('scroll', onScroll, true);
  return () => {
    removeEventListener('resize', place);
    removeEventListener('scroll', onScroll, true);
  };
}
