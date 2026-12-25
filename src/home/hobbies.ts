import type { Mount } from '../core/types';

export const mountHobbies: Mount = (root) => {
  root.textContent = 'Hobbies';
  return () => root.replaceChildren();
};
