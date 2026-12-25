/**
 * All pond lighting comes from here: clock hour in, light out.
 * A future customization update only has to supply its own `Daylight`.
 */
export type RGB = [number, number, number];

export interface Daylight {
  /** Unit vector towards the sun or moon. x right, y towards the top of the panel, z up. */
  lightDir: RGB;
  /** Direct light, linear RGB. */
  key: RGB;
  /** Sky fill light, linear RGB. */
  ambient: RGB;
  /** Colour the water surface mirrors, linear RGB. */
  sky: RGB;
  /** Warm garden lantern just outside the pond, linear RGB. Zero by day. */
  glow: RGB;
  /** Where the sun or moon mirrors in the surface, as a surface slope. */
  disc: [number, number];
  /** 1 while the mirrored disc is the moon. */
  moon: number;
  /** 0 = full day, 1 = full night. */
  night: number;
}

/** Hours on the clock. */
export const SUNRISE = 5.7;
export const SUNSET = 19.3;

/** Add ?hour=8 to the preview's address to see another time of day. */
const devHour = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search).get('hour') : null;

export function clockHour(): number {
  if (devHour) return Number(devHour);
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
}

interface Stop { hour: number; key: RGB; ambient: RGB; sky: RGB; glow: number; night: number }

const NIGHT = {
  key: [0.34, 0.47, 0.78] as RGB,
  ambient: [0.075, 0.125, 0.235] as RGB,
  sky: [0.035, 0.065, 0.14] as RGB,
  glow: 1,
  night: 1,
};

const STOPS: Stop[] = [
  { hour: 0, ...NIGHT },
  { hour: 4.4, ...NIGHT },
  { hour: 5.7, key: [0.9, 0.5, 0.42], ambient: [0.25, 0.27, 0.39], sky: [0.55, 0.42, 0.48], glow: 0.35, night: 0.45 },
  { hour: 7.2, key: [1.75, 1.2, 0.8], ambient: [0.42, 0.46, 0.54], sky: [0.82, 0.72, 0.66], glow: 0, night: 0 },
  { hour: 9.5, key: [1.95, 1.78, 1.5], ambient: [0.5, 0.57, 0.64], sky: [0.68, 0.82, 0.95], glow: 0, night: 0 },
  { hour: 15, key: [2, 1.86, 1.6], ambient: [0.5, 0.57, 0.64], sky: [0.66, 0.82, 0.97], glow: 0, night: 0 },
  { hour: 17.4, key: [2, 1.3, 0.72], ambient: [0.46, 0.43, 0.46], sky: [0.95, 0.72, 0.52], glow: 0, night: 0 },
  { hour: 18.7, key: [1.7, 0.72, 0.32], ambient: [0.36, 0.29, 0.36], sky: [1.05, 0.5, 0.32], glow: 0.3, night: 0.3 },
  { hour: 19.7, key: [0.6, 0.4, 0.5], ambient: [0.17, 0.18, 0.31], sky: [0.34, 0.2, 0.32], glow: 0.8, night: 0.72 },
  { hour: 21, ...NIGHT },
  { hour: 24, ...NIGHT },
];

const LANTERN: RGB = [1, 0.46, 0.15];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** @param hour local time, 0-24 with fractions (21.5 = 21:30). */
export function daylight(hour: number): Daylight {
  const h = ((hour % 24) + 24) % 24;
  let i = 1;
  while (STOPS[i].hour < h) i++;
  const a = STOPS[i - 1];
  const b = STOPS[i];
  const t = smooth(a.hour, b.hour, h);

  const sunUp = h > SUNRISE && h < SUNSET;
  // Progress of whichever body is up, across the sky from 0 to 1.
  const arc = sunUp
    ? (h - SUNRISE) / (SUNSET - SUNRISE)
    : (((h - SUNSET + 24) % 24) / (24 - SUNSET + SUNRISE));
  const x = -Math.cos(arc * Math.PI) * 0.8;
  const z = 0.55 + 0.45 * Math.sin(arc * Math.PI);
  const y = 0.38;

  // At the handover direct light dips to zero and the light passes overhead. Shadows also dim the
  // sky light, so they would jump if the direction switched sides.
  const handover = Math.min(1, Math.abs(h - SUNRISE) / 0.7, Math.abs(h - SUNSET) / 0.7);
  const key = mix(a.key, b.key, t).map((c) => c * handover) as RGB;
  const tilt = x * handover;
  const len = Math.hypot(tilt, y, z);
  const glow = lerp(a.glow, b.glow, t);

  return {
    lightDir: [tilt / len, y / len, z / len],
    key,
    ambient: mix(a.ambient, b.ambient, t),
    sky: mix(a.sky, b.sky, t),
    glow: [LANTERN[0] * glow, LANTERN[1] * glow, LANTERN[2] * glow],
    // The sun stays outside the frame and only sparkles on ripples; the moon hangs in the water.
    disc: sunUp ? [x * 0.7, 0.52] : [lerp(-0.34, 0.3, arc), 0.02 + 0.05 * Math.sin(arc * Math.PI)],
    moon: sunUp ? 0 : handover,
    night: lerp(a.night, b.night, t),
  };
}
