import { bookSeed } from './books';

export const MAX_PICTURES = 9;
export const MAX_CAPTION = 60;
/** The longest side a picture is kept at. Enough for a full window, and small on the disk. */
export const MAX_SIDE = 1600;

/** How many pictures stand beside each other on the board. */
export const columnsFor = (count: number) => (count > 4 ? 3 : count > 1 ? 2 : 1);

/** The size to keep a picture at. It is never made bigger. */
export function keptSize(width: number, height: number): [number, number] {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** Degrees a picture hangs askew, always the same for the same one, and never quite straight. */
export function tiltOf(id: string): number {
  const seed = bookSeed(id) * 2 - 1;
  return Number((Math.sign(seed || 1) * (1.2 + Math.abs(seed) * 2.6)).toFixed(2));
}

export const cleanCaption = (text: string) => text.trim().replace(/\s+/g, ' ').slice(0, MAX_CAPTION).trim();
