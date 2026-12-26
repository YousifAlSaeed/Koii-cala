import { describe, expect, it } from 'vitest';
import { viewFor, WATER_TOP } from '../src/home/tree-art';

// Width and height of the box: tall, about square, wide, and wider than anything drawn.
const BOXES = [[212, 350], [120, 600], [370, 310], [500, 257], [460, 170], [1600, 300]];

describe('the view of the forest', () => {
  it('always fills the box without stretching', () => {
    for (const [w, h] of BOXES) {
      const view = viewFor(w, h);
      expect(view.width * view.scale).toBeCloseTo(w);
      expect(view.height * view.scale).toBeCloseTo(h);
    }
  });

  it('never cuts the tree or the moon off at the sides, or the top of the tree', () => {
    for (const [w, h] of BOXES.slice(0, 5)) {
      const view = viewFor(w, h);
      expect(view.x).toBeLessThan(0);
      expect(view.x + view.width).toBeGreaterThan(254);
      expect(view.y).toBeLessThan(8);
    }
  });

  it('always shows the water', () => {
    for (const [w, h] of BOXES) {
      const view = viewFor(w, h);
      expect(view.y + view.height).toBeGreaterThan(WATER_TOP + 50);
    }
  });
});
