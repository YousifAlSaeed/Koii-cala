import { VIEW, WATER_TOP } from './tree-art';

/**
 * The koi in the forest's pond. They live on a flat surface (x, z) that is drawn squashed, because it is
 * seen from the side. Nothing here touches the page, so the tests can swim them for minutes.
 */

interface Spot { x: number; z: number }

interface Koi {
  color: string;
  size: number;
  heading: number;
  speed: number;
  cruise: number;
  /** Where its tail is in its swing. */
  wave: number;
  goal: Spot;
  /** Seconds until it picks another goal, and until its next dash. */
  goalFor: number;
  dashIn: number;
  /** From the nose to the tail. */
  body: Spot[];
}

const SQUASH = 0.55;
const SURFACE = WATER_TOP + 2;
const toY = (z: number) => SURFACE + z * SQUASH;

const JOINTS = 9;
const JOINT_GAP = 3.1;
const WIDTHS = [1.5, 3.1, 3.9, 4, 3.6, 2.9, 2.1, 1.4, 0.9];
const TAIL = JOINTS - 1;

const DASH_SPEED = 3.2;
const DASH_SECONDS = 0.7;
const FOOD_SPEED = 3;
const BITE = 5;
const MAX_FOOD = 12;
const ROOM = 26;
const RING_SECONDS = 1.6;

/** In the water, and not under the bank. */
const isWater = (x: number, z: number) => x > -30 && x < 272 && z > 16 && z < 122 && !(x < 112 && z < 58);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function createSchool(rand: () => number = Math.random) {
  const food: Spot[] = [];
  const rings: (Spot & { age: number })[] = [];

  function somewhere(): Spot {
    for (;;) {
      const spot = { x: -30 + rand() * 302, z: 16 + rand() * 106 };
      if (isWater(spot.x, spot.z)) return spot;
    }
  }
  const make = (x: number, z: number, heading: number, size: number, color: string): Koi => ({
    color, size, heading,
    speed: 14, cruise: 12 + rand() * 7, wave: rand() * 6,
    goal: somewhere(), goalFor: 4, dashIn: 3 + rand() * 6,
    body: Array.from({ length: JOINTS }, (_, i) => ({ x: x - Math.cos(heading) * i * JOINT_GAP * size, z: z - Math.sin(heading) * i * JOINT_GAP * size })),
  });
  const koi = [make(150, 60, 0, 1.12, '#f0855a'), make(214, 100, 3, 1, '#e58aa9'), make(90, 96, 0.4, 0.88, '#f2c25a')];

  function swim(fish: Koi, dt: number) {
    const nose = fish.body[0];
    const far = (spot: Spot) => Math.hypot(spot.x - nose.x, spot.z - nose.z);
    const meal = food.reduce<Spot | undefined>((best, bit) => (best && far(best) <= far(bit) ? best : bit), undefined);
    fish.goalFor -= dt;
    fish.dashIn -= dt;

    if (meal && far(meal) < BITE) {
      food.splice(food.indexOf(meal), 1);
      rings.push({ ...meal, age: 0 });
      fish.goalFor = 0;
      fish.dashIn = Math.min(fish.dashIn, 0.3);
    } else if (meal) {
      fish.goal = meal;
      fish.goalFor = 1;
    } else if (fish.goalFor <= 0 || far(fish.goal) < 12) {
      fish.goal = somewhere();
      fish.goalFor = 5 + rand() * 5;
    }

    let hurry = meal ? FOOD_SPEED : 1;
    if (fish.dashIn < 0) hurry = DASH_SPEED;
    if (fish.dashIn < -DASH_SECONDS) {
      fish.dashIn = 5 + rand() * 9;
      fish.cruise = 10 + rand() * 9;
    }

    const away = far(fish.goal) || 1;
    let x = (fish.goal.x - nose.x) / away;
    let z = (fish.goal.z - nose.z) / away;
    if (!meal) {
      for (const other of koi) {
        if (other === fish) continue;
        const middle = other.body[2];
        const apart = far(middle) || 1;
        if (apart >= ROOM) continue;
        x += (((nose.x - middle.x) / apart) * (ROOM - apart)) / 14;
        z += (((nose.z - middle.z) / apart) * (ROOM - apart)) / 14;
      }
    }
    const off = Math.atan2(z, x) - fish.heading;
    const turn = Math.atan2(Math.sin(off), Math.cos(off));
    const most = (meal ? 4.5 : 1.7) * dt;
    fish.heading += clamp(turn * 3 * dt, -most, most);
    fish.speed += (fish.cruise * hurry - fish.speed) * Math.min(1, dt * (hurry > 1 ? 5 : 1.5));
    fish.wave += dt * (2.5 + fish.speed * 0.24);

    const way = fish.heading + Math.sin(fish.wave) * 0.16;
    nose.x = clamp(nose.x + Math.cos(way) * fish.speed * dt, -34, 276);
    nose.z = clamp(nose.z + Math.sin(way) * fish.speed * dt, 12, 126);
    // Each joint follows the one before it.
    for (let i = 1; i < JOINTS; i++) {
      const [ahead, joint] = [fish.body[i - 1], fish.body[i]];
      const angle = Math.atan2(joint.z - ahead.z, joint.x - ahead.x);
      joint.x = ahead.x + Math.cos(angle) * JOINT_GAP * fish.size;
      joint.z = ahead.z + Math.sin(angle) * JOINT_GAP * fish.size;
    }
  }

  function paint(c: CanvasRenderingContext2D, fish: Koi) {
    const { body, size, wave, color } = fish;
    const joints = body.map((joint, i) => {
      const [front, back] = [body[Math.max(0, i - 1)], body[Math.min(TAIL, i + 1)]];
      const angle = Math.atan2(front.z - back.z, front.x - back.x);
      // The swing grows towards the tail.
      const sway = Math.sin(wave - i * 0.62) * i * i * 0.045 * size;
      return { x: joint.x - Math.sin(angle) * sway, z: joint.z + Math.cos(angle) * sway, sin: Math.sin(angle), cos: Math.cos(angle) };
    });
    /** A point beside joint `i`: `side` across the body and `back` towards the tail. */
    const by = (i: number, side: number, back = 0): [number, number] => {
      const j = joints[i];
      return [j.x - j.sin * side * size - j.cos * back * size, toY(j.z + j.cos * side * size - j.sin * back * size)];
    };
    const shape = (points: [number, number][], fill: string, alpha = 1, outline = 0) => {
      c.beginPath();
      points.forEach(([x, y]) => c.lineTo(x, y));
      c.closePath();
      c.globalAlpha = alpha;
      c.fillStyle = c.strokeStyle = fill;
      c.fill();
      c.lineWidth = outline;
      if (outline) c.stroke();
    };
    const part = (from: number, to: number, wide = 1) => {
      const ids = Array.from({ length: to - from + 1 }, (_, i) => from + i);
      return [...ids.map((i) => by(i, WIDTHS[i] * wide)), ...ids.reverse().map((i) => by(i, -WIDTHS[i] * wide))];
    };
    const flap = Math.sin(wave * 0.7) * 1.2;

    shape(part(0, TAIL).map(([x, y]) => [x + 2, y + 5]), '#0f2c38', 0.28);
    shape([by(TAIL, 0), by(TAIL, 4.6, 8.5), by(TAIL, 0, 5.5), by(TAIL, -4.6, 8.5)], color, 0.85);
    shape([by(2, WIDTHS[2]), by(2, 9 + flap, 4), by(4, WIDTHS[4])], '#f3e9df', 0.7);
    shape([by(2, -WIDTHS[2]), by(2, flap - 9, 4), by(4, -WIDTHS[4])], '#f3e9df', 0.7);
    shape(part(0, TAIL), '#f7efe6', 1, 1.4);
    shape(part(1, 3, 0.8), color, 1, 0.8);
    shape(part(5, 6, 0.85), color, 1, 0.8);
  }

  return {
    koi,
    food,
    /** Drops a few bits around a point of the drawing. Does nothing on land. */
    feed(x: number, y: number) {
      const z = (y - SURFACE) / SQUASH;
      if (!isWater(x, z)) return;
      rings.push({ x, z, age: 0 });
      for (let i = 0; i < 3 && food.length < MAX_FOOD; i++) {
        food.push({ x: clamp(x + (rand() - 0.5) * 16, -28, 270), z: clamp(z + (rand() - 0.5) * 16, 18, 120) });
      }
    },
    /** For the keyboard: food at a random place. */
    feedAnywhere() {
      const { x, z } = somewhere();
      this.feed(x, toY(z));
    },
    step(dt: number) {
      koi.forEach((fish) => swim(fish, dt));
      for (let i = rings.length; i--; ) if ((rings[i].age += dt) > RING_SECONDS) rings.splice(i, 1);
    },
    /** The food is eaten and the water is still. */
    settled: () => !food.length && !rings.length,
    draw(c: CanvasRenderingContext2D) {
      c.clearRect(VIEW.x - 200, WATER_TOP, VIEW.width + 400, VIEW.height + 300);
      c.lineJoin = 'round';
      for (const { x, z, age } of rings) {
        const r = 3 + age * 13;
        c.beginPath();
        c.ellipse(x, toY(z), r, r * 0.4, 0, 0, 2 * Math.PI);
        c.globalAlpha = 0.6 * (1 - age / RING_SECONDS);
        c.lineWidth = 1;
        c.strokeStyle = '#d6eef2';
        c.stroke();
      }
      for (const fish of [...koi].sort((a, b) => a.body[0].z - b.body[0].z)) paint(c, fish);
      c.globalAlpha = 1;
      c.fillStyle = '#e9b872';
      for (const { x, z } of food) {
        c.beginPath();
        c.ellipse(x, toY(z), 2, 1.3, 0, 0, 2 * Math.PI);
        c.fill();
      }
    },
  };
}
