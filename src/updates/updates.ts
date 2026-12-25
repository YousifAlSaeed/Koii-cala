import { version } from '../../package.json';
import { platform } from '../core/platform';
import { flush } from '../core/store';
import NOTES from './notes.json';

const SEEN = 'seen-version';

let card: HTMLElement | undefined;
let busy = false;

const list = (notes: string[]) => {
  const ul = document.createElement('ul');
  for (const note of notes) {
    const li = document.createElement('li');
    li.textContent = note;
    ul.append(li);
  }
  return ul;
};

/** The small window that tells what is new, and finds and installs updates. */
function build(): HTMLElement {
  const el = document.createElement('section');
  el.className = 'updates';
  el.popover = 'auto';
  el.setAttribute('aria-labelledby', 'updates-title');
  el.innerHTML = `
    <h2 id="updates-title" tabindex="-1"></h2>
    <p class="updates-version"></p>
    <div class="updates-notes"></div>
    <progress max="100" value="0" hidden aria-label="Download"></progress>
    <p class="updates-status" role="status"></p>
    <div class="updates-actions"><button class="btn" data-do="close">Close</button><button class="btn btn-main" data-do="main" data-check></button></div>`;
  document.body.append(el);

  const $ = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const title = $('h2');
  const about = $('.updates-version');
  const notes = $('.updates-notes');
  const bar = $<HTMLProgressElement>('progress');
  const status = $('.updates-status');
  const main = $<HTMLButtonElement>('[data-do="main"]');
  let ready = false;

  title.textContent = "What's new";
  about.textContent = `Koi Calendar ${version}`;
  notes.append(list((NOTES as Record<string, string[]>)[version] ?? []));
  main.textContent = 'Check for updates';

  async function check() {
    status.textContent = 'Checking…';
    try {
      const update = await platform.checkUpdate();
      if (!update) {
        status.textContent = 'You have the newest version.';
        return;
      }
      ready = true;
      delete main.dataset.check;
      title.textContent = `Version ${update.version} is ready`;
      about.textContent = `You have ${version}.`;
      notes.replaceChildren(list(update.notes.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean)));
      main.textContent = 'Update now';
      status.textContent = 'The app restarts when it is done. Your hobbies, water and events stay.';
    } catch (err) {
      console.error('Update check', err);
      status.textContent = "Couldn't reach GitHub. Check your internet connection and try again.";
    }
  }

  async function install() {
    bar.hidden = false;
    bar.value = 0;
    status.textContent = 'Downloading…';
    try {
      await flush();
      await platform.installUpdate((percent) => {
        bar.value = percent;
        status.textContent = percent < 100 ? `Downloading… ${percent}%` : 'Installing…';
      });
      status.textContent = 'Restarting…';
    } catch (err) {
      console.error('Update', err);
      bar.hidden = true;
      status.textContent = "The update couldn't be installed, and nothing was changed. Try again, or download it from the GitHub releases page.";
    }
  }

  el.addEventListener('click', async (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-do]')?.dataset.do;
    if (act === 'close') el.hidePopover();
    if (act !== 'main' || busy) return;
    busy = true;
    main.disabled = true;
    await (ready ? install() : check());
    main.disabled = false;
    busy = false;
  });
  return el;
}

/** With `check`, looks for a newer version right away. */
export function openUpdates(check = false): void {
  card ??= build();
  if (!card.matches(':popover-open')) card.showPopover();
  card.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
  if (check) card.querySelector<HTMLElement>('[data-check]')?.click();
}

/** Once after installing a new version. */
export function announceVersion(): void {
  if (localStorage.getItem(SEEN) === version) return;
  localStorage.setItem(SEEN, version);
  openUpdates();
}
