import { FULL_GREEN, FULL_WOOD } from '../core/forest';
import { seeded } from '../pond/random';

/**
 * The forest's scene: a tree leaning over a pond at night, drawn from its step alone. It is the same tree
 * for everyone, on every launch. The koi swim between backSvg and frontSvg, in forest-koi.ts.
 */

type Point = [x: number, y: number];

/** The middle of the drawing. Other shapes of box show more around it, see viewFor. The water is from WATER_TOP down. */
export const VIEW = { x: -42, y: -32, width: 324, height: 266 };
/** Everything that is drawn, from side to side, and how far the sky and the water go on past VIEW. */
const WIDE = VIEW.width + 400;
const LEFT = VIEW.x - 200;
const MORE_SKY = 600;
const MORE_WATER = 300;
/** The tree and the moon, which are never cut off at the sides. */
const TREE_WIDTH = 276;
export const WATER_TOP = 158;
const BOTTOM = VIEW.y + VIEW.height;

/** The part of the drawing that a box of this size shows, and the size of one unit of it. */
export function viewFor(boxWidth: number, boxHeight: number) {
  const scale = Math.max(boxWidth / WIDE, Math.min(boxHeight / VIEW.height, boxWidth / TREE_WIDTH));
  const width = boxWidth / scale;
  const height = boxHeight / scale;
  // A tall box has room left: most of it is sky, the rest water. A very wide one loses some sky.
  const extra = height - VIEW.height;
  return { scale, x: VIEW.x + (VIEW.width - width) / 2, y: VIEW.y - (extra > 0 ? extra * 0.6 : extra), width, height };
}

interface Limb {
  /** A curve from its base, pulled towards the middle point, to its tip. */
  curve: [Point, Point, Point];
  base: number;
  tip: number;
  /** How grown the whole tree is when this limb appears, 0-1. */
  born: number;
}

const ROOT: Point = [46, 160];
/** Share of the wood's growth that one limb takes. */
const LIMB_GROWS = 0.3;
const SPROUT_UNTIL = 9;
/** The first leaves sit right on a twig. */
const ON_TWIGS = 14;
const LEAVES_PER_LIMB = 11;

const n = (x: number) => x.toFixed(1);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

function along({ curve: [a, b, c] }: Limb, t: number): Point {
  const at = (i: 0 | 1) => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * b[i] + t * t * c[i];
  return [at(0), at(1)];
}

const rand = seeded(14);

const limbs: Limb[] = (() => {
  const limb = (a: Point, b: Point, c: Point, base: number, tip: number, born: number): Limb => ({ curve: [a, b, c], base, tip, born });
  const all = [
    limb(ROOT, [52, 112], [98, 92], 19, 10, 0),
    limb([94, 94], [132, 78], [170, 92], 10, 4, 0.2),
    limb([74, 104], [66, 72], [48, 54], 9, 3, 0.28),
    limb([90, 96], [96, 64], [92, 36], 8, 3, 0.32),
    limb([114, 87], [136, 58], [142, 40], 7, 3, 0.36),
    limb([140, 84], [176, 66], [200, 68], 6, 2, 0.42),
  ];
  for (const { curve, tip, born, ...rest } of all.slice(1)) {
    const heading = Math.atan2(curve[2][1] - curve[0][1], curve[2][0] - curve[0][0]);
    for (let i = 0; i < 3; i++) {
      const [x, y] = along({ curve, tip, born, ...rest }, 0.45 + 0.25 * i);
      const angle = heading + (i % 2 ? 1 : -1) * (0.45 + rand() * 0.4);
      const length = 22 * (0.7 + rand() * 0.5);
      const end: Point = [x + Math.cos(angle) * length, y + Math.sin(angle) * length - 3];
      all.push(limb([x, y], [(x + end[0]) / 2, (y + end[1]) / 2 - 3], end, Math.max(1.6, tip * 0.9), 0.8, Math.min(0.7, born + 0.25)));
    }
  }
  return all;
})();

interface Leaf { x: number; y: number; turn: number; size: number; tone: number }

const leaves: Leaf[] = (() => {
  const spots = limbs.slice(1).flatMap((limb) => Array.from({ length: LEAVES_PER_LIMB }, () => ({ limb, order: rand() })));
  spots.sort((a, b) => a.order - b.order);
  return spots.map(({ limb }, i) => {
    const [x, y] = along(limb, 0.3 + rand() * 0.7);
    const off = i < ON_TWIGS ? 3 : 20;
    const leafY = clamp(y + (rand() + rand() - 1) * off, 16, 122);
    // Lighter towards the top of the crown, where the light falls.
    const tone = Math.floor(((1 - (leafY - 20) / 110) * 0.45 + rand() * 0.6) * 5);
    return { x: clamp(x + (rand() + rand() - 1) * off, 12, 228), y: leafY, turn: Math.round(rand() * 360), size: 0.95 + rand() * 0.35, tone: clamp(tone, 0, 4) };
  });
})();

/** One on the first day, two on the second, then more each day until all are out. */
export const countAfter = (days: number, of: number) =>
  days <= 0 ? 0 : Math.min(leaves.length, Math.max(days, Math.round(leaves.length * (days / of) ** 2.3)));

const GREENS = ['#4a8a58', '#5b9a5c', '#74ad63', '#8fc06d', '#a9cf80'];
const PINKS = ['#e58aa9', '#ec9db6', '#f2b3c5', '#f8ccd7', '#fce3e8'];
const BARK = '#8a6456';

const LEAF = '<ellipse rx="7.4" ry="5.2"/>';
const BLOSSOM =
  [0, 1, 2, 3, 4]
    .map((i) => (i / 5) * 2 * Math.PI)
    .map((a) => `<circle cx="${n(Math.sin(a) * 4)}" cy="${n(-Math.cos(a) * 4)}" r="3.5"/>`)
    .join('') + '<circle r="1.7" fill="#cf5f86"/>';

const leafSvg = (leaf: Leaf, pink: boolean, isNew: boolean) =>
  `<g transform="translate(${n(leaf.x)} ${n(leaf.y)}) rotate(${leaf.turn}) scale(${leaf.size.toFixed(2)})" fill="${(pink ? PINKS : GREENS)[leaf.tone]}"><g${isNew ? ' class="is-new"' : ''}>${pink ? BLOSSOM : LEAF}</g></g>`;

/** The outline of a limb that is `grown` (0-1) long, or with `from` near 0 only its shaded side. */
function outline(limb: Limb, grown: number, from = -1): string {
  const one: string[] = [];
  const other: string[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = (i / 12) * grown;
    const [x, y] = along(limb, t);
    const [ax, ay] = along(limb, Math.max(0, t - 0.02));
    const [bx, by] = along(limb, Math.min(1, t + 0.02));
    const long = Math.hypot(bx - ax, by - ay) || 1;
    const half = (limb.base + (limb.tip - limb.base) * (i / 12)) / 2;
    const dx = (-(by - ay) / long) * half;
    const dy = ((bx - ax) / long) * half;
    one.push(`${n(x + dx)} ${n(y + dy)}`);
    other.unshift(`${n(x + dx * from)} ${n(y + dy * from)}`);
  }
  return `M${one.join('L')}L${other.join('L')}Z`;
}

/** Bark while it is a stick, green while it is a sprout. */
function stemColor(step: number): string {
  if (step >= SPROUT_UNTIL + 2) return BARK;
  const brown = Math.max(0, (step - 3) / (SPROUT_UNTIL - 1)) * 100;
  return `color-mix(in srgb, ${BARK} ${brown.toFixed(0)}%, #8fbd62)`;
}

function wood(step: number): string {
  if (step <= 0) return `<path d="M${ROOT[0] - 11} ${ROOT[1] - 1}q11-11 22 0z" fill="#74544a"/>`;
  const grown = Math.min(1, step / FULL_WOOD);
  let bark = '';
  let shade = '';
  let tip = ROOT;
  limbs.forEach((limb, i) => {
    const age = Math.min(1, (grown - limb.born) / LIMB_GROWS);
    if (age <= 0) return;
    bark += outline(limb, age);
    if (limb.base > 6) shade += outline(limb, age, 0.1);
    if (i === 0) tip = along(limb, age);
  });
  const sproutLeaf = 'M0 0C-7-4-7-12 0-18C7-12 7-4 0 0Z';
  const sprout =
    step < SPROUT_UNTIL
      ? `<g transform="translate(${n(tip[0])} ${n(tip[1])})" fill="#a4c26a"><path d="${sproutLeaf}" transform="rotate(-58)"/><path d="${sproutLeaf}" transform="rotate(54)" fill="#86aa55"/></g>`
      : '';
  return `<g transform="translate(${ROOT}) scale(${(0.3 + 0.7 * grown).toFixed(3)}) translate(${-ROOT[0]} ${-ROOT[1]})"><path d="${bark}" fill="${stemColor(step)}"/><path d="${shade}" fill="#1a0f14" opacity="0.2"/>${sprout}</g>`;
}

function tree(step: number, before: number): string {
  const out = (at: number) => countAfter(at - FULL_WOOD, FULL_GREEN - FULL_WOOD);
  const pink = (at: number) => countAfter(at - FULL_GREEN, FULL_GREEN - FULL_WOOD);
  const turned = pink(step);
  const crown = leaves
    .slice(0, out(step))
    .map((leaf, i) => leafSvg(leaf, i < turned, i < turned ? i >= pink(before) : i >= out(before)));
  // The latest pink leaf is drawn over the others, so even the first one shows.
  return wood(step) + [...crown.slice(turned), ...crown.slice(0, turned)].join('');
}

const svg = (name: string, body: string) =>
  `<svg class="${name}" viewBox="${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}" aria-hidden="true">${body}</svg>`;

const STARS: Point[] = [[-24, 30], [8, 18], [-14, 84], [120, 14], [182, 22], [256, 84], [268, 22], [236, 112], [24, 8], [60, -16], [164, -20], [222, -8], [300, -12], [316, 44], [346, 6], [376, 62], [408, 24], [-62, 62], [-84, 4], [-118, 48], [10, -52], [92, -66], [148, -48], [206, -60], [38, -96], [120, -112], [232, -102], [180, -140], [64, -150], [-8, -128], [136, -186], [222, -178], [24, -200]];
const SKY = `
  <defs>
    <linearGradient id="forest-sky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${VIEW.y - 190}" y2="${WATER_TOP}"><stop stop-color="#0d1930"/><stop offset="0.3" stop-color="#111f39"/><stop offset="0.5" stop-color="#172845"/><stop offset="0.68" stop-color="#253a58"/><stop offset="1" stop-color="#4d6885"/></linearGradient>
    <linearGradient id="forest-water" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${WATER_TOP}" y2="${BOTTOM}"><stop stop-color="#46798c"/><stop offset="1" stop-color="#204a5c"/></linearGradient>
    <clipPath id="forest-pond"><rect x="${LEFT}" y="${WATER_TOP}" width="${WIDE}" height="${BOTTOM + MORE_WATER - WATER_TOP}"/></clipPath>
  </defs>
  <rect x="${LEFT}" y="${VIEW.y - MORE_SKY}" width="${WIDE}" height="${WATER_TOP - VIEW.y + MORE_SKY + 2}" fill="url(#forest-sky)"/>
  <g class="tree-stars" fill="#fff" opacity="0.6">${STARS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1"/>`).join('')}</g>
  <circle class="tree-moon" cx="238" cy="42" r="15" fill="#f4ead2"/>
  <path d="M60 158Q104 126 146 146Q194 116 282 142Q344 122 404 142T490 146V160H60Z" class="tree-hills" fill="#2f4d69"/>
  <path d="M198 159Q229 133 260 159" fill="none" stroke="#b5483f" stroke-width="4"/>
  <rect x="${LEFT}" y="${WATER_TOP}" width="${WIDE}" height="${BOTTOM + MORE_WATER - WATER_TOP}" fill="url(#forest-water)"/>`;

const BANK = `
  <path d="M${LEFT} 152L-42 150Q46 138 100 160Q84 180-42 186L${LEFT} 187Z" fill="#4f8557"/>
  <path d="M${LEFT} 153L-42 151Q40 143 76 160Q40 170-42 172L${LEFT} 173Z" fill="#6ba564"/>`;

const reed = (x: number, y: number, height: number, lean: number) =>
  `<path d="M${x} ${y}Q${n(x + lean * 0.3)} ${n(y - height * 0.6)} ${x + lean} ${y - height}" stroke="#6f9f5c" stroke-width="1.8" fill="none"/><path d="M${x + lean} ${y - height - 8}v8" stroke="#8a5b3c" stroke-width="3.6" stroke-linecap="round"/>`;
const pad = (x: number, y: number, lotus: boolean) =>
  `<g transform="translate(${x} ${y})"><path d="M0 0L12-3A13 6 0 1 1 6-5.4Z" fill="#5b9a5c"/>${lotus ? '<path d="M-2-2Q-12-4-11-9Q-5-8-2-2Q1-8 7-9Q8-4-2-2Z" fill="#e58aa9"/><path d="M-2-2Q-7-9-2-15Q3-9-2-2Z" fill="#fce3e8"/>' : ''}</g>`;

/** What the pond gets as the tree grows: the step it comes with, and its drawing. */
const EXTRAS: [step: number, svg: string][] = [
  [10, reed(-22, 192, 40, 5) + reed(-12, 195, 28, -3)],
  [18, pad(116, 218, false)],
  [35, pad(84, 204, true)],
  [55, pad(262, 200, true)],
];
/** Petals on the water. The first lies there soon after the tree starts to turn pink. */
const PETALS: Point[] = [[128, 176], [186, 190], [60, 216], [222, 222], [156, 206]];
const DAYS_PER_PETAL = 7;

function extras(step: number): string {
  const petals = PETALS.slice(0, Math.max(0, Math.ceil((step - FULL_GREEN) / DAYS_PER_PETAL)));
  return (
    EXTRAS.map(([from, drawing]) => (step >= from ? drawing : '')).join('') +
    petals.map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="2" fill="${PINKS[i % 4]}"/>`).join('')
  );
}

/** Everything behind the koi: the sky, the water and the tree's reflection. */
export const backSvg = (step: number) =>
  svg('tree-back', `${SKY}<g clip-path="url(#forest-pond)"><g transform="matrix(1 0 0 -0.62 0 257)" opacity="0.2">${tree(step, step)}</g></g>`);

/**
 * Everything over the koi: the bank, the tree and what floats on the water.
 * @param step how far the tree is, from core/forest.ts. Fractions are only used while it is growing wood.
 * @param before the step it was drawn at last; leaves that came out or turned since then pop in.
 */
export const frontSvg = (step: number, before = step) => svg('tree-front', BANK + extras(step) + tree(step, before));
