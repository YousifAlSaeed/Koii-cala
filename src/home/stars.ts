/** Stars for a panel with a night sky. The same seed gives the same sky every time. */
export function stars(count: number, seed: number): string {
  let s = seed;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const all = Array.from({ length: count }, () => {
    const [x, y, r, o] = [random() * 400, random() * 330, 0.4 + random() * 0.95, 0.35 + random() * 0.6];
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" opacity="${o.toFixed(2)}"/>`;
  });
  return `<svg class="night-stars" viewBox="0 0 400 400" preserveAspectRatio="xMidYMid slice" fill="#fff" aria-hidden="true">${all.join('')}</svg>`;
}
