import { pileOf } from '../core/good';
import type { GoodThing } from '../core/types';

/** Papers the stars are folded from: the name, the outside, and the inside that is written on. */
export const PAPERS = [
  ['Pink', '#ee9db4', '#fdeef1'],
  ['Gold', '#f2c25a', '#fdf4dc'],
  ['Blue', '#7fb6d8', '#ebf5fb'],
  ['Purple', '#b494e2', '#f4eefc'],
  ['Orange', '#f0855a', '#fdeee5'],
  ['Green', '#a4c26a', '#f2f7e4'],
] as const;
export const paperOf = (color: number) => PAPERS[color] ?? PAPERS[0];

/** The five points of a folded star and the five dents between them, from the top and clockwise. */
export const STAR = [[0, -17], [6, -8], [17, -5], [9, 3], [10, 14], [0, 10], [-10, 14], [-9, 3], [-17, -5], [-6, -8]] as const;
const outline = STAR.map((p) => p.join(' ')).join('L');
const facet = (from: number, to: number) => `M0 0L${STAR[from].join(' ')}L${STAR[to].join(' ')}z`;
/** The folds in a star, light on one side of each point and dark on the other. */
export const FACETS = `<path d="${[0, 2, 4, 6, 8].map((i) => facet(i, i + 1)).join('')}" fill="#000" opacity="0.13"/><path d="${facet(0, 9)}${facet(8, 7)}" fill="#fff" opacity="0.36"/>`;

export const SYMBOLS = `
  <svg class="good-symbols" aria-hidden="true"><defs>
    <g id="good-star"><path d="M${outline}z"/>${FACETS}</g>
    <g id="good-glass">
      <path d="M-16-60C-16-55-25-54-25-46V-8Q-25 0-17 0H17Q25 0 25-8V-46C25-54 16-55 16-60z" style="fill:var(--jar, #cfe6f5);stroke:var(--jar, #cfe6f5)" fill-opacity="0.1" stroke-opacity="0.65" stroke-width="0.9"/>
      <path d="M-20.5-43V-14" stroke="#fff" stroke-opacity="0.5" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M-15-69H15L14-61H-14z" fill="#c4976a"/><rect x="-17.5" y="-62.5" width="35" height="3.4" rx="1.7" fill="#8fa9bb"/>
    </g>
  </defs></svg>`;

/** A jar with one star for each good thing. `away` is a star that is not in it right now. */
export function jarArt(things: GoodThing[], away?: string): string {
  const pile = pileOf(things.length);
  // When there are more than fit, the oldest are at the bottom, out of sight.
  const shown = things.slice(things.length - pile.length);
  const stars = pile.map(({ x, y, size, turn }, i) => {
    const { id, color } = shown[i];
    return `<use href="#good-star" data-id="${id}" fill="${paperOf(color)[1]}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn}) scale(${size.toFixed(3)})"${id === away ? ' visibility="hidden"' : ''}/>`;
  });
  return `<svg class="good-glass" viewBox="-27 -71 54 72" aria-hidden="true">${stars.join('')}<use href="#good-glass" pointer-events="none"/><path d="M-25-69H25V0H-25z" fill="none" pointer-events="fill" class="good-touch"/></svg>`;
}

/** A round window behind the shelf. */
export const WINDOW = `
  <svg class="good-window" viewBox="0 0 300 290" aria-hidden="true">
    <defs>
      <linearGradient id="good-night" x2="0" y2="1"><stop stop-color="#1f1f48"/><stop offset="0.6" stop-color="#2b2f6e"/><stop offset="1" stop-color="#69508f"/></linearGradient>
      <radialGradient id="good-glow"><stop stop-color="#ffd98a" stop-opacity="0.5"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient>
      <clipPath id="good-pane"><circle cx="150" cy="150" r="127"/></clipPath>
    </defs>
    <circle cx="150" cy="150" r="136" fill="#5d4237"/>
    <g clip-path="url(#good-pane)">
      <path d="M0 0H300V290H0z" fill="url(#good-night)"/>
      <circle class="good-moon" cx="68" cy="112" r="15" fill="#f5ecd2"/>
      <path class="good-hill" d="M0 214Q80 176 160 204T300 196V290H0z" opacity="0.45"/><path class="good-hill" d="M0 236Q90 206 170 226T300 222V290H0z" opacity="0.8"/>
      <path class="good-stars" d="M50 164h0M88 62h0M118 42h0M206 48h0M240 92h0M256 150h0M226 128h0" stroke="#fff" stroke-width="3.4" stroke-linecap="round" opacity="0.8"/>
    </g>
    <circle cx="150" cy="170" r="150" fill="url(#good-glow)"/>
  </svg>`;
