import { BREATH, BREATHE_MINUTES, breathAt, clockText } from '../core/breathe';
import type { Mount } from '../core/types';
import { stars } from './stars';

const PETALS = 8;

/** A breathing exercise: a flower that opens while you breathe in and closes while you breathe out. */
export const mountBreathe: Mount = (root) => {
  root.innerHTML = `
    <div class="breathe">
      ${stars(34, 77)}
      <header class="breathe-head"><h2>Breathe</h2><span class="breathe-side"></span></header>
      <button type="button" class="breathe-go">
        <span class="breathe-flower" aria-hidden="true">${Array.from({ length: PETALS }, (_, i) => `<i style="--turn:${(i * 360) / PETALS}deg"></i>`).join('')}</span>
        <span class="breathe-says"><b aria-live="polite"></b><span class="breathe-count" aria-hidden="true"></span></span>
      </button>
      <div class="breathe-minutes" role="group" aria-label="How long">
        ${BREATHE_MINUTES.map((m) => `<button type="button" data-minutes="${m}" aria-label="${m} ${m === 1 ? 'minute' : 'minutes'}">${m} min</button>`).join('')}
      </div>
    </div>`;

  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const go = $<HTMLElement>('.breathe-go');
  const flower = $<HTMLElement>('.breathe-flower');
  const says = $('.breathe-says b');

  let minutes: number = BREATHE_MINUTES[0];
  /** When the session began, or null while there is none. */
  let began: number | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let step = -1;

  // Written only when it changes, so a screen reader says each step once.
  const write = (el: Element, text: string) => {
    if (el.textContent !== text) el.textContent = text;
  };

  function rest(word: string) {
    clearInterval(timer);
    began = null;
    step = -1;
    flower.dataset.step = 'rest';
    flower.style.setProperty('--takes', '1.2s');
    write(says, word);
    write($('.breathe-count'), '');
    write($('.breathe-side'), minutes === 1 ? 'A minute is enough' : `${minutes} minutes`);
    go.title = '';
    for (const pill of root.querySelectorAll<HTMLElement>('[data-minutes]')) pill.setAttribute('aria-pressed', String(Number(pill.dataset.minutes) === minutes));
  }

  function tick() {
    const seconds = (performance.now() - began!) / 1000;
    if (seconds >= minutes * 60) return rest('Well done');
    const now = breathAt(seconds);
    if (now.step !== step) {
      step = now.step;
      flower.style.setProperty('--takes', `${BREATH[step].seconds}s`);
      flower.dataset.step = step === 0 ? 'in' : 'out';
      write(says, BREATH[step].says);
    }
    write($('.breathe-count'), String(now.left));
    write($('.breathe-side'), `${clockText(Math.ceil(minutes * 60 - seconds))} left`);
  }

  go.addEventListener('click', () => {
    if (began !== null) return rest('Begin');
    began = performance.now();
    go.title = 'Stop';
    timer = setInterval(tick, 100);
    tick();
  });
  $('.breathe-minutes').addEventListener('click', (e) => {
    const pill = (e.target as Element).closest<HTMLElement>('[data-minutes]');
    if (!pill) return;
    minutes = Number(pill.dataset.minutes);
    rest('Begin');
  });

  rest('Begin');
  return () => {
    clearInterval(timer);
    root.replaceChildren();
  };
};
