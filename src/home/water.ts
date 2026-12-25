import type { Mount } from '../core/types';

export const mountWater: Mount = (root) => {
  root.textContent = 'Water';
  return () => root.replaceChildren();
};
