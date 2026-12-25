import type { Mount } from '../core/types';

export const mountSettings: Mount = (root) => {
  root.textContent = 'Settings';
  return () => root.replaceChildren();
};
