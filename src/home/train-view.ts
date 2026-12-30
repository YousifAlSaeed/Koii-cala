/** What passes by outside the train: a rainy city at night, then hills, and at the end a station by the sea. */

/** The view is this high. How wide it is depends on the window. */
export const VIEW = 174;
const TURN = Math.PI * 2;

export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0 to 1, slow at both ends. */
export const ease = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k));
/** Always the same number from 0 to 1 for the same `n`. */
export const chance = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** The remainder, also for a negative `n`. */
const wrap = (n: number, size: number) => ((n % size) + size) % size;

type Color = readonly [number, number, number];
export const blend = (a: Color, b: Color, k: number): Color => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
export const css = (c: Color, alpha = 1) => `rgb(${c.map(Math.round).join(' ')} / ${alpha})`;

export interface Moment {
  /** Seconds. */
  time: number;
  /** How far the train went, in the units of the view. */
  gone: number;
  /** 0 is the city at night, 1 the sea by day. */
  journey: number;
  /** 0 on the way, 1 when the train stands at the station. */
  arrival: number;
  /** 0 to 1 on the way through a tunnel. */
  tunnel?: number;
  /** On the sign of the station. */
  name: string;
}

type Pen = CanvasRenderingContext2D;

function glow(c: Pen, x: number, y: number, size: number, stops: [number, string][]) {
  const light = c.createRadialGradient(x, y, 0, x, y, size);
  for (const [at, color] of stops) light.addColorStop(at, color);
  c.fillStyle = light;
  c.fillRect(x - size, y - size, size * 2, size * 2);
}

/** A name in the largest letters that fit, cut off when even the smallest do not. */
function sign(c: Pen, name: string, x: number, y: number, width: number) {
  let size = 29;
  const font = () => (c.font = `400 ${size}px 'Instrument Serif', Georgia, serif`);
  font();
  while (size > 15 && c.measureText(name).width > width) size--, font();
  let text = name;
  while (text.length > 1 && c.measureText(text).width > width) text = `${[...text.replace(/…$/, '')].slice(0, -1).join('').trimEnd()}…`;
  c.textAlign = 'center';
  c.fillText(text, x, y);
}

export function drawView(c: Pen, width: number, { time, gone, journey, arrival, tunnel, name }: Moment) {
  /** From the night, over the morning at 0.6, to the day. */
  const now = (night: Color, morning: Color, day: Color) =>
    journey < 0.6 ? blend(night, morning, journey / 0.6) : blend(morning, day, (journey - 0.6) / 0.4);
  const downward = (from: number, to: number, top: string, bottom: string) => {
    const color = c.createLinearGradient(0, from, 0, to);
    color.addColorStop(0, top);
    color.addColorStop(1, bottom);
    c.fillStyle = color;
  };

  // --- The sky ---
  downward(0, 130, css(now([10, 16, 38], [70, 92, 136], [70, 152, 214])), css(now([42, 52, 92], [226, 158, 140], [206, 232, 240])));
  c.fillRect(0, 0, width, VIEW);
  const sunX = width * 0.72;
  if (journey > 0.25) {
    const y = mix(132, 30, ease((journey - 0.25) / 0.75));
    glow(c, sunX, y, 110, [[0, 'rgb(255 240 190 / 0.95)'], [0.14, 'rgb(255 214 150 / 0.55)'], [1, 'rgb(255 190 130 / 0)']]);
    c.fillStyle = '#fff6d8';
    c.beginPath();
    c.arc(sunX, y, 11, 0, TURN);
    c.fill();
  }
  const sky = width + 150;
  c.fillStyle = css(now([58, 68, 104], [214, 170, 176], [255, 255, 255]), mix(0.55, 0.85, journey));
  for (let i = 0; i < Math.ceil(sky / 60); i++) {
    const x = wrap(chance(i) * sky - gone * 0.03 - time * 1.5, sky) - 70;
    const y = 14 + chance(i + 4) * 50;
    c.beginPath();
    for (const [dx, dy, r] of [[0, 0, 15], [15, -5, 18], [33, 0, 14], [17, 5, 20]]) {
      c.moveTo(x + dx + r, y + dy);
      c.ellipse(x + dx, y + dy, r, r * 0.45, 0, 0, TURN);
    }
    c.fill();
  }

  // --- The land. What is nearer passes faster ---
  const land = (x: number, speed: number, wave: number, y: number, high: number) =>
    y + Math.sin((x + gone * speed) * wave) * high + Math.sin((x + gone * speed) * wave * 2.3 + 1) * high * 0.5;
  const hills = (speed: number, wave: number, y: number, high: number, color: Color) => {
    c.fillStyle = css(color);
    c.beginPath();
    c.moveTo(0, VIEW);
    for (let x = 0; x < width + 6; x += 6) c.lineTo(x, land(x, speed, wave, y, high));
    c.lineTo(width + 6, VIEW);
    c.fill();
  };
  hills(0.05, 0.017, 92, 13, now([30, 38, 72], [116, 104, 144], [128, 168, 196]));
  hills(0.12, 0.024, 108, 8, now([24, 32, 58], [92, 88, 120], [98, 150, 150]));

  if (journey > 0.62) {
    c.globalAlpha = ease((journey - 0.62) / 0.3);
    downward(106, 142, '#8fd0e4', '#2f8fb4');
    c.fillRect(0, 107, width, 42);
    c.fillStyle = 'rgb(255 250 220 / 0.85)';
    for (let i = 0; i < 38; i++) {
      const y = 109 + chance(i) * 30;
      const long = (3 + chance(i + 3) * 9) * (0.5 + 0.5 * Math.sin(time * 2.6 + i * 2));
      c.fillRect(sunX + (chance(i + 8) - 0.5) * (30 + (y - 106) * 2.4) - long / 2, y, long, 1);
    }
    c.globalAlpha = 1;
  }

  const city = 1 - ease((journey - 0.1) / 0.6);
  if (city > 0) {
    const passed = gone * 0.3;
    for (let i = Math.floor(passed / 24) - 1; i < (passed + width) / 24 + 1; i++) {
      const x = i * 24 - passed;
      const high = (22 + chance(i) * 74) * city;
      c.fillStyle = css(now([20, 26, 50], [74, 72, 104], [120, 130, 150]));
      c.fillRect(x, 136 - high, 17 + chance(i + 5) * 9, high + 20);
      c.globalAlpha = 0.9 * clamp(1 - journey * 1.1);
      for (let across = 0; across < 3; across++) {
        for (let up = 0; up < high / 9 - 1; up++) {
          if (chance(i * 31 + across * 7 + up) < 0.5) continue;
          c.fillStyle = ['#ffd07a', '#ffe7ad', '#9fd0ff', '#ff9f6e'][Math.floor(chance(i + across * 3 + up * 5) * 4)];
          c.fillRect(x + 3 + across * 5.4, 140 - high + up * 9, 3, 4.4);
        }
      }
      c.globalAlpha = 1;
    }
  }

  hills(0.55, 0.02, 141, 5, now([15, 22, 38], [60, 74, 72], [104, 164, 92]));
  const passed = gone * 0.55;
  for (let i = Math.floor(passed / 74) - 1; i < (passed + width) / 74 + 1; i++) {
    const x = i * 74 - passed + chance(i) * 24;
    const y = land(x, 0.55, 0.02, 141, 5) + 4;
    if (chance(i + 2) > 0.45) {
      c.fillStyle = css(now([30, 34, 56], [104, 88, 96], [238, 226, 204]));
      c.fillRect(x, y - 15, 25, 16);
      c.fillStyle = css(now([18, 20, 38], [78, 54, 66], [196, 96, 72]));
      c.beginPath();
      c.moveTo(x - 4, y - 14);
      c.lineTo(x + 12.5, y - 26);
      c.lineTo(x + 29, y - 14);
      c.fill();
      c.fillStyle = journey < 0.75 ? '#ffcf78' : '#8fb8cc';
      c.fillRect(x + 5, y - 10, 5, 6);
      c.fillRect(x + 15, y - 10, 5, 6);
    } else {
      c.fillStyle = css(now([16, 28, 38], [52, 72, 66], [72, 140, 74]));
      c.beginPath();
      for (const [dx, dy, r] of [[0, 0, 10], [11, -5, 13], [23, 0, 9]]) {
        c.moveTo(x + dx + r, y - 10 + dy);
        c.arc(x + dx, y - 10 + dy, r, 0, TURN);
      }
      c.fill();
    }
  }
  c.fillStyle = css(now([12, 17, 30], [48, 60, 56], [122, 182, 98]));
  c.fillRect(0, 155, width, VIEW - 155);

  // --- The poles beside the rails, with their lamps at night ---
  if (arrival < 0.98) {
    const apart = 190;
    c.globalAlpha = 1 - arrival;
    c.strokeStyle = 'rgb(12 16 26 / 0.8)';
    c.lineWidth = 0.9;
    for (let x = -apart - wrap(gone * 1.9, apart); x < width + apart; x += apart) {
      c.beginPath();
      for (const y of [22, 31]) {
        c.moveTo(x, y);
        c.quadraticCurveTo(x + apart / 2, y + 22, x + apart, y);
      }
      c.stroke();
      c.fillStyle = '#10141f';
      c.fillRect(x - 2.4, 10, 4.8, VIEW);
      c.fillRect(x - 13, 20, 26, 3);
      if (journey < 0.6) glow(c, x - 14, 38, 44, [[0, 'rgb(255 196 110 / 0.85)'], [0.2, 'rgb(255 170 80 / 0.3)'], [1, 'rgb(255 150 60 / 0)']]);
    }
    c.globalAlpha = 1;
  }

  // --- The station ---
  if (arrival > 0) {
    const fits = Math.min(1, (width - 14) / 144);
    const x = mix(width + 40, width / 2 - 72 * fits, 1 - (1 - arrival) ** 3);
    // The platform is there a little before its sign.
    c.fillStyle = '#b9b6ae';
    c.fillRect(x - 260, 150, width + 600, 30);
    c.fillStyle = '#f2c94c';
    c.fillRect(x - 260, 153, width + 600, 3.5);
    if (arrival === 1) c.fillRect(0, 153, x, 3.5);
    c.save();
    c.translate(x, 150);
    c.scale(fits, fits);
    c.fillStyle = '#4a5560';
    c.fillRect(8, -66, 5, 68);
    c.fillRect(131, -66, 5, 68);
    c.fillStyle = '#fdfdf8';
    c.beginPath();
    c.roundRect(0, -86, 144, 48, 3);
    c.fill();
    c.fillStyle = '#2f8f6b';
    c.fillRect(0, -52, 144, 8);
    c.fillStyle = '#22303a';
    sign(c, name, 72, -59, 130);
    c.fillStyle = '#fff';
    c.beginPath();
    c.moveTo(132, -50.5);
    c.lineTo(138, -48);
    c.lineTo(132, -45.5);
    c.fill();
    c.restore();
  }

  const rain = clamp(1 - journey * 1.35);
  if (rain > 0) {
    c.strokeStyle = `rgb(190 214 240 / ${0.42 * rain})`;
    c.lineWidth = 0.8;
    c.beginPath();
    for (let i = 0; i < width / 4; i++) {
      const x = wrap(chance(i) * (width + 70) - time * 260 * (0.8 + chance(i + 2) * 0.4), width + 70) - 20;
      const y = wrap(chance(i + 50) * 220 + time * 330, 220) - 20;
      c.moveTo(x, y);
      c.lineTo(x - 7, y + 11);
    }
    c.stroke();
  }

  if (tunnel === undefined) return;
  const from = Math.max(0, width * (1 - tunnel * 6));
  const to = Math.min(width, width * (1 - (tunnel - 0.8) * 5.5));
  if (to <= from) return;
  c.save();
  c.beginPath();
  c.rect(from, 0, to - from, VIEW);
  c.clip();
  c.fillStyle = '#05070c';
  c.fillRect(0, 0, width, VIEW);
  c.scale(1.9, 0.6);
  for (let x = -160 - wrap(time * 900, 110); x < width + 90; x += 110) {
    glow(c, x / 1.9, 58 / 0.6, 46, [[0, 'rgb(255 220 150 / 0.95)'], [0.2, 'rgb(255 170 80 / 0.4)'], [1, 'rgb(255 140 50 / 0)']]);
  }
  c.restore();
}
