/** Keeps a popover under its button, always inside the window, which can be very small as a widget. */
export function anchorPopup(card: HTMLElement, opener: HTMLElement | (() => HTMLElement)): () => void {
  const within = (n: number, size: number, room: number) => Math.max(8, Math.min(n, room - size - 8));
  const isOpen = () => card.matches(':popover-open');
  card.addEventListener('toggle', () => {
    const button = typeof opener === 'function' ? opener() : opener;
    button.classList.toggle('is-open', isOpen());
    if (!isOpen()) return;
    const at = button.getBoundingClientRect();
    card.style.left = `${within(at.right - card.offsetWidth, card.offsetWidth, innerWidth)}px`;
    card.style.top = `${within(at.bottom + 8, card.offsetHeight, innerHeight)}px`;
  });
  const close = () => isOpen() && card.hidePopover();
  // The page under it can scroll, which would leave it behind. Its own lists may scroll.
  const onScroll = (e: Event) => (e.target as Element).classList?.contains('home-scroll') && close();
  addEventListener('resize', close);
  addEventListener('scroll', onScroll, true);
  return () => {
    removeEventListener('resize', close);
    removeEventListener('scroll', onScroll, true);
  };
}
