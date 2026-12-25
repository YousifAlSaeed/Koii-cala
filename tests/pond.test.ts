import { describe, expect, it } from 'vitest';
import { daylight } from '../src/pond/daylight';
import { Garden, MAX_PADS, placePads } from '../src/pond/garden';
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

describe('lily pads', () => {
  it.each([[2.8, 1], [2, 1], [1.6, 2.4], [5, 1]])('do not overlap in a %s x %s pond', (w, h) => {
    const pads = placePads(MAX_PADS, w, h);
    pads.forEach((a, i) => pads.slice(i + 1).forEach((b) => {
      expect(Math.hypot(a.homeX - b.homeX, a.homeY - b.homeY)).toBeGreaterThan(a.radius + b.radius);
    }));
  });

  it('stay put when another is added', () => {
    expect(placePads(12, 2.8, 1).slice(0, 7)).toEqual(placePads(7, 2.8, 1));
  });

  it('drift gently and never far from home', () => {
    const g = new Garden();
    g.layout(2.8, 1);
    g.counts.pads = 7;
    for (let i = 0; i < 2000; i++) {
      if (i < 200) g.push(g.pads[0].homeX, g.pads[0].homeY, 5, 5);
      g.update(1 / 30, i / 30);
    }
    for (const p of g.pads) expect(Math.hypot(p.dx, p.dy)).toBeLessThan(0.03);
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
