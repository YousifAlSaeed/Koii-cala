import { journey as journeyFor } from '../core/countdown';
import type { Theme } from '../core/types';
import { blend, chance, clamp, css, drawView, ease, mix, VIEW } from './train-view';

const TURN = Math.PI * 2;
/** How high the number on the glass is written, and how thick a finger is. */
const DIGIT = 1.28;
const FINGER = 15;
/** Seconds: writing the number, coming to a stop, and the way through a tunnel, which is longer after some days away. */
const WRITE = 1.5;
const STOP = 3.6;
const TUNNEL = 1.7;
const LONG_TUNNEL = 2.7;
/** How much of the fog a wiped place gets back in a second. */
const FOG_BACK = 0.26;

/** Digits as one line each, on 60 by 90. */
const DIGITS = [
  'M30 4C8 4 6 86 30 86S52 4 30 4',
  'M14 22L32 5V86',
  'M8 24C10-2 54-2 52 26C50 48 18 62 7 85H54',
  'M9 14C20-2 52 2 48 24C46 38 32 42 24 42C44 42 56 52 52 68C46 92 12 90 6 74',
  'M40 86V5L6 60H56',
  'M50 6H16L12 40C30 30 54 38 52 60C50 90 14 92 6 74',
  'M46 8C20 14 6 44 8 64C10 92 52 92 52 64C52 40 16 38 9 62',
  'M7 6H54L24 86',
  'M30 42C4 34 8 4 30 4S56 34 30 42C2 50 4 86 30 86S58 50 30 42',
  'M50 28C50 0 8 0 8 28C8 54 48 54 51 26C52 50 46 74 32 86',
];

export interface Trip {
  /** Undefined without a plan: then nothing is written on the glass. */
  left?: number;
  name: string;
}

/** Where the window is in the panel, in pixels, and the size of the things around it. */
export interface Room {
  width: number;
  height: number;
  window: { x: number; y: number; width: number; height: number };
  unit: number;
  /** Canvas pixels for each pixel of the page. */
  sharp: number;
}

/** The inside of the train, at night and in the light look of the app. */
const INSIDE = {
  dark: { rim: '#17173a', frame: '#4c4a90', sill: '#6d66b0', front: '#3a3673', curtains: ['#6a4a8c', '#7d5a9e', '#573c78'] },
  light: { rim: '#427f98', frame: '#eaf6fa', sill: '#ffffff', front: '#74a6bc', curtains: ['#74a6bc', '#9cc7d9', '#427f98'] },
};

type Pen = CanvasRenderingContext2D;
const newPen = () => document.createElement('canvas').getContext('2d')!;

/** A train window with fog on the glass, on which a finger wrote how many days are left. */
export function createTrain(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d')!;
  /** The view, a small copy of it that blurs when it is made big again, where there is fog, the foggy view, and the number. */
  const [view, half, small, fog, foggy, ink] = [newPen(), newPen(), newPen(), newPen(), newPen(), newPen()];
  const lines = DIGITS.map((d) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    const long = path.getTotalLength();
    // Places in its lower half, where water can run down from.
    const low = Array.from({ length: 25 }, (_, i) => path.getPointAtLength((long * i) / 24)).filter(({ y }) => y > 52);
    return { path: new Path2D(d), long, low };
  });
  const drops = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random() * VIEW, size: mix(1, 3.4, Math.random() ** 2), speed: 0, rest: Math.random() * 3 }));

  let inside = INSIDE.dark;
  let room: Room | undefined;
  /** The view is as wide as this when it is VIEW high, and drawn this much bigger. */
  let wide = 272;
  let scale = 1;

  let trip: Trip = { name: '' };
  let next: Trip = trip;
  let time = 0;
  let gone = 0;
  let journey = 0;
  let arrival = 0;
  /** Seconds since the finger began to write. */
  let wrote = WRITE;
  let fogged = 1;
  let regrown = 0;
  let tunnel: { at: number; lasts: number; from: number; to: number } | undefined;
  let finger: { x: number; y: number } | undefined;

  const through = () => (tunnel ? tunnel.at / tunnel.lasts : 1);
  const stopping = () => trip.left === 0 && next === trip && through() > 0.85;

  function fogUp() {
    fog.globalCompositeOperation = 'source-over';
    fog.fillStyle = '#fff';
    fog.fillRect(0, 0, wide, VIEW);
  }

  function fit(to: Room) {
    const again = room && ['x', 'y', 'width', 'height'].every((k) => room!.window[k as 'x'] === to.window[k as 'x']);
    if (again && room!.width === to.width && room!.height === to.height && room!.sharp === to.sharp) return;
    room = to;
    scale = to.window.height / VIEW;
    wide = to.window.width / scale;
    canvas.width = Math.round(to.width * to.sharp);
    canvas.height = Math.round(to.height * to.sharp);
    for (const pen of [view, fog, foggy, ink]) {
      pen.canvas.width = Math.ceil(to.window.width * to.sharp);
      pen.canvas.height = Math.ceil(to.window.height * to.sharp);
      pen.scale(scale * to.sharp, scale * to.sharp);
    }
    half.canvas.width = Math.ceil(wide / 2.5);
    half.canvas.height = Math.ceil(VIEW / 2.5);
    small.canvas.width = Math.ceil(wide / 8);
    small.canvas.height = Math.ceil(VIEW / 8);
    for (const pen of [half, small, foggy]) pen.imageSmoothingQuality = 'high';
    fogUp();
  }

  /** `atOnce` skips the tunnel. */
  function go(to: Trip, atOnce: boolean) {
    if (to.left === next.left && to.name === next.name) return;
    const same = to.left === next.left;
    if (atOnce || same) {
      if (!same) {
        tunnel = undefined;
        journey = to.left === undefined ? 0 : journeyFor(to.left);
        arrival = to.left === 0 ? 1 : 0;
        fogged = 1 - arrival;
        wrote = WRITE;
        if (room) fogUp();
        trip = next = to;
      } else if (trip === next) trip = next = to;
      else next = to;
      return;
    }
    const far = Math.abs((to.left ?? 0) - (next.left ?? 0)) > 2;
    next = to;
    const goal = to.left === undefined ? 0 : journeyFor(to.left);
    // One that has only just begun takes the new trip along.
    if (tunnel && through() < 0.35) tunnel.to = goal;
    else tunnel = { at: 0, lasts: far ? LONG_TUNNEL : TUNNEL, from: journey, to: goal };
  }

  function step(seconds: number) {
    time += seconds;
    wrote += seconds;
    if (tunnel) {
      tunnel.at += seconds;
      const way = through();
      journey = mix(tunnel.from, tunnel.to, ease((way - 0.35) / 0.3));
      if (way > 0.5 && trip !== next) {
        trip = next;
        arrival = 0;
        // Nobody sees the finger start: it is still dark.
        wrote = tunnel.lasts * -0.36;
        fogged = 1;
        fogUp();
      }
      if (way >= 1) tunnel = undefined;
    }
    const stops = stopping();
    if (stops) arrival = Math.min(1, arrival + seconds / STOP);
    const speed = trip.left === 0 ? (1 - arrival) ** 2 : 1;
    gone += seconds * 105 * speed;
    fogged = mix(fogged, stops ? 0 : 1, 1 - Math.exp(-seconds * (stops ? 0.9 : 3)));

    regrown += seconds * FOG_BACK;
    if (regrown > 0.02) {
      fog.globalCompositeOperation = 'source-over';
      fog.fillStyle = `rgb(255 255 255 / ${Math.min(1, regrown)})`;
      fog.fillRect(0, 0, wide, VIEW);
      regrown = 0;
    }
    for (const drop of drops) {
      drop.rest -= seconds;
      if (drop.rest < 0) {
        drop.speed = mix(drop.speed, 14 + drop.size * 22, 1 - Math.exp(-seconds * 3));
        drop.y += drop.speed * seconds;
        drop.x -= (speed * drop.speed * seconds * 0.35) / wide;
        if (Math.random() < seconds * 0.9) drop.rest = Math.random() * 2;
      } else drop.speed *= Math.exp(-seconds * 6);
      if (drop.y > VIEW + 6 || drop.x < -0.02) {
        drop.x = Math.random() * 1.15;
        drop.y = -5;
        drop.rest = Math.random() * 2;
      }
    }
  }

  /** The digits on the glass, and how big and where they are. */
  function written() {
    const digits = [...String(trip.left)].map((d) => lines[Number(d)]);
    const size = Math.min(DIGIT, (wide - 44) / (62 * digits.length));
    return { digits, size, top: 82 - 45 * size, start: (i: number) => wide / 2 + (i - digits.length / 2) * 62 * size };
  }

  /** The number, as far as the finger has come. */
  function write(pen: Pen, thick: number) {
    if (!trip.left || wrote <= 0) return;
    const { digits, size, top, start } = written();
    let ahead = ease(wrote / WRITE) * digits.reduce((sum, d) => sum + d.long, 0);
    pen.lineCap = pen.lineJoin = 'round';
    digits.forEach(({ path, long }, i) => {
      const done = clamp(ahead / long);
      ahead -= long;
      if (!done) return;
      pen.save();
      pen.translate(start(i), top);
      pen.scale(size, size);
      // Thinner in a small number, so an 8 stays open.
      pen.lineWidth = Math.min(thick / size, mix(8, 13, size / DIGIT));
      pen.setLineDash([long * done, long * 2]);
      pen.stroke(path);
      pen.restore();
    });
  }

  /** Water that runs down from what was written. */
  function drip(pen: Pen) {
    if (!trip.left || wrote < WRITE) return;
    const { digits, size, top, start } = written();
    pen.lineCap = 'round';
    pen.lineWidth = 2.6;
    digits.forEach(({ low }, i) => {
      for (let n = i * 2; n < i * 2 + 2; n++) {
        const from = low[Math.floor(chance(n + trip.left! * 7) * low.length)];
        const long = Math.min(1, (wrote - WRITE) / mix(6, 20, chance(n + 3))) * mix(14, 34, chance(n + trip.left!));
        const y = top + from.y * size;
        pen.beginPath();
        pen.moveTo(start(i) + from.x * size, y);
        pen.lineTo(start(i) + from.x * size, y + long);
        pen.stroke();
      }
    });
  }

  function wipe() {
    fog.globalCompositeOperation = 'destination-out';
    fog.strokeStyle = '#000';
    write(fog, FINGER);
    drip(fog);
  }

  /** A finger on the glass, at a place in the panel. Without one it was lifted. */
  function touch(at?: { x: number; y: number }) {
    if (!room) return;
    const { x, y, width, height } = room.window;
    if (!at || at.x < x || at.y < y || at.x > x + width || at.y > y + height) return void (finger = undefined);
    const to = { x: (at.x - x) / scale, y: (at.y - y) / scale };
    const from = finger ?? to;
    fog.globalCompositeOperation = 'destination-out';
    fog.strokeStyle = 'rgb(0 0 0 / 0.85)';
    fog.lineCap = 'round';
    fog.lineWidth = 19;
    fog.beginPath();
    fog.moveTo(from.x, from.y);
    fog.lineTo(to.x + 0.01, to.y);
    fog.stroke();
    finger = to;
  }

  function drawGlass() {
    drawView(view, wide, { time, gone, journey, arrival, tunnel: tunnel && through(), name: trip.name });
    c.drawImage(view.canvas, 0, 0, wide, VIEW);
    if (fogged > 0.01) {
      half.drawImage(view.canvas, 0, 0, half.canvas.width, half.canvas.height);
      small.drawImage(half.canvas, 0, 0, small.canvas.width, small.canvas.height);
      wipe();
      foggy.globalCompositeOperation = 'source-over';
      foggy.clearRect(0, 0, wide, VIEW);
      // Three times, each a little aside, so the big pixels do not show.
      [[-4, -4, 1], [-7, -2, 0.5], [-2, -7, 0.34]].forEach(([x, y, alpha]) => {
        foggy.globalAlpha = alpha;
        foggy.drawImage(small.canvas, x, y, wide + 10, VIEW + 10);
      });
      foggy.globalAlpha = 1;
      const white = journey < 0.6 ? blend([134, 152, 190], [236, 206, 206], journey / 0.6) : blend([236, 206, 206], [236, 244, 246], (journey - 0.6) / 0.4);
      foggy.fillStyle = css(white, mix(0.36, 0.62, journey));
      foggy.fillRect(0, 0, wide, VIEW);
      foggy.globalCompositeOperation = 'destination-in';
      foggy.drawImage(fog.canvas, 0, 0, wide, VIEW);
      c.globalAlpha = fogged;
      c.drawImage(foggy.canvas, 0, 0, wide, VIEW);
      // By day the view is as light as the fog, so the number gets a dark tint.
      ink.clearRect(0, 0, wide, VIEW);
      ink.strokeStyle = '#14264a';
      write(ink, FINGER - 1);
      c.globalAlpha = fogged * mix(0.12, 0.62, ease(journey * 1.7));
      c.drawImage(ink.canvas, 0, 0, wide, VIEW);
      c.globalAlpha = 1;
    }

    const wet = clamp(1 - journey * 1.25);
    if (wet > 0) {
      c.globalAlpha = wet;
      c.lineCap = 'round';
      for (const { x: across, y, size, speed } of drops) {
        const x = across * wide;
        if (speed > 3) {
          c.strokeStyle = 'rgb(220 235 255 / 0.2)';
          c.lineWidth = size * 1.1;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + speed * 0.12, y - speed * 0.4);
          c.stroke();
        }
        const light = c.createLinearGradient(0, y - size * 1.3, 0, y + size * 1.3);
        light.addColorStop(0, 'rgb(30 40 70 / 0.34)');
        light.addColorStop(1, 'rgb(235 243 255 / 0.55)');
        c.fillStyle = light;
        c.beginPath();
        c.moveTo(x, y - size * 1.7);
        c.bezierCurveTo(x + size * 0.5, y - size * 0.9, x + size, y - size * 0.3, x + size, y + size * 0.3);
        c.arc(x, y + size * 0.3, size, 0, Math.PI);
        c.bezierCurveTo(x - size, y - size * 0.3, x - size * 0.5, y - size * 0.9, x, y - size * 1.7);
        c.fill();
      }
      c.globalAlpha = 1;
    }

    const shine = c.createLinearGradient(0, 0, wide, VIEW);
    shine.addColorStop(0, 'rgb(255 255 255 / 0.13)');
    shine.addColorStop(0.28, 'rgb(255 255 255 / 0.02)');
    shine.addColorStop(0.5, 'rgb(255 255 255 / 0.07)');
    shine.addColorStop(0.56, 'rgb(255 255 255 / 0)');
    c.fillStyle = shine;
    c.fillRect(0, 0, wide, VIEW);
  }

  function box(x: number, y: number, width: number, height: number, corners: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, width, height, corners);
    c.fill();
  }

  /** A cup of coffee on the sill, around `x`. */
  function drawMug(x: number, y: number, u: number) {
    c.save();
    c.translate(x, y);
    c.scale(u, u);
    c.fillStyle = 'rgb(0 0 0 / 0.3)';
    c.beginPath();
    c.ellipse(2, 1, 20, 3, 0, 0, TURN);
    c.fill();
    c.strokeStyle = '#e8dfcd';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(17, -15, 7, -1.4, 1.5);
    c.stroke();
    const side = c.createLinearGradient(-16, 0, 16, 0);
    side.addColorStop(0, '#fff7e6');
    side.addColorStop(1, '#cfc2aa');
    c.fillStyle = side;
    c.beginPath();
    c.roundRect(-16, -29, 32, 29, [2, 2, 8, 8]);
    c.fill();
    c.fillStyle = '#f2c25a';
    c.fillRect(-16, -19, 32, 5);
    c.fillStyle = '#5b3524';
    c.beginPath();
    c.ellipse(0, -28.5, 14, 2.6, 0, 0, TURN);
    c.fill();
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 14; j++) {
        const up = j / 14;
        c.fillStyle = `rgb(255 255 255 / ${0.11 * (1 - up) * Math.min(1, up * 5 + 0.3)})`;
        c.beginPath();
        c.arc(i * 7 - 7 + Math.sin(time * 1.5 + up * 5 + i * 2) * 5 * up, -32 - up * 44, 2.4 + up * 5, 0, TURN);
        c.fill();
      }
    }
    c.restore();
  }

  function draw() {
    if (!room) return;
    const { width, height, window: w, unit: u, sharp } = room;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    c.clearRect(0, 0, width, height);

    // By day the sun falls through the window into the train.
    const sun = ease((journey - 0.6) / 0.4) * (tunnel ? 0 : 0.1);
    if (sun > 0) {
      const top = w.y + w.height + 16 * u;
      c.fillStyle = `rgb(255 214 150 / ${sun})`;
      c.beginPath();
      c.moveTo(w.x + w.width * 0.06, top);
      c.lineTo(w.x + w.width * 0.72, top);
      c.lineTo(w.x + w.width * 0.57, height);
      c.lineTo(w.x - w.width * 0.24, height);
      c.fill();
    }

    box(w.x - 9 * u, w.y - 9 * u, w.width + 18 * u, w.height + 18 * u, 22 * u, inside.rim);
    box(w.x - 7 * u, w.y - 7 * u, w.width + 14 * u, w.height + 14 * u, 20 * u, inside.frame);
    c.save();
    c.beginPath();
    c.roundRect(w.x, w.y, w.width, w.height, 14 * u);
    c.clip();
    c.save();
    c.translate(w.x, w.y);
    c.scale(scale, scale);
    drawGlass();
    c.restore();

    const sway = trip.left === 0 ? (1 - arrival) ** 2 : 1;
    for (const side of [1, -1]) {
      c.save();
      c.translate(side > 0 ? w.x : w.x + w.width, w.y);
      c.scale(side * u, w.height / VIEW);
      for (let i = 0; i < 4; i++) {
        const x = i * 7 - 3;
        const move = Math.sin(time * 1.3 + i * 0.7 + side) * 1.3 * sway;
        c.fillStyle = inside.curtains[i % 3];
        c.beginPath();
        c.moveTo(x, -4);
        c.lineTo(x + 8, -4);
        c.quadraticCurveTo(x + 6 - i * 1.4 + move, 92, x + 6 - i * 3.6 + move, VIEW + 4);
        c.lineTo(x - 4 - i * 3 + move, VIEW + 4);
        c.fill();
      }
      c.restore();
    }
    c.restore();

    const sill = w.y + w.height + u;
    box(w.x - 16 * u, sill, w.width + 32 * u, 6 * u, 2 * u, inside.sill);
    c.fillStyle = inside.front;
    c.fillRect(w.x - 13 * u, sill + 6 * u, w.width + 26 * u, 9 * u);
    drawMug(w.x + w.width - 48 * u, sill, u);
  }

  return {
    fit,
    go,
    step,
    draw,
    touch,
    setTheme(theme: Theme) {
      inside = INSIDE[theme];
    },
    /** It moves fast now, so it needs more frames. */
    isBusy: () => !!tunnel || wrote < WRITE || (trip.left === 0 && arrival < 1),
  };
}
