import { today } from '../core/dates';
import { getProgress, nextLevelAdds } from '../core/progression';
import { getState, subscribe } from '../core/store';

const icon = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Streak and level, as two small pills in the corner of the pond. Pointing at one tells more. */
export function mountStats(host: HTMLElement): () => void {
  const root = document.createElement('div');
  root.className = 'stats';
  root.innerHTML = `
    <div class="stat" tabindex="0" role="group" aria-label="Streak">
      ${icon('<path d="M12 3c.6 3.400 5.500 5.400 5.500 10.500a5.500 5.500 0 0 1-11 0c0-2.200 1-3.700 2.300-5 .2 1.700.9 2.600 1.900 3C10.300 8.500 10.500 5.500 12 3Z"/>')}
      <span><b class="stat-days"></b><i class="stat-word"></i></span>
      <p class="stat-tip"></p>
    </div>
    <div class="stat stat-xp" tabindex="0" role="progressbar" aria-label="Level" aria-valuemin="0">
      <span class="stat-fill"></span>
      ${icon('<path d="M13 3 5.500 13.500H11L10 21l8-11h-5.500L13 3Z"/>')}
      <span><i class="stat-word">Level </i><b class="stat-level"></b></span>
      <span class="stat-left"></span>
      <p class="stat-tip"></p>
    </div>`;
  host.append(root);

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const xp = $('.stat-xp');
  const [streakTip, levelTip] = root.querySelectorAll<HTMLElement>('.stat-tip');

  function render() {
    const p = getProgress(getState(), today());
    const left = p.levelSize - p.levelXp;
    $('.stat-days').textContent = String(p.streak);
    $('.stat-days + .stat-word').textContent = p.streak === 1 ? ' day' : ' days';
    streakTip.textContent =
      p.multiplier > 1
        ? `Your streak earns ${Number(p.multiplier.toFixed(1))}x XP today`
        : 'Do a hobby every day to earn up to double XP';

    $('.stat-level').textContent = String(p.level);
    $('.stat-left').textContent = `${left} XP left`;
    $('.stat-fill').style.setProperty('--xp', `${(p.levelXp / p.levelSize) * 100}%`);
    xp.setAttribute('aria-valuemax', String(p.levelSize));
    xp.setAttribute('aria-valuenow', String(p.levelXp));
    xp.setAttribute('aria-valuetext', `Level ${p.level}, ${left} XP left`);
    const adds = nextLevelAdds(p.level);
    levelTip.textContent = `${p.levelXp} of ${p.levelSize} XP. ` + (adds ? `Level ${p.level + 1} brings ${adds}` : 'Your pond is in full bloom');
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    root.remove();
  };
}
