/** Small seeded generator (mulberry32), so every fish and leaf is the same on each launch. */
export function seeded(seed: number): () => number {
  let a = (seed * 0x9e3779b1) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
/** Fraction to move towards a target this frame, independent of frame rate. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
