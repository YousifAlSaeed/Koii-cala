import { clamp, ease, seeded } from './random';

export const MAX_PADS = 16;
export const MAX_LOTUS = 8;
export const MAX_PETALS = 18;
export const MAX_FIREFLIES = 18;

export interface Floater {
  /** Place on the water, world units. */
  x: number;
  y: number;
  radius: number;
  rot: number;
  /** Which baked drawing to use. */
  variant: number;
  seed: number;
  /** Drift, for loose petals. */
  vx: number;
  vy: number;
  /** 0-1, eased when it is added or removed. */
  presence: number;
}

/** Which pads carry a lotus, in the order they bloom. */
const LOTUS_PADS = [2, 7, 4, 0, 5, 8, 1, 6, 3];

function floater(x: number, y: number, radius: number, rot: number, variant: number, seed: number): Floater {
  return { x: x, y: y, radius, rot, variant, seed, vx: 0, vy: 0, presence: 0 };
}

export class Garden {
  pads: Floater[] = [];
  lotus: Floater[] = [];
  petals: Floater[] = [];
  counts = { pads: 0, lotus: 0, petals: 0 };
  private w = 0;
  private h = 0;

  /** About a half-width window, or the widget: the pond is less than 2.7 times as wide as it is tall. */
  private get narrow() {
    return this.w < 2.7 * this.h;
  }
  /** Pads on show. A narrow pond keeps about half, so 9 becomes 5. */
  get padCount(): number {
    return this.narrow ? Math.round(this.counts.pads * 0.55) : this.counts.pads;
  }
  get lotusCount(): number {
    return Math.min(this.counts.lotus, this.narrow ? Math.ceil(this.padCount / 2) : this.padCount);
  }

  layout(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const old = [this.pads, this.lotus, this.petals];
    this.pads = Array.from({ length: MAX_PADS }, (_, i) => {
      const rnd = seeded(101 + i * 17);
      return floater(0, 0, 0, rnd() * Math.PI * 2, Math.floor(rnd() * 4), rnd());
    });
    this.lotus = Array.from({ length: MAX_LOTUS }, (_, i) => {
      const rnd = seeded(900 + i * 7);
      return floater(0, 0, 0, rnd() * 6.28, i % 2, rnd());
    });
    this.petals = Array.from({ length: MAX_PETALS }, (_, i) => {
      const rnd = seeded(400 + i * 13);
      return floater(rnd() * w, rnd() * h, (0.012 + rnd() * 0.007) * 0.8, rnd() * 6.28, i % 3, rnd());
    });
    [this.pads, this.lotus, this.petals].forEach((list, k) =>
      list.forEach((f, i) => (f.presence = old[k][i]?.presence ?? 0)));
    // Pads that no longer fit go at once instead of piling up on the last one.
    this.pads.forEach((p, i) => i >= this.padCount && (p.presence = 0));
    this.lotus.forEach((l, i) => i >= this.lotusCount && (l.presence = 0));
    this.lineUp(1);
  }

  /** Where pad i belongs: evenly spaced, alternating low and high, whatever their number. */
  spot(i: number): [x: number, y: number] {
    const n = Math.max(2, this.padCount);
    const t = Math.min(i, n - 1) / (n - 1);
    return this.narrow
      ? [this.w * (0.12 + 0.76 * t), this.h * (i % 2 ? 0.34 : 0.78)]
      : [this.w * (0.075 + 0.85 * t), this.h * (i % 2 ? 0.76 : 0.45)];
  }

  /** Pads glide along the zigzag when a level adds one. Otherwise nothing moves them. */
  private lineUp(amount: number) {
    const size = Math.min(0.11, this.w * 0.055 - 0.008);
    this.pads.forEach((p, i) => {
      const [x, y] = this.spot(i);
      const k = p.presence < 0.02 ? 1 : amount;
      p.x += (x - p.x) * k;
      p.y += (y - p.y) * k;
      p.radius = size * (0.94 + 0.08 * p.seed);
    });
    const open = LOTUS_PADS.filter((i) => i < this.padCount);
    this.lotus.forEach((l, i) => {
      const p = this.pads[open[i] ?? 0];
      l.x = p.x;
      l.y = p.y;
      l.radius = Math.min(0.075 + 0.022 * l.seed, p.radius * 0.8);
    });
  }

  /** Show everything at once, for the first frame. */
  settle() {
    this.lineUp(1);
    this.pads.forEach((f, i) => (f.presence = i < this.padCount ? 1 : 0));
    this.lotus.forEach((f, i) => (f.presence = i < this.lotusCount ? 1 : 0));
    this.petals.forEach((f, i) => (f.presence = i < this.counts.petals ? 1 : 0));
  }

  /** Water moved at (x, y) with velocity (vx, vy): push the loose petals there. */
  push(x: number, y: number, vx: number, vy: number) {
    for (const f of this.petals) {
      const d = Math.hypot(f.x - x, f.y - y);
      const k = 1 - d / (f.radius + 0.1);
      if (k <= 0) continue;
      f.vx = clamp(f.vx + vx * 0.22 * k, -0.12, 0.12);
      f.vy = clamp(f.vy + vy * 0.22 * k, -0.12, 0.12);
    }
  }

  update(dt: number, time: number) {
    const grow = ease(1.6, dt);
    const show = (list: Floater[], count: number) =>
      list.forEach((f, i) => (f.presence += ((i < count ? 1 : 0) - f.presence) * grow));
    show(this.pads, this.padCount);
    show(this.lotus, this.lotusCount);
    show(this.petals, this.counts.petals);
    this.lineUp(grow);
    const drag = Math.exp(-1.6 * dt);
    for (const p of this.petals) {
      // Petals are free: a slow breeze carries them, and they re-enter on the other side.
      p.x += (0.006 + 0.004 * Math.sin(time * 0.13 + p.seed * 40)) * dt;
      p.y += 0.004 * Math.sin(time * 0.17 + p.seed * 70) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.rot += (0.03 * Math.sin(time * 0.2 + p.seed * 30) + (p.vx - p.vy) * 4) * dt;
      const m = 0.03;
      if (p.x > this.w + m) p.x = -m;
      if (p.x < -m) p.x = this.w + m;
      if (p.y > this.h + m) p.y = -m;
      if (p.y < -m) p.y = this.h + m;
    }
  }
}
