import { FULL_GREEN, FULL_WOOD } from '../core/forest';
import { seeded } from '../pond/random';

/** The forest's tree, drawn from its step alone. It is the same tree for everyone, on every launch. */

type Point = [x: number, y: number];

interface Limb {
  parent?: Limb;
  /** Where on its parent it starts, 0 at the base and 1 at the tip. */
  at: number;
  /** Direction at its base and how much it turns towards its tip, in radians. */
  angle: number;
  bend: number;
  length: number;
  width: number;
  depth: number;
  /** How grown the whole tree is when this limb appears, 0-1. */
  born: number;
}

const ROOT: Point = [120, 208];
const TRUNK = 70;
const PARTS = 10;
/** Leaves on the green tree. Each one turns pink later. */
const LEAVES = 400;
/** The first leaves sit right on a twig. */
const ON_TWIGS = 14;
const SPROUT_UNTIL = 9;

const deg = (d: number) => (d * Math.PI) / 180;
const n = (x: number) => x.toFixed(1);

const limbs: Limb[] = (() => {
  const rand = seeded(11);
  const about = (x: number, by: number) => x + (rand() - 0.5) * 2 * by;
  const all: Limb[] = [];
  const grow = (limb: Limb) => {
    all.push(limb);
    if (limb.depth === 3) return;
    const count = limb.depth === 1 ? 4 : 3;
    for (let i = 0; i < count; i++) {
      const tip = i === count - 1;
      const at = tip ? 0.97 : 0.34 + (0.56 * i) / (count - 1);
      const side = (i + limb.depth) % 2 ? 1 : -1;
      const base = limb.angle + limb.bend * at;
      let angle = base + (tip ? about(0, 0.25) : side * about(0.72, 0.16));
      // Twigs may hang a little at the sides, but never point back to the ground.
      if (Math.sin(angle) > 0.4) angle = Math.cos(angle) > 0 ? deg(24) : deg(156);
      grow({
        parent: limb,
        at,
        angle,
        bend: about(0, 0.35),
        length: limb.length * about(tip ? 0.5 : 0.52 - 0.12 * at, 0.05),
        width: limb.width * (tip ? 0.52 : 0.5),
        depth: limb.depth + 1,
        born: Math.min(0.92, limb.born + (1 - limb.born) * (0.08 + 0.26 * at)),
      });
    }
  };
  const trunk: Limb = { at: 0, angle: deg(-97), bend: deg(16), length: TRUNK, width: 19, depth: 0, born: 0 };
  all.push(trunk);
  const main: [at: number, angle: number, bend: number, length: number, width: number, born: number][] = [
    [0.8, -139, -34, 74, 10, 0.32],
    [0.86, -41, 34, 74, 10, 0.36],
    [0.93, -119, -10, 78, 11, 0.26],
    [0.95, -60, 10, 76, 11, 0.28],
    [0.98, -91, 4, 70, 11, 0.2],
  ];
  for (const [at, angle, bend, length, width, born] of main) {
    grow({ parent: trunk, at, angle: deg(angle), bend: deg(bend), length, width, depth: 1, born });
  }
  return all;
})();

/** Where each limb runs when the tree is `g` grown (0-1). Limbs that have not appeared are left out. */
function place(g: number): Map<Limb, { line: Point[]; width: number }> {
  const placed = new Map<Limb, { line: Point[]; width: number }>();
  for (const limb of limbs) {
    const from = limb.parent ? placed.get(limb.parent)?.line : [ROOT];
    const age = (g - limb.born) / (1 - limb.born);
    if (!from || age <= 0) continue;
    const size = age ** 0.72;
    const spot = limb.at * (from.length - 1);
    const i = Math.min(from.length - 1, Math.floor(spot));
    const next = from[Math.min(from.length - 1, i + 1)];
    let [x, y] = from[i];
    x += (next[0] - x) * (spot - i);
    y += (next[1] - y) * (spot - i);
    const line: Point[] = [[x, y]];
    for (let part = 0; part < PARTS; part++) {
      const t = (part + 0.5) / PARTS;
      const angle = limb.angle + limb.bend * t + (limb.depth < 2 ? 0.16 * Math.sin(t * 7 + limb.angle) : 0);
      x += (Math.cos(angle) * limb.length * size) / PARTS;
      y += (Math.sin(angle) * limb.length * size) / PARTS;
      line.push([x, y]);
    }
    placed.set(limb, { line, width: limb.width * (0.1 + 0.9 * g) * size ** 0.4 });
  }
  return placed;
}

/** Outline of a limb: wide at its base, thin at its tip. */
function outline(line: Point[], width: number, trunk: boolean): string {
  const left: string[] = [];
  const right: string[] = [];
  line.forEach(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(line.length - 1, i + 1)];
    const long = Math.hypot(bx - ax, by - ay) || 1;
    const t = i / (line.length - 1);
    const half = (width / 2) * (trunk ? 1 - 0.3 * t : 1 - 0.55 * t);
    const dx = (-(by - ay) / long) * half;
    const dy = ((bx - ax) / long) * half;
    left.push(`${n(x + dx)} ${n(y + dy)}`);
    right.unshift(`${n(x - dx)} ${n(y - dy)}`);
  });
  return `M${left.join('L')}L${right.join('L')}Z`;
}

/** The crown is an umbrella: a wide dome that is open underneath, where the branches show. */
const inCrown = ([x, y]: Point) =>
  ((x - 120) / 106) ** 2 + ((y - 112) / 96) ** 2 < 1 && ((x - 120) / 74) ** 2 + ((y - 146) / 74) ** 2 > 1 && y < 156;

interface Leaf { x: number; y: number; turn: number; size: number; tone: number }

const leaves: Leaf[] = (() => {
  const rand = seeded(23);
  const twigs = [...place(1)].filter(([limb]) => limb.depth >= 2).map(([, p]) => p.line);
  const spread = () => (rand() + rand() + rand() - 1.5) * 2;
  return Array.from({ length: LEAVES }, (_, i) => {
    // The first ones sit right on a twig. The rest surround the twigs, and some fill the gaps between them.
    const off = i < ON_TWIGS ? 1 : 7;
    const filler = i >= ON_TWIGS && i % 2 === 0;
    let at: Point;
    do {
      const line = twigs[Math.floor(rand() * twigs.length)];
      const [x, y] = line[Math.floor(rand() * line.length)];
      at = filler ? [14 + rand() * 212, 16 + rand() * 140] : [x + spread() * off, y + spread() * off];
    } while (!inCrown(at));
    const [x, y] = at;
    return { x, y, turn: rand() * 360, size: 0.8 + rand() * 0.4, tone: rand() };
  });
})();
const top = Math.min(...leaves.map((l) => l.y));
const bottom = Math.max(...leaves.map((l) => l.y));

/** One on the first day, two on the second, then more each day until all are out. */
export const countAfter = (days: number, of: number) =>
  days <= 0 ? 0 : Math.min(LEAVES, Math.max(days, Math.round(LEAVES * (days / of) ** 2.3)));

const GREENS = ['#4a8a58', '#5b9a5c', '#74ad63', '#8fc06d', '#a9cf80'];
const PINKS = ['#e58aa9', '#ec9db6', '#f2b3c5', '#f8ccd7', '#fce3e8'];

/** Lighter towards the top of the crown, where the light falls. */
function tint(leaf: Leaf, colors: string[]): string {
  const light = 1 - (leaf.y - top) / (bottom - top);
  return colors[Math.max(0, Math.min(4, Math.floor((light * 0.25 + leaf.tone * 0.8) * 5 - 0.1)))];
}

const LEAF = 'M0 0C-4.5-3-4.5-8 0-12C4.5-8 4.5-3 0 0Z';

const DEFS = `
  <defs>
    <linearGradient id="tree-bark" gradientUnits="userSpaceOnUse" x1="60" x2="180" y1="0" y2="0"><stop stop-color="#a27a68"/><stop offset=".5" stop-color="#8a6456"/><stop offset="1" stop-color="#74544a"/></linearGradient>
  </defs>`;

const GROUND = `
  <ellipse class="tree-shadow" cx="120" cy="217" rx="108" ry="15"/>
  <path d="M20 219Q120 178 220 219Z" fill="#4f8557"/>
  <path d="M52 219Q136 190 220 219Z" fill="#6ba564"/>`;

const leafSvg = (leaf: Leaf, color: string, isNew: boolean) =>
  `<g transform="translate(${n(leaf.x)} ${n(leaf.y)}) rotate(${Math.round(leaf.turn)}) scale(${leaf.size.toFixed(2)})"><ellipse rx="7.6" ry="5.8" fill="${color}"${isNew ? ' class="is-new"' : ''}/></g>`;

/** Bark while it is a stick, green while it is a sprout. */
function stemColor(step: number): string {
  if (step >= SPROUT_UNTIL + 2) return 'url(#tree-bark)';
  const brown = Math.max(0, (step - 3) / (SPROUT_UNTIL - 1)) * 100;
  return `color-mix(in srgb, #8a6858 ${brown.toFixed(0)}%, #8fbd62)`;
}

function wood(step: number): string {
  if (step <= 0) return '<path d="M107 206q13-14 26 0z" fill="#74544a"/>';
  const placed = place(Math.min(1, step / FULL_WOOD));
  let bark = '';
  let light = '';
  let tip = ROOT;
  for (const [limb, { line, width }] of placed) {
    bark += outline(line, Math.max(width, 0.9), limb.depth === 0);
    if (limb.depth === 0) tip = line[PARTS];
    if (width > 3) light += `M${line.slice(1, -2).map(([x, y]) => `${n(x - width * 0.2)} ${n(y - width * 0.06)}`).join('L')}`;
  }
  const size = 0.75 + 0.35 * Math.sin((Math.min(step, SPROUT_UNTIL) / SPROUT_UNTIL) * Math.PI);
  const sprout =
    step < SPROUT_UNTIL
      ? `<g transform="translate(${n(tip[0])} ${n(tip[1])}) scale(${size.toFixed(2)})" fill="#a4c26a"><path d="${LEAF}" transform="rotate(-58)"/><path d="${LEAF}" transform="rotate(54)" fill="#86aa55"/></g>`
      : '';
  return `<path d="${bark}" fill="${stemColor(step)}"/><path class="tree-light" d="${light}"/>${sprout}`;
}

/**
 * @param step how far the tree is, from core/forest.ts. Fractions are only used while it is growing wood.
 * @param before the step it was drawn at last; leaves that came out or turned since then pop in.
 */
export function treeSvg(step: number, before = step): string {
  const out = (at: number) => countAfter(at - FULL_WOOD, FULL_GREEN - FULL_WOOD);
  const pink = (at: number) => countAfter(at - FULL_GREEN, FULL_GREEN - FULL_WOOD);
  const turned = pink(step);
  const crown = leaves
    .slice(0, out(step))
    .map((leaf, i) => leafSvg(leaf, tint(leaf, i < turned ? PINKS : GREENS), i < turned ? i >= pink(before) : i >= out(before)));
  // The latest pink leaf is drawn over the others, so even the first one shows.
  const all = [...crown.slice(turned), ...crown.slice(0, turned)].join('');

  return `<svg class="tree-art" viewBox="0 0 240 234" aria-hidden="true">${DEFS}${GROUND}${wood(step)}${all}</svg>`;
}
