/** Painted plants for the cherry blossom pond, drawn once with the 2D canvas and then used as textures. */
type Ctx = CanvasRenderingContext2D;
type Petal = [outer: string, inner: string];
const TAU = Math.PI * 2;

const BLUSH: Petal = ['#ffd9e3', '#ee8bab'];
const WHITE: Petal = ['#fff2f3', '#f4b3c3'];
const BANK = [BLUSH, WHITE];
const PAD_HEARTS = ['#a5cf9c', '#9cc895', '#aad2a4', '#a1cb98'];
const PAD_FLOWERS: Petal[] = [['#ffd5e0', '#ee8fae'], ['#fff3f3', '#f3b0c0'], ['#f9bed0', '#e4789c'], ['#fff3f3', '#f0a4b8']];
const LOTUS: Petal[] = [['#ffe3ea', '#f49db6'], ['#fff5f4', '#f9ccd6']];

function sheet(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function blossom(g: Ctx, x: number, y: number, r: number, [outer, inner]: Petal, turn: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  for (let i = 0; i < 5; i++) {
    g.save();
    g.rotate((i / 5) * TAU);
    const f = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    f.addColorStop(0, inner);
    f.addColorStop(0.55, outer);
    f.addColorStop(1, outer);
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(r * 0.35, -r * 0.62, r * 0.85, -r * 0.62, r * 0.98, -r * 0.2);
    g.quadraticCurveTo(r * 0.88, 0, r * 0.98, r * 0.2);
    g.bezierCurveTo(r * 0.85, r * 0.62, r * 0.35, r * 0.62, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(120,50,90,.16)';
    g.lineWidth = r * 0.035;
    g.stroke();
    g.restore();
  }
  g.shadowColor = 'transparent';
  dot(g, 0, 0, r * 0.2, '#f6d774');
  for (let i = 0; i < 6; i++) dot(g, Math.cos(i * 1.05) * r * 0.26, Math.sin(i * 1.05) * r * 0.26, r * 0.035, '#d99a3c');
  g.restore();
}

function dot(g: Ctx, x: number, y: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function pad(g: Ctx, R: number, id: number) {
  const gap = [0.25, 0.32, 0.22, 0.28][id];
  const arc = TAU - 2 * gap - 0.2;
  const outline = () => {
    g.beginPath();
    g.moveTo(R * 0.2, 0);
    g.arc(0, 0, R, gap, TAU - gap);
    g.closePath();
  };
  outline();
  const f = g.createRadialGradient(-R * 0.1, -R * 0.1, R * 0.05, 0, 0, R);
  f.addColorStop(0, PAD_HEARTS[id]);
  f.addColorStop(0.62, '#74ac82');
  f.addColorStop(1, '#558f70');
  g.fillStyle = f;
  g.fill();
  g.save();
  g.clip();
  g.lineCap = 'round';
  for (let i = 0; i < 17; i++) {
    const a = gap + 0.1 + (i / 16) * arc;
    const x = Math.cos(a) * R * 0.94;
    const y = Math.sin(a) * R * 0.94;
    g.strokeStyle = 'rgba(232,246,214,.42)';
    g.lineWidth = R * 0.017;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(x * 0.5 - y * 0.03, y * 0.5 + x * 0.03, x, y);
    g.stroke();
    // Every second segment is a touch lighter, like light through a leaf.
    if (i % 2) {
      g.fillStyle = 'rgba(190,235,190,.07)';
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, R, a, a + arc / 16);
      g.fill();
    }
  }
  g.restore();
  outline();
  g.strokeStyle = 'rgba(190,230,190,.42)';
  g.lineWidth = R * 0.022;
  g.lineJoin = 'round';
  g.stroke();
  g.shadowColor = 'rgba(10,50,45,.4)';
  g.shadowBlur = R * 0.06;
  g.shadowOffsetY = R * 0.03;
  blossom(g, 0, 0, R * 0.21, PAD_FLOWERS[id], id);
}

function lotus(g: Ctx, R: number, id: number) {
  const [tip, body] = LOTUS[id];
  [[9, 0.97, 0.27], [9, 0.75, 0.24], [7, 0.52, 0.2]].forEach(([n, length, width], ring) => {
    for (let i = 0; i < n; i++) {
      g.save();
      g.rotate(((i + ring * 0.5) / n) * TAU);
      const L = R * length;
      const W = R * width * (0.75 + length * 0.45);
      const f = g.createLinearGradient(0, 0, L, 0);
      f.addColorStop(0, '#df6f93');
      f.addColorStop(0.45, body);
      f.addColorStop(0.85, tip);
      f.addColorStop(1, '#fffaf6');
      g.shadowColor = 'rgba(120,40,70,.35)';
      g.shadowBlur = R * 0.05;
      g.fillStyle = f;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(L * 0.35, -W * 1.1, L * 0.88, -W * 1.05, L, 0);
      g.bezierCurveTo(L * 0.88, W * 1.05, L * 0.35, W * 1.1, 0, 0);
      g.fill();
      g.shadowColor = 'transparent';
      g.strokeStyle = 'rgba(206,110,135,.4)';
      g.lineWidth = R * 0.01;
      g.stroke();
      g.beginPath();
      g.moveTo(L * 0.25, 0);
      g.lineTo(L * 0.85, 0);
      g.stroke();
      g.restore();
    }
  });
  dot(g, 0, 0, R * 0.17, '#f0c052');
  for (let i = 0; i < 12; i++) dot(g, Math.cos(i * 0.5236) * R * 0.155, Math.sin(i * 0.5236) * R * 0.155, R * 0.022, '#fbe59a');
  dot(g, 0, 0, R * 0.09, '#b9b65a');
}

/** Lily pads (columns 0-3) and lotus (4-5). Top row: colour. Bottom row: surface slope, flat here. */
export function paintPlants(cell: number): HTMLCanvasElement {
  const [c, g] = sheet(cell * 6, cell * 2);
  g.fillStyle = 'rgb(128,128,0)';
  g.fillRect(0, cell, cell * 6, cell);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.beginPath();
    g.rect(i * cell, 0, cell, cell);
    g.clip();
    g.translate((i + 0.5) * cell, cell / 2);
    if (i < 4) pad(g, cell * 0.45, i);
    else lotus(g, cell * 0.46, i - 4);
    g.restore();
  }
  return c;
}

/** A fan of `n` leaves between two angles. */
function tuft(g: Ctx, x: number, y: number, from: number, to: number, n: number, length: number) {
  for (let k = 0; k < n; k++) {
    const i = k % 2 ? n - 1 - (k >> 1) : k >> 1; // outside first, so the middle leaves sit on top
    const L = length * (0.8 + 0.2 * Math.sin(i * 2.7));
    const W = length * 0.12;
    g.save();
    g.translate(x, y);
    g.rotate(from + ((to - from) * i) / (n - 1));
    const f = g.createLinearGradient(0, 0, L, 0);
    f.addColorStop(0, '#4d9163');
    f.addColorStop(1, '#b3d98e');
    g.fillStyle = f;
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(L * 0.25, -W, L * 0.7, -W * 0.8, L, 0);
    g.bezierCurveTo(L * 0.7, W * 0.8, L * 0.25, W, 0, 0);
    g.fill();
    g.strokeStyle = 'rgba(220,245,190,.45)';
    g.lineWidth = Math.max(0.7, W * 0.09);
    g.beginPath();
    g.moveTo(L * 0.06, 0);
    g.lineTo(L * 0.86, 0);
    g.stroke();
    g.restore();
  }
}

/** A cherry branch reaching in from a top corner. `side` is -1 on the left, 1 on the right. */
function branch(g: Ctx, x: number, y: number, side: number, L: number, u: number) {
  const along = (t: number): [number, number] => [x - side * L * t, y + L * (0.3 * t - 0.16 * t * t + 0.035 * Math.sin(t * 9))];
  g.strokeStyle = '#6b4a4a';
  g.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    g.lineWidth = L * 0.036 * (1 - (i / 24) * 0.78);
    g.beginPath();
    g.moveTo(...along(i / 24));
    g.lineTo(...along((i + 1) / 24));
    g.stroke();
  }
  const buds: [number, number][] = [];
  [0.28, 0.45, 0.6, 0.74, 0.88].forEach((t, i) => {
    const [bx, by] = along(t);
    const l = L * (0.2 - i * 0.018);
    const ex = bx - side * l * 0.75;
    const ey = by + (i % 2 ? -0.6 : 1) * l * 0.62;
    g.lineWidth = L * 0.011;
    g.beginPath();
    g.moveTo(bx, by);
    g.quadraticCurveTo(bx - side * l * 0.5, by, ex, ey);
    g.stroke();
    buds.push([(bx + ex) / 2, (by + ey) / 2], [ex, ey]);
  });
  buds.push(along(1), along(0.12), along(0.36));
  buds.forEach(([bx, by], i) => {
    for (let k = 0; k < 3; k++) {
      const a = i * 2.4 + k * 2.1;
      blossom(g, bx + Math.cos(a) * u * 0.026, by + Math.sin(a) * u * 0.022, u * (0.022 + 0.007 * ((i + k) % 3)), BANK[(i + k) % 2], i + k);
    }
  });
}

/** Cherry branches in the top corners and flowers in the bottom ones. `u` = pixels per world unit. */
export function paintBank(w: number, h: number, u: number): HTMLCanvasElement {
  const [c, g] = sheet(w, h);
  const up = -Math.PI / 2;
  g.shadowColor = 'rgba(12,58,80,.42)';
  g.shadowBlur = u * 0.03;
  g.shadowOffsetX = u * 0.012;
  g.shadowOffsetY = u * 0.018;
  // Branches shrink with a narrow pond, so the pads stay clear.
  const reach = u * Math.min(0.62, (w / u) * 0.2);
  branch(g, -u * 0.02, u * 0.015, -1, reach, u);
  branch(g, w + u * 0.02, u * 0.03, 1, reach * 0.8, u);
  for (const side of [-1, 1]) {
    const at = (x: number) => (side < 0 ? x * u : w - x * u);
    const k = side < 0 ? 1 : 0.92;
    tuft(g, at(0.1), h + u * 0.01, up + side * 0.9, up - side * 1.05, 9, u * 0.2 * k);
    tuft(g, at(0.3), h + u * 0.02, up + side * 0.8, up - side * 0.9, 7, u * 0.13 * k);
    [[0.05, 0.06], [0.16, 0.035], [0.24, 0.07], [0.33, 0.02], [0.42, 0.01]].forEach(([x, y], i) =>
      blossom(g, at(x), h - u * y, u * (0.05 - 0.005 * i), BANK[i % 2], i));
  }
  tuft(g, w * 0.56, h + u * 0.02, up - 0.7, up + 0.7, 5, u * 0.075);
  return c;
}
