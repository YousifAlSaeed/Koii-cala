import { today } from '../core/dates';
import { platform } from '../core/platform';
import { getPondLook, getProgress } from '../core/progression';
import { getState, subscribe } from '../core/store';
import type { Mount } from '../core/types';
import { createPond } from '../pond/pond';
import { mountBreathe } from './breathe';
import { mountConsistency } from './consistency';
import { mountForest } from './forest';
import { mountGoals } from './goals';
import { mountGood } from './good';
import { mountGreeting } from './greeting';
import { mountHobbies } from './hobbies';
import { mountLibrary } from './library';
import { mountSleep } from './sleep';
import { mountStats } from './stats';
import { mountVision } from './vision';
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
      <div class="home-scroll">
        <div class="home-grid">
          <section class="panel pond-panel" aria-label="Koi pond"></section>
          <section class="panel hobbies-panel" aria-label="Hobbies"></section>
          <section class="panel library-panel" aria-label="Library"></section>
          <div class="side">
            <section class="panel water-panel" aria-label="Water"></section>
            <section class="panel sleep-panel" aria-label="Sleep"></section>
          </div>
          <section class="panel forest-panel" aria-label="Forest"></section>
          <section class="panel breathe-panel" aria-label="Breathe"></section>
          <section class="panel good-panel" aria-label="Good things"></section>
          <section class="panel consistency-panel" aria-label="Consistency"></section>
          <!-- Three equal squares. The last one is still empty. -->
          <div class="trio">
            <section class="panel" aria-label="Goals"></section>
            <section class="panel" aria-label="Vision board"></section>
            <section class="panel"></section>
          </div>
        </div>
      </div>
    </div>`;
  const [pondEl, hobbiesEl, libraryEl, waterEl, sleepEl, forestEl, breatheEl, goodEl, consistencyEl, goalsEl, visionEl] = root.querySelectorAll<HTMLElement>('.panel');

  const look = () => getPondLook(getProgress(getState(), today()));
  const pond = createPond(pondEl, look(), getState().settings.quality);
  const forest = mountForest(forestEl);
  // The open library covers both ponds, and a paper dims them, so they can rest.
  const covers = new Set<string>();
  const run = () => {
    pond.setRunning(visible && !covers.size);
    forest.setRunning(visible && !covers.size);
  };
  const cover = (by: string) => (open: boolean) => {
    if (open) covers.add(by);
    else covers.delete(by);
    run();
  };
  run();
  onVisible = run;

  const off = [
    mountGreeting(pondEl),
    mountStats(pondEl),
    mountHobbies(hobbiesEl),
    mountWater(waterEl),
    mountSleep(sleepEl),
    mountBreathe(breatheEl),
    mountLibrary(libraryEl, cover('library')),
    mountGood(goodEl, cover('paper')),
    mountConsistency(consistencyEl),
    mountGoals(goalsEl),
    mountVision(visionEl, cover('picture')),
    subscribe((s) => {
      pond.setLook(look());
      pond.setQuality(s.settings.quality);
    }),
  ];
  return () => {
    onVisible = undefined;
    pond.destroy();
    forest.destroy();
    off.forEach((fn) => fn());
    root.replaceChildren();
  };
};
