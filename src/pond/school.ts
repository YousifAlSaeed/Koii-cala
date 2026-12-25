import { clamp, ease, seeded } from './random';

export const MAX_KOI = 12;
/** Points along each fish, snout to tail tip. */
export const SPINE = 14;

export const VARIETIES = [
  'kohaku', 'showa', 'yamabuki', 'sanke', 'asagi', 'tancho', 'hariwake', 'chagoi', 'platinum', 'kujaku',
] as const;
const ORDER = [0, 5, 0, 8, 3, 0, 5, 6, 0, 8, 2, 0];

export interface Koi {
  variety: number;
  seed: number;
  length: number;
  /** Relative girth. */
  girth: number;
  x: number;
  y: number;
  heading: number;
  turn: number;
  speed: number;
  /** 0 just under the surface, 1 at the bed. */
  depth: number;
  phase: number;
  /** How hard the tail is beating, 0-1. */
  drive: number;
  fear: number;
  presence: number;
  /** Follow-the-leader chain, x/y pairs. */
  chain: Float32Array;
  /** The chain plus the swimming wave: what gets drawn. */
  spine: Float32Array;
  wander: number;
  wanderFor: number;
  bursting: boolean;
  strokeFor: number;
  depthGoal: number;
  depthFor: number;
  curiosity: number;
}

export interface PointerState {
  x: number;
  y: number;
  /** World units per second, smoothed. */
  speed: number;
  /** Seconds since it last moved. */
  restFor: number;
  inside: boolean;
}

const TAU = Math.PI * 2;
const wrapAngle = (a: number) => a - TAU * Math.round(a / TAU);

export class School {
  readonly koi: Koi[] = [];
  /** 1 normally, lower for prefers-reduced-motion. */
  calm = 1;
  count = 0;
  private w = 1;
  private h = 1;
  private rnd = seeded(77);

  resize(w: number, h: number) {
    const sx = w / this.w;
    const sy = h / this.h;
    this.w = w;
    this.h = h;
    for (const k of this.koi) this.moveTo(k, k.x * sx, k.y * sy);
  }

  /** Extra koi swim in from the bank; koi that are already here are untouched. */
  setCount(n: number) {
    n = Math.round(clamp(n, 0, MAX_KOI));
    const first = this.koi.length === 0;
    while (this.koi.length < n) this.koi.push(this.spawn(this.koi.length, first));
    this.count = n;
  }

  private spawn(i: number, inside: boolean): Koi {
    const r = seeded(31 + i * 11);
    const length = [0.37, 0.3, 0.34, 0.27][i % 4] * (0.9 + r() * 0.2) * 0.8;
    const k: Koi = {
      variety: ORDER[i % ORDER.length], seed: r() * 100, length, girth: 0.92 + r() * 0.2,
      x: 0, y: 0, heading: r() * TAU, turn: 0, speed: 0.08, depth: 0.2 + r() * 0.6,
      phase: r() * TAU, drive: 0.5, fear: 0, presence: inside ? 1 : 0,
      chain: new Float32Array(SPINE * 2), spine: new Float32Array(SPINE * 2),
      wander: 0, wanderFor: 0, bursting: true, strokeFor: r() * 2, depthGoal: 0.5, depthFor: 0, curiosity: r(),
    };
    if (inside) {
      // Spread over the pond instead of clumping.
      this.moveTo(k, this.w * (((i * 0.382 + 0.3) % 1) * 0.76 + 0.12), this.h * (((i * 0.618 + 0.45) % 1) * 0.6 + 0.2));
    } else {
      const left = r() < 0.5;
      k.heading = left ? 0 : Math.PI;
      this.moveTo(k, left ? -0.05 : this.w + 0.05, this.h * (0.3 + r() * 0.4));
    }
    return k;
  }

  private moveTo(k: Koi, x: number, y: number) {
    k.x = x;
    k.y = y;
    const seg = k.length / (SPINE - 1);
    for (let i = 0; i < SPINE; i++) {
      k.chain[i * 2] = x - Math.cos(k.heading) * seg * i;
      k.chain[i * 2 + 1] = y - Math.sin(k.heading) * seg * i;
    }
  }

  /** Something disturbed the water at (x, y); strength about 1 for a click. */
  startle(x: number, y: number, strength: number) {
    for (const k of this.koi) {
      const d = Math.hypot(k.x - x, k.y - y);
      const s = strength * (1 - d / 0.5) * this.calm;
      if (s > 0.15) k.fear = Math.max(k.fear, clamp(s, 0, 1));
    }
  }

  update(dt: number, pointer: PointerState) {
    if (pointer.inside && pointer.speed > 1.6 && pointer.restFor < 0.1) {
      this.startle(pointer.x, pointer.y, clamp(pointer.speed / 4, 0, 0.9));
    }
    for (let i = this.koi.length - 1; i >= 0; i--) {
      const k = this.koi[i];
      k.presence += ((i < this.count ? 1 : 0) - k.presence) * ease(1.5, dt);
      if (i >= this.count && k.presence < 0.02) {
        this.koi.pop();
        continue;
      }
      this.steer(k, dt, pointer);
      this.bend(k);
    }
  }

  private steer(k: Koi, dt: number, pointer: PointerState) {
    const { w, h, rnd } = this;

    if ((k.wanderFor -= dt) < 0) {
      k.wanderFor = 1.5 + rnd() * 3.5;
      k.wander = (rnd() + rnd() - 1) * 1.3;
    }
    if ((k.depthFor -= dt) < 0) {
      k.depthFor = 6 + rnd() * 10;
      k.depthGoal = 0.12 + rnd() * 0.68;
    }
    if ((k.strokeFor -= dt) < 0) {
      k.bursting = !k.bursting;
      k.strokeFor = k.bursting ? 0.9 + rnd() * 1.8 : 1.4 + rnd() * 3;
    }

    // Everything below adds up to the direction it would like to face.
    let gx = Math.cos(k.heading + k.wander);
    let gy = Math.sin(k.heading + k.wander);

    const m = 0.2;
    const midX = k.x + Math.cos(k.heading) * 0.12;
    const midY = k.y + Math.sin(k.heading) * 0.12;
    if (midX < m) gx += ((m - midX) / m) * 3.4;
    if (midX > w - m) gx -= ((midX - w + m) / m) * 3.4;
    if (midY < m) gy += ((m - midY) / m) * 3.4;
    if (midY > h - m) gy -= ((midY - h + m) / m) * 3.4;

    for (const o of this.koi) {
      if (o === k) continue;
      const mid = SPINE; // x of the middle chain point
      const dx = k.x - o.chain[mid];
      const dy = k.y - o.chain[mid + 1];
      const d = Math.hypot(dx, dy) + 1e-4;
      const reach = (k.length + o.length) * 0.5;
      // Fish at different depths may cross over each other.
      const near = (1 - d / reach) * (1.2 - Math.min(1, Math.abs(k.depth - o.depth) * 1.8));
      if (near > 0) {
        gx += (dx / d) * near * 2;
        gy += (dy / d) * near * 2;
      }
    }

    const outside = Math.max(0, -k.x, k.x - w, -k.y, k.y - h);
    let goalSpeed = k.length * (k.bursting ? 0.62 : 0.17) * (0.75 + 0.25 * this.calm);
    let depthGoal = k.depthGoal;
    // Close to the bank, slow down and turn tighter.
    const bank = clamp(1 - Math.min(midX, w - midX, midY, h - midY) / m, 0, 1);
    goalSpeed *= 1 - 0.45 * bank;
    let maxTurn = 0.95 + 1.5 * bank;
    const px = pointer.x - k.x;
    const py = pointer.y - k.y;
    const pd = Math.hypot(px, py) + 1e-4;
    if (k.fear > 0.05) {
      // The bank wins over the fright, or a chased koi would leave the pond.
      if (pointer.inside && outside === 0) {
        gx -= (px / pd) * k.fear * 4;
        gy -= (py / pd) * k.fear * 4;
      }
      goalSpeed += k.fear * 0.75;
      depthGoal = 0.75;
      maxTurn += k.fear * 4.5;
      k.fear *= Math.exp(-1.3 * dt);
    } else if (pointer.inside && pointer.restFor > 1.2 && k.curiosity > 0.35 && pd < 1.1 && pd > 0.02) {
      // A still "finger" on the water might mean food.
      const pull = clamp((pd - 0.07) / 0.2, -0.6, 1) * 2;
      gx += (px / pd) * pull;
      gy += (py / pd) * pull;
      depthGoal = 0.1;
      goalSpeed = pd < 0.16 ? k.length * 0.12 : Math.max(goalSpeed, k.length * 0.38);
    }

    if (outside > 0) {
      // Past the bank, nothing matters but turning back in.
      gx = w / 2 - k.x;
      gy = h / 2 - k.y;
    }
    const diff = wrapAngle(Math.atan2(gy, gx) - k.heading);
    k.turn += (clamp(diff * 1.5, -maxTurn, maxTurn) - k.turn) * ease(k.fear > 0.1 ? 9 : 2.6, dt);
    k.heading = wrapAngle(k.heading + k.turn * dt);
    const working = goalSpeed > k.speed;
    k.speed += (goalSpeed - k.speed) * ease(working ? 2.2 + k.fear * 6 : 0.7, dt);
    k.drive += ((working ? 0.55 + k.fear * 0.45 : 0.16) - k.drive) * ease(2.5, dt);
    k.phase = (k.phase + dt * (1.6 + (k.speed / k.length) * 5.2 + k.drive * 2)) % (TAU * 100);
    k.depth += (depthGoal - k.depth) * ease(k.fear > 0.1 ? 1.5 : 0.28, dt);
    k.x += Math.cos(k.heading) * k.speed * dt;
    k.y += Math.sin(k.heading) * k.speed * dt;
  }

  private bend(k: Koi) {
    const c = k.chain;
    const seg = k.length / (SPINE - 1);
    c[0] = k.x;
    c[1] = k.y;
    for (let i = 1; i < SPINE; i++) {
      const j = i * 2;
      const dx = c[j] - c[j - 2];
      const dy = c[j + 1] - c[j - 1];
      const s = seg / (Math.hypot(dx, dy) + 1e-6);
      c[j] = c[j - 2] + dx * s;
      c[j + 1] = c[j - 1] + dy * s;
    }
    const amp = k.length * (0.022 + 0.075 * k.drive);
    for (let i = 0; i < SPINE; i++) {
      const j = i * 2;
      const a = Math.max(0, i - 1) * 2;
      const b = Math.min(SPINE - 1, i + 1) * 2;
      const tx = c[a] - c[b];
      const ty = c[a + 1] - c[b + 1];
      const inv = 1 / (Math.hypot(tx, ty) + 1e-6);
      const t = i / (SPINE - 1);
      const wave = amp * (0.1 + 0.9 * t * t) * Math.sin(k.phase - t * 4.6);
      k.spine[j] = c[j] - ty * inv * wave;
      k.spine[j + 1] = c[j + 1] + tx * inv * wave;
    }
  }
}
