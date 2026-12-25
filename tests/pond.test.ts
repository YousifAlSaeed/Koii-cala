import { describe, expect, it } from 'vitest';
import { daylight } from '../src/pond/daylight';
import { Garden, MAX_PADS } from '../src/pond/garden';
import { BED_DRAW_FS, KOI_FS, SURFACE_FS, TIME_LOOP } from '../src/pond/shaders';
import { MAX_KOI, School, type PointerState } from '../src/pond/school';

const away: PointerState = { x: 0, y: 0, speed: 0, restFor: 99, inside: false };

describe('daylight', () => {
  it('is dark at night and bright at noon', () => {
    expect(daylight(0).night).toBe(1);
    expect(daylight(23).moon).toBe(1);
    expect(daylight(12).night).toBe(0);
    expect(daylight(12).key[0]).toBeGreaterThan(daylight(0).key[0] * 3);
  });

  it('never jumps, midnight included', () => {
    let before = daylight(0);
    for (let m = 1; m <= 24 * 60; m++) {
      const now = daylight(m / 60);
      for (const k of ['key', 'ambient', 'sky', 'glow'] as const) {
        now[k].forEach((c, i) => expect(Math.abs(c - before[k][i])).toBeLessThan(0.06));
      }
      now.lightDir.forEach((c, i) => expect(Math.abs(c - before.lightDir[i])).toBeLessThan(0.06));
      expect(Math.hypot(...now.lightDir)).toBeCloseTo(1);
      before = now;
    }
  });

  it('accepts hours outside 0-24', () => {
    expect(daylight(25.5)).toEqual(daylight(1.5));
    expect(daylight(-1)).toEqual(daylight(23));
  });
});

describe('shader time', () => {
  it('starts over without a visible jump', () => {
    const rates = [BED_DRAW_FS, KOI_FS, SURFACE_FS].flatMap((src) =>
      [...src.matchAll(/\bt \* (\.\d+)/g)].map((m) => Number(m[1])));
    expect(rates.length).toBeGreaterThan(8);
    for (const rate of rates) {
      const turns = rate * TIME_LOOP;
      expect(turns).toBeCloseTo(Math.round(turns), 6);
    }
  });
});

const gardenOf = (pads: number, w: number, h = 1) => {
  const g = new Garden();
  g.counts.pads = pads;
  g.layout(w, h);
  g.settle();
  return g;
};

describe('lily pads', () => {
  it.each([[2.8, 1], [2, 1], [1.6, 1], [5, 1]])('do not overlap in a %s x %s pond', (w, h) => {
    for (let n = 1; n <= MAX_PADS; n++) {
      const g = gardenOf(n, w, h);
      const pads = g.pads.slice(0, g.padCount);
      pads.forEach((a, i) => pads.slice(i + 1).forEach((b) => {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.radius + b.radius);
      }));
    }
  });

  it('form an even zigzag', () => {
    for (const w of [2, 4]) {
      const g = gardenOf(9, w);
      const pads = g.pads.slice(0, g.padCount);
      const step = pads[1].x - pads[0].x;
      for (let i = 1; i < pads.length; i++) {
        expect(pads[i].x - pads[i - 1].x).toBeCloseTo(step);
        if (i > 1) expect(pads[i].y).toBeCloseTo(pads[i - 2].y);
        expect(Math.abs(pads[i].y - pads[i - 1].y)).toBeGreaterThan(0.25);
      }
    }
  });

  it('show about half as many in a narrow pond', () => {
    expect(gardenOf(9, 4).padCount).toBe(9);
    expect(gardenOf(9, 2).padCount).toBe(5);
  });

  it('are never moved by the mouse, while petals are', () => {
    const g = gardenOf(9, 2.8);
    g.counts.petals = 18;
    const places = () => g.pads.slice(0, 9).map((p) => [p.x, p.y]);
    const before = places();
    const petal = { ...g.petals[0] };
    for (let i = 0; i < 300; i++) {
      g.push(g.pads[0].x, g.pads[0].y, 5, 5);
      g.push(petal.x, petal.y, 5, 5);
      g.update(1 / 30, i / 30);
    }
    places().forEach(([x, y], i) => {
      expect(x).toBe(before[i][0]);
      expect(y).toBe(before[i][1]);
    });
    expect(Math.hypot(g.petals[0].x - petal.x, g.petals[0].y - petal.y)).toBeGreaterThan(0.02);
  });
});

describe('koi', () => {
  // Snouts may slip under the bank for a moment, but never far.
  it.each([[false, 0.15], [true, 0.35]])('stay in the pond over a long run (chased: %s)', (chased, reach) => {
    const s = new School();
    s.resize(2.8, 1);
    s.setCount(MAX_KOI);
    const chaser: PointerState = { x: 1.4, y: 0.5, speed: 5, restFor: 0, inside: true };
    let outside = 0;
    let furthest = 0;
    const frames = 20000;
    for (let i = 0; i < frames; i++) {
      s.update(0.066, chased && i % 400 < 60 ? chaser : away);
      for (const k of s.koi) {
        const out = Math.max(0, -k.x, k.x - 2.8, -k.y, k.y - 1);
        if (out > 0) outside++;
        if (!(out <= furthest)) furthest = out; // also catches NaN
      }
    }
    expect(furthest).toBeLessThan(reach);
    expect(outside / (frames * MAX_KOI)).toBeLessThan(0.05);
  });

  it('growing the school leaves the others alone', () => {
    const s = new School();
    s.resize(2.8, 1);
    s.setCount(4);
    for (let i = 0; i < 50; i++) s.update(0.033, away);
    const first = s.koi.slice();
    const at = first.map((k) => [k.x, k.y]);
    s.setCount(6);
    expect(s.koi.slice(0, 4)).toEqual(first);
    expect(s.koi.slice(0, 4).map((k) => [k.x, k.y])).toEqual(at);
    expect(s.koi).toHaveLength(6);
  });

  it('come to a resting pointer and flee from a click', () => {
    const s = new School();
    s.resize(2.8, 1);
    s.setCount(6);
    const rest: PointerState = { x: 1.4, y: 0.5, speed: 0, restFor: 5, inside: true };
    const nearest = () => Math.min(...s.koi.map((k) => Math.hypot(k.x - 1.4, k.y - 0.5)));
    for (let i = 0; i < 400; i++) s.update(0.033, rest);
    expect(nearest()).toBeLessThan(0.3);
    s.startle(1.4, 0.5, 1);
    expect(Math.max(...s.koi.map((k) => k.fear))).toBeGreaterThan(0.3);
  });
});
