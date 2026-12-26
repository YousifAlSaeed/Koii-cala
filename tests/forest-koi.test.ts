import { describe, expect, it } from 'vitest';
import { createSchool } from '../src/home/forest-koi';
import { seeded } from '../src/pond/random';

const FRAME = 1 / 30;

describe('the forest koi', () => {
  it('keep swimming inside the pond', () => {
    const school = createSchool(seeded(5));
    const swum = school.koi.map(() => 0);
    let underBank = 0;
    const frames = 5 * 60 * 30;
    for (let i = 0; i < frames; i++) {
      const before = school.koi.map(({ body: [nose] }) => ({ ...nose }));
      school.step(FRAME);
      school.koi.forEach(({ body: [nose] }, k) => {
        swum[k] += Math.hypot(nose.x - before[k].x, nose.z - before[k].z);
        if (!(nose.x >= -34 && nose.x <= 276 && nose.z >= 12 && nose.z <= 126)) throw new Error('A koi left the pond');
        if (nose.x < 95 && nose.z < 30) underBank++;
      });
    }
    for (const far of swum) expect(far / (frames * FRAME)).toBeGreaterThan(8);
    expect(underBank / (frames * school.koi.length)).toBeLessThan(0.05);
  });

  it('come for food and eat all of it', () => {
    const school = createSchool(seeded(6));
    school.feed(180, 215);
    expect(school.food).toHaveLength(3);
    for (let i = 0; i < 15 / FRAME; i++) school.step(FRAME);
    expect(school.settled()).toBe(true);
  });

  it('get no food on land, and never too much', () => {
    const school = createSchool(seeded(7));
    school.feed(40, 165);
    expect(school.settled()).toBe(true);
    for (let i = 0; i < 20; i++) school.feedAnywhere();
    expect(school.food).toHaveLength(12);
  });
});
