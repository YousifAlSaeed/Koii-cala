import { clamp, ease, seeded } from './random';

export const MAX_PADS = 16;
export const MAX_LOTUS = 8;
export const MAX_PETALS = 18;
export const MAX_FIREFLIES = 18;

export interface Floater {
  /** Resting place, world units. */
  homeX: number;
  homeY: number;
  radius: number;
  rot: number;
  /** Which baked drawing to use. */
  variant: number;
  seed: number;
  /** Current offset from home, and its velocity. */
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  /** 0-1, eased when it is added or removed. */
  presence: number;
}

// Loose groups near the banks, normalised. The middle stays open for the koi.
const CLUSTERS = [
  [0.1, 0.74], [0.89, 0.24], [0.3, 0.93], [0.7, 0.05], [0.04, 0.2], [0.95, 0.7], [0.5, 0.97],
];

/** Pad i depends only on pads before it, so adding one never moves the others. */
export function placePads(count: number, w: number, h: number): Floater[] {
  const pads: Floater[] = [];
  for (let i = 0; i < count; i++) {
    const rnd = seeded(101 + i * 17);
    const cluster = CLUSTERS[i < 7 ? [0, 1, 0, 1, 2, 0, 3][i] : i % CLUSTERS.length];
    let radius = i < 3 ? 0.125 + rnd() * 0.03 : 0.06 + rnd() * 0.065;
    const rot = rnd() * Math.PI * 2;
    const variant = Math.floor(rnd() * 4);
    let x = 0;
    let y = 0;
    for (let tries = 0; ; tries++) {
      const angle = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd()) * (0.12 + tries * 0.012);
      x = clamp(cluster[0] * w + Math.cos(angle) * dist * 1.3, radius * 0.35, w - radius * 0.35);
      y = clamp(cluster[1] * h + Math.sin(angle) * dist, radius * 0.35, h - radius * 0.35);
      if (pads.every((p) => Math.hypot(p.homeX - x, p.homeY - y) > p.radius + radius + 0.006)) break;
      if (tries % 60 === 59) radius *= 0.85;
    }
    pads.push(floater(x, y, radius, rot, variant, rnd()));
  }
  return pads;
}

function floater(x: number, y: number, radius: number, rot: number, variant: number, seed: number): Floater {
  return { homeX: x, homeY: y, radius, rot, variant, seed, dx: 0, dy: 0, vx: 0, vy: 0, presence: 0 };
}

export class Garden {
  pads: Floater[] = [];
  lotus: Floater[] = [];
  petals: Floater[] = [];
  counts = { pads: 0, lotus: 0, petals: 0 };
  private w = 0;
  private h = 0;

  layout(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const old = [this.pads, this.lotus, this.petals];
    this.pads = placePads(MAX_PADS, w, h);
    // Each blossom rises beside its own pad, on the side facing open water.
    this.lotus = Array.from({ length: MAX_LOTUS }, (_, i) => {
      const rnd = seeded(900 + i * 7);
      const pad = this.pads[[1, 0, 4, 3, 6, 7, 2, 9, 5, 8][i]];
      const angle = Math.atan2(h / 2 - pad.homeY, w / 2 - pad.homeX) + (rnd() - 0.5) * 1.6;
      const reach = pad.radius * 0.72;
      const radius = 0.075 + rnd() * 0.022;
      return floater(
        clamp(pad.homeX + Math.cos(angle) * reach, radius, w - radius),
        clamp(pad.homeY + Math.sin(angle) * reach, radius, h - radius),
        radius, rnd() * 6.28, i % 2, pad.seed,
      );
    });
    this.petals = Array.from({ length: MAX_PETALS }, (_, i) => {
      const rnd = seeded(400 + i * 13);
      return floater(rnd() * w, rnd() * h, 0.012 + rnd() * 0.007, rnd() * 6.28, i % 3, rnd());
    });
    [this.pads, this.lotus, this.petals].forEach((list, k) =>
      list.forEach((f, i) => (f.presence = old[k][i]?.presence ?? 0)));
  }

  /** Show everything at once, for the first frame. */
  settle() {
    this.pads.forEach((f, i) => (f.presence = i < this.counts.pads ? 1 : 0));
    this.lotus.forEach((f, i) => (f.presence = i < this.counts.lotus ? 1 : 0));
    this.petals.forEach((f, i) => (f.presence = i < this.counts.petals ? 1 : 0));
  }

  /** Water moved at (x, y) with velocity (vx, vy): push what floats there. */
  push(x: number, y: number, vx: number, vy: number) {
    this.pushList(this.pads, x, y, vx * 0.05, vy * 0.05, 0.05);
    this.pushList(this.lotus, x, y, vx * 0.05, vy * 0.05, 0.05);
    this.pushList(this.petals, x, y, vx * 0.22, vy * 0.22, 0.1);
  }

  private pushList(list: Floater[], x: number, y: number, vx: number, vy: number, reach: number) {
    for (const f of list) {
      const d = Math.hypot(f.homeX + f.dx - x, f.homeY + f.dy - y);
      const k = 1 - d / (f.radius + reach);
      if (k <= 0) continue;
      f.vx = clamp(f.vx + vx * k, -0.12, 0.12);
      f.vy = clamp(f.vy + vy * k, -0.12, 0.12);
    }
  }

  update(dt: number, time: number) {
    this.updateList(this.pads, this.counts.pads, dt, time, 0.9, 0.006);
    this.updateList(this.lotus, this.counts.lotus, dt, time, 0.9, 0.006);
    this.updateList(this.petals, this.counts.petals, dt, time, 0, 0);
    const drag = Math.exp(-0.5 * dt);
    for (const p of this.petals) {
      // Petals are free: a slow breeze carries them, and they re-enter on the other side.
      p.homeX += (0.006 + 0.004 * Math.sin(time * 0.13 + p.seed * 40)) * dt;
      p.homeY += 0.004 * Math.sin(time * 0.17 + p.seed * 70) * dt;
      p.homeX += p.dx;
      p.homeY += p.dy;
      p.dx = p.dy = 0;
      p.vx *= drag;
      p.vy *= drag;
      p.rot += (0.03 * Math.sin(time * 0.2 + p.seed * 30) + (p.vx - p.vy) * 4) * dt;
      const m = 0.03;
      if (p.homeX > this.w + m) p.homeX = -m;
      if (p.homeX < -m) p.homeX = this.w + m;
      if (p.homeY > this.h + m) p.homeY = -m;
      if (p.homeY < -m) p.homeY = this.h + m;
    }
  }

  private updateList(list: Floater[], count: number, dt: number, time: number, spring: number, sway: number) {
    const drag = Math.exp(-1.1 * dt);
    const grow = ease(1.6, dt);
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      f.presence += ((i < count ? 1 : 0) - f.presence) * grow;
      const tx = sway * Math.sin(time * 0.31 + f.seed * 50);
      const ty = sway * Math.cos(time * 0.27 + f.seed * 80);
      f.vx = (f.vx + (tx - f.dx) * spring * dt) * drag;
      f.vy = (f.vy + (ty - f.dy) * spring * dt) * drag;
      f.dx += f.vx * dt;
      f.dy += f.vy * dt;
    }
  }
}
