import { today } from '../core/dates';
import { platform } from '../core/platform';
import { getPondLook, getProgress } from '../core/progression';
import { getState, subscribe } from '../core/store';
import type { Mount } from '../core/types';
import { createPond } from '../pond/pond';
import { mountHobbies } from './hobbies';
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
      <section class="panel water-panel" aria-label="Water"></section>
    </div>`;
  const [pondEl, hobbiesEl, waterEl] = root.querySelectorAll<HTMLElement>('.panel');

  const look = () => getPondLook(getProgress(getState(), today()));
  const pond = createPond(pondEl, look(), getState().settings.quality);
  pond.setRunning(visible);
  onVisible = (v) => pond.setRunning(v);

  const off = [
    mountStats(pondEl),
    mountHobbies(hobbiesEl),
    mountWater(waterEl),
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
