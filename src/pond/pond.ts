import type { PondLook, PondQuality } from '../core/types';

export interface PondHandle {
  setLook(look: PondLook): void;
  setQuality(q: PondQuality): void;
  /** false must stop the frame loop completely (zero GPU work). */
  setRunning(on: boolean): void;
  destroy(): void;
}

// POND agent: implement.
export function createPond(host: HTMLElement, _look: PondLook, _quality: PondQuality): PondHandle {
  host.textContent = 'Pond';
  return { setLook() {}, setQuality() {}, setRunning() {}, destroy() { host.textContent = ''; } };
}
