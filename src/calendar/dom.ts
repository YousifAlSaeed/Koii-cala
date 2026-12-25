/** Creates an element; `text` is always set as plain text, never as HTML. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** For anything the user typed: it may be Arabic, so each piece finds its own direction. */
export function userText<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string) {
  const node = el(tag, className, text);
  node.dir = 'auto';
  return node;
}

const line = (path: string) =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const solid = (path: string) => `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="${path}"/></svg>`;

export const icons = {
  previous: line('M10 3.5 5.5 8l4.5 4.5'),
  next: line('M6 3.5 10.5 8 6 12.5'),
  edit: line('m3 13 .7-3L10.5 3.2l2.3 2.3L6 12.3 3 13ZM9 4.7l2.3 2.3'),
  remove: line('M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M7 7v3.5M9 7v3.5'),
  /** A lily pad with its notch: a hobby was done. */
  hobby: solid('M8 8 14.2 5.3A6.7 6.7 0 1 0 14.6 9.3Z'),
  /** A drop: the day's water goal was reached. */
  water: solid('M8 1.2c2.8 3.6 4.7 5.9 4.7 8.4a4.7 4.7 0 0 1-9.4 0c0-2.5 1.9-4.8 4.7-8.4Z'),
};
