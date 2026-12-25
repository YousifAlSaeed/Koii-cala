import { today } from '../core/dates';
import { platform } from '../core/platform';
import { getPondLook, getProgress } from '../core/progression';
import { getState, subscribe } from '../core/store';
import type { Mount } from '../core/types';
import { createPond } from '../pond/pond';
import { mountGreeting } from './greeting';
import { mountHobbies } from './hobbies';
import { mountLibrary } from './library';
import { mountStats } from './stats';
import { mountWater } from './water';

let visible = true;
let onVisible: ((v: boolean) => void) | undefined;
platform.onVisibility((v) => {
  visible = v;
  onVisible?.(v);
});

export const mountHome: Mount = (root) => {
  root.innerHTML = `
    <div class="home">
      <section class="panel pond-panel" aria-label="Koi pond"></section>
      <section class="panel hobbies-panel" aria-label="Hobbies"></section>
      <section class="panel library-panel" aria-label="Library"></section>
      <section class="panel water-panel" aria-label="Water"></section>
    </div>`;
  const [pondEl, hobbiesEl, libraryEl, waterEl] = root.querySelectorAll<HTMLElement>('.panel');

  const look = () => getPondLook(getProgress(getState(), today()));
  const pond = createPond(pondEl, look(), getState().settings.quality);
  // The open library covers the pond, so it can rest.
  let covered = false;
  const run = () => pond.setRunning(visible && !covered);
  run();
  onVisible = run;

  const off = [
    mountGreeting(pondEl),
    mountStats(pondEl),
    mountHobbies(hobbiesEl),
    mountWater(waterEl),
    mountLibrary(libraryEl, (open) => {
      covered = open;
      run();
    }),
    subscribe((s) => {
      pond.setLook(look());
      pond.setQuality(s.settings.quality);
    }),
  ];
  return () => {
    onVisible = undefined;
    pond.destroy();
    off.forEach((fn) => fn());
    root.replaceChildren();
  };
};
