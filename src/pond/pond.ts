import type { PondLook, PondQuality } from '../core/types';
import { clockHour, daylight, type Daylight } from './daylight';
import { Garden, MAX_LOTUS, MAX_PADS, MAX_PETALS } from './garden';
import { clamp, ease } from './random';
import { PondRenderer } from './renderer';
import { School, SPINE, type PointerState } from './school';

export interface PondHandle {
  setLook(look: PondLook): void;
  setQuality(q: PondQuality): void;
  /** false must stop the frame loop completely (zero GPU work). */
  setRunning(on: boolean): void;
  destroy(): void;
}

/** Also for the train. */
export const FPS: Record<PondQuality, number> = { eco: 20, balanced: 30, high: 60 };
export const IDLE_FPS: Record<PondQuality, number> = { eco: 15, balanced: 20, high: 30 };
export const IDLE_AFTER = 4; // seconds without pointer movement
const DAYLIGHT_EVERY = 5; // seconds

export function createPond(host: HTMLElement, look: PondLook, quality: PondQuality): PondHandle {
  const canvas = document.createElement('canvas');
  canvas.className = 'pond-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.classList.add('pond-host');
  host.append(canvas);

  const padLayer = document.createElement('div');
  padLayer.className = 'pad-layer';
  padLayer.setAttribute('aria-hidden', 'true'); // until pads do something
  host.append(padLayer);

  const garden = new Garden();
  const school = new School();
  const shown: PondLook = { ...look }; // eased towards `look`
  const pointer: PointerState = { x: 0, y: 0, speed: 0, restFor: 99, inside: false };
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  let renderer: PondRenderer | undefined;
  let sky: Daylight = daylight(clockHour());
  let skyAge = 0;
  let running = false;
  let timer = 0;
  let raf = 0;
  let last = 0;
  let due = 0; // when the next frame may be drawn
  let time = 0;
  let insectIn = 3;
  let bedTimer = 0;
  let calm = 1;

  function start() {
    try {
      renderer = new PondRenderer(canvas);
    } catch (err) {
      console.warn('Pond: showing the still version.', err);
      host.classList.add('pond-still');
      return;
    }
    host.classList.remove('pond-still'); // an earlier attempt may have failed
    fit();
    renderer.bakeBed();
  }

  /** Every pad is a real button over the drawing. Clicks bubble as 'padclick', ready for a later feature. */
  function placeButtons() {
    // On Linux the page starts in a hidden window with no size, so there are no pads until the first fit().
    if (!renderer || !garden.pads.length) return;
    while (padLayer.children.length > garden.padCount) padLayer.lastChild!.remove();
    while (padLayer.children.length < garden.padCount) {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      padLayer.append(button);
    }
    ([...padLayer.children] as HTMLElement[]).forEach((button, i) => {
      const [x, y] = garden.spot(i);
      button.style.left = `${(x / renderer!.worldW) * 100}%`;
      button.style.top = `${(1 - y / renderer!.worldH) * 100}%`;
      button.style.width = `${((garden.pads[i].radius * 1.8) / renderer!.worldW) * 100}%`;
    });
  }

  function onPad(e: MouseEvent) {
    const index = [...padLayer.children].indexOf(e.target as Element);
    if (index >= 0) host.dispatchEvent(new CustomEvent('padclick', { detail: { index }, bubbles: true }));
  }

  function fit() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!renderer || w < 2 || h < 2) return;
    if (!renderer.resize(w, h, quality)) return;
    garden.layout(renderer.worldW, renderer.worldH);
    school.resize(renderer.worldW, renderer.worldH);
    placeButtons();
    clearTimeout(bedTimer);
    bedTimer = window.setTimeout(() => {
      renderer?.bakeBed();
      if (!running) draw(0);
    }, 200);
    // Resizing blanks the canvas, so repaint in the same frame.
    draw(0);
  }

  function applyCounts() {
    garden.counts.pads = clamp(Math.round(look.lilyPads), 0, MAX_PADS);
    garden.counts.lotus = clamp(Math.round(look.lotus), 0, Math.min(MAX_LOTUS, garden.counts.pads));
    garden.counts.petals = Math.round((0.55 + 0.45 * clamp(look.petals, 0, 1)) * MAX_PETALS);
    school.setCount(look.koi);
    placeButtons();
  }

  function applyMotion() {
    calm = motion.matches ? 0.45 : 1;
    school.calm = calm;
  }

  function draw(dt: number) {
    renderer?.draw(dt, time, calm, shown, sky, school, garden);
  }

  function step(now: number) {
    if (now < due - 2) {
      // Faster displays call back too early for our cap.
      raf = requestAnimationFrame(step);
      return;
    }
    const dt = clamp((now - last) / 1000, 0, 0.1);
    last = now;
    time += dt * (0.5 + 0.5 * calm);
    if ((skyAge += dt) > DAYLIGHT_EVERY) {
      skyAge = 0;
      sky = daylight(clockHour());
    }
    shown.clarity += (clamp(look.clarity, 0, 1) - shown.clarity) * ease(0.5, dt);
    shown.fireflies = look.fireflies;

    pointer.restFor += dt;
    pointer.speed *= Math.exp(-6 * dt);
    school.update(dt * (0.4 + 0.6 * calm), pointer);
    garden.update(dt, time);
    livingRipples(dt);
    draw(dt);
    schedule();
  }

  /** Koi near the surface leave a faint wake, and now and then an insect lands. */
  function livingRipples(dt: number) {
    if (!renderer) return;
    for (const k of school.koi) {
      if (k.depth > 0.42 || k.speed < k.length * 0.3) continue;
      const tail = (SPINE - 3) * 2;
      const force = (0.42 - k.depth) * k.speed * Math.sin(k.phase) * 0.0017 * calm;
      renderer.disturb(k.spine[tail], k.spine[tail + 1], k.spine[tail + 2], k.spine[tail + 3], 0.022, force * dt * 30);
    }
    if (splash.age < 0.267) {
      const bob = Math.cos(splash.age * 11.8);
      renderer.disturb(splash.x, splash.y, splash.x, splash.y, 0.026, 0.062 * bob * calm * Math.max(dt, 0.016));
      splash.age += dt;
    }
    if ((insectIn -= dt) < 0) {
      insectIn = 10 + Math.random() * 15;
      const x = Math.random() * renderer.worldW;
      const y = Math.random() * renderer.worldH;
      renderer.disturb(x, y, x, y, 0.014, 0.0026);
    }
  }

  function schedule() {
    if (!running) return;
    const fps = (pointer.restFor > IDLE_AFTER ? IDLE_FPS : FPS)[quality] * (motion.matches ? 0.67 : 1);
    const interval = 1000 / fps;
    due = Math.max(due + interval, last + interval / 2);
    // Sleep through the frames we skip, then line up with the display.
    const wait = due - performance.now() - 8;
    if (wait < 4) raf = requestAnimationFrame(step);
    else timer = window.setTimeout(() => (raf = requestAnimationFrame(step)), wait);
  }

  function halt() {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
  }

  // ------------------------------------------------------------ pointer

  function toWorld(e: PointerEvent, out: { x: number; y: number }) {
    const r = canvas.getBoundingClientRect();
    out.x = ((e.clientX - r.left) / r.width) * renderer!.worldW;
    out.y = (1 - (e.clientY - r.top) / r.height) * renderer!.worldH;
  }
  const at = { x: 0, y: 0 };
  let movedAt = 0;
  /** Where the last piece of the mouse trail ended. */
  const trail = { x: 0, y: 0 };
  /** A click bobs the water once, so a few soft rings spread. */
  const splash = { x: 0, y: 0, age: 9 };

  function onMove(e: PointerEvent) {
    if (!renderer || !running) return;
    toWorld(e, at);
    const secs = clamp((e.timeStamp - movedAt) / 1000, 0.004, 0.1);
    movedAt = e.timeStamp;
    if (pointer.inside) {
      const dx = at.x - pointer.x;
      const dy = at.y - pointer.y;
      const dist = Math.hypot(dx, dy);
      const speed = dist / secs;
      pointer.speed += (speed - pointer.speed) * 0.4;
      // One soft line along the path, like a fingertip. A negative radius marks a trail for RIPPLE_FS.
      if (Math.hypot(at.x - trail.x, at.y - trail.y) > 0.035) {
        renderer.disturb(trail.x, trail.y, at.x, at.y, -0.026, 0.00195 * clamp(0.5 + speed * 0.35, 0, 1) * calm);
        trail.x = at.x;
        trail.y = at.y;
      }
      garden.push(at.x, at.y, dx / secs, dy / secs);
    } else {
      trail.x = at.x;
      trail.y = at.y;
    }
    pointer.x = at.x;
    pointer.y = at.y;
    pointer.inside = true;
    if (pointer.restFor > IDLE_AFTER) {
      // Wake from the idle rate at once so the first touch feels immediate.
      halt();
      due = 0;
      raf = requestAnimationFrame(step);
    }
    pointer.restFor = 0;
  }

  function onDown(e: PointerEvent) {
    if (!renderer || !running) return;
    toWorld(e, at);
    splash.x = at.x;
    splash.y = at.y;
    splash.age = 0;
    school.startle(at.x, at.y, 1);
    pointer.restFor = 0;
  }

  function onLeave() {
    pointer.inside = false;
    pointer.speed = 0;
  }

  // ------------------------------------------------------------ lifecycle

  function onLost(e: Event) {
    e.preventDefault();
    halt();
    renderer = undefined;
  }
  function onRestored() {
    start();
    if (running) schedule();
  }

  padLayer.addEventListener('click', onPad);
  canvas.addEventListener('pointermove', onMove, { passive: true });
  canvas.addEventListener('pointerdown', onDown, { passive: true });
  canvas.addEventListener('pointerleave', onLeave, { passive: true });
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  motion.addEventListener('change', applyMotion);

  applyMotion();
  start();
  applyCounts();
  garden.settle();
  let scale: MediaQueryList | undefined;
  const observer = new ResizeObserver(() => {
    const unbaked = !garden.pads.length;
    fit();
    if (unbaked && garden.pads.length) {
      garden.settle();
      renderer?.bakeBed();
    }
  });
  try {
    // Device pixels, so moving to a screen with another scale also counts as a resize.
    observer.observe(host, { box: 'device-pixel-content-box' });
  } catch {
    observer.observe(host); // WebKit, on macOS and Linux, does not know that box
    watchScale();
  }
  function watchScale() {
    scale?.removeEventListener('change', watchScale);
    if (scale) fit();
    scale = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    scale.addEventListener('change', watchScale);
  }

  return {
    setLook(next) {
      look = { ...next };
      applyCounts();
    },
    setQuality(q) {
      if (q === quality) return;
      quality = q;
      fit();
    },
    setRunning(on) {
      if (on === running) return;
      running = on;
      halt();
      if (on && renderer) {
        last = performance.now();
        skyAge = DAYLIGHT_EVERY;
        raf = requestAnimationFrame(step);
      }
    },
    destroy() {
      running = false;
      halt();
      clearTimeout(bedTimer);
      observer.disconnect();
      scale?.removeEventListener('change', watchScale);
      motion.removeEventListener('change', applyMotion);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      renderer?.destroy();
      renderer = undefined;
      canvas.remove();
      padLayer.remove();
      host.classList.remove('pond-host', 'pond-still');
    },
  };
}
