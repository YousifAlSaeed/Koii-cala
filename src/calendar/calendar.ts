import type { Mount } from '../core/types';

export const mountCalendar: Mount = (root) => {
  root.textContent = 'Calendar';
  return () => root.replaceChildren();
};
