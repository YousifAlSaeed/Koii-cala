import '@fontsource/shippori-mincho/latin-500.css';
import '@fontsource/shippori-mincho/latin-700.css';
import '@fontsource/instrument-serif/latin-400.css';
import './styles/tokens.css';
import './styles/shell.css';
import './styles/pond.css';
import './styles/home.css';
import './styles/forest.css';
import './styles/sleep.css';
import './styles/breathe.css';
import './styles/good.css';
import './styles/consistency.css';
import './styles/goals.css';
import './styles/vision.css';
import './styles/train.css';
import './styles/library.css';
import './styles/calendar.css';
import './styles/settings.css';
import './styles/updates.css';
import './styles/light.css';
import { mountCalendar } from './calendar/calendar';
import { os, platform } from './core/platform';
import { untilTomorrow } from './core/dates';
import { checkReminders } from './core/reminders';
import { checkDayRollover, getState, loadState, subscribe, updateSettings } from './core/store';
import type { Mount, Theme } from './core/types';
import { keepYears } from './home/good-pdf';
import { mountHome } from './home/home';
import { mountSettings } from './settings/settings';
import { announceVersion, openUpdates } from './updates/updates';

type ViewId = 'home' | 'calendar' | 'settings';

const views: Record<ViewId, { label: string; icon: string; mount: Mount }> = {
  home: {
    label: 'Pond',
    mount: (root) => mountHome(root, () => show('calendar')),
    icon: '<path d="M3 12c3-5 8-6 12-3l5-4c-1 3-1 5 0 8l-5-2c-4 5-9 4-12 1Z"/><circle cx="7.6" cy="11.2" r=".6" fill="currentColor"/>',
  },
  calendar: {
    label: 'Calendar',
    mount: mountCalendar,
    icon: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  },
  settings: {
    label: 'Settings',
    mount: mountSettings,
    icon: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  },
};

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const app = document.getElementById('app')!;
let unmount: (() => void) | undefined;
let current: ViewId | undefined;

function show(id: ViewId) {
  if (id === current) return;
  unmount?.();
  current = id;
  unmount = views[id].mount(app.querySelector<HTMLElement>('main')!);
  for (const b of app.querySelectorAll<HTMLButtonElement>('nav button')) {
    if (b.dataset.view === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

const updatesButton = `<button data-act="updates">${svg('<path d="M12 4v10.5M7.8 10.5l4.2 4.2 4.2-4.2M5 19.5h14"/>')}<span>Updates</span></button>`;

// Some Linux desktops have no tray.
const HIDE = { mac: 'Hide to menu bar', windows: 'Hide to tray', linux: 'Hide' }[os];

function renderShell() {
  app.innerHTML = `
    <header class="titlebar" data-tauri-drag-region>
      <span class="titlebar-name" data-tauri-drag-region>Koi Calendar</span>
      <div class="titlebar-controls">
        <button data-act="compact"></button>
        <button data-act="min" aria-label="Minimize" title="Minimize">${svg('<path d="M6 12h12"/>')}</button>
        <button data-act="max" aria-label="Maximize" title="Maximize">${svg('<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>')}</button>
        <button data-act="close" aria-label="${HIDE}" title="${HIDE}">${svg('<path d="m7 7 10 10M17 7 7 17"/>')}</button>
      </div>
    </header>
    <nav aria-label="Main">
      ${(Object.keys(views) as ViewId[])
        .map((id) => `<button data-view="${id}">${svg(views[id].icon)}<span>${views[id].label}</span></button>`)
        .join('')
        .replace('<button data-view="settings">', (settings) => `${updatesButton}${settings}`)}
    </nav>
    <main></main>`;

  app.querySelector('nav')!.addEventListener('click', (e) => {
    const id = (e.target as Element).closest<HTMLElement>('[data-view]')?.dataset.view;
    if (id) show(id as ViewId);
    if ((e.target as Element).closest('[data-act="updates"]')) openUpdates();
  });
  app.querySelector('.titlebar-controls')!.addEventListener('click', (e) => {
    const act = (e.target as Element).closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act === 'min') platform.minimize();
    if (act === 'max') platform.toggleMaximize();
    if (act === 'close') platform.close();
    if (act === 'compact') updateSettings({ compact: !getState().settings.compact });
  });
}

// Linux would maximize the widget for a moment. Tauri listens on the page, so this comes first.
if (os === 'linux') {
  addEventListener(
    'mousedown',
    (e) => {
      if (e.detail > 1 && getState().settings.compact && (e.target as Element).closest('.titlebar')) e.stopImmediatePropagation();
    },
    true,
  );
}

/** On from the first launch; after that, whatever the user chose here or in the system. */
async function initAutostart() {
  if (!platform.isDesktop || import.meta.env.DEV) return;
  const first = !localStorage.getItem('autostart-set');
  // Enabling again refreshes the path, in case the app was updated or moved.
  if (first || (await platform.getAutostart())) await platform.setAutostart(true);
  localStorage.setItem('autostart-set', '1');
}

let shownTheme: Theme | undefined;
function applyTheme() {
  const { theme } = getState().settings;
  if (theme === shownTheme) return;
  shownTheme = theme;
  document.documentElement.classList.toggle('light', theme === 'light');
  platform.setTheme(theme).catch((err) => console.error('Could not color the window', err)); // the page itself has its colors
}

let applied = '';
function applyWindowSettings() {
  const { windowLayer, compact } = getState().settings;
  const key = `${windowLayer}/${compact}`;
  if (key === applied) return;
  applied = key;
  document.documentElement.classList.toggle('compact', compact);
  const label = compact ? 'Back to full window' : 'Shrink to widget';
  const btn = app.querySelector<HTMLButtonElement>('[data-act="compact"]')!;
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.innerHTML = svg(
    compact ? '<path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6"/>' : '<path d="M19 10h-5V5M14 10l5-5M5 14h5v5M10 14l-5 5"/>',
  );
  if (compact) show('home');
  void platform.applyWindow(windowLayer, compact);
}

const TICK = 30_000;
let midnight: ReturnType<typeof setTimeout> | undefined;
function tick() {
  checkDayRollover();
  // On the stroke of midnight, not up to half a minute later. Never set far ahead, since a sleeping computer stops the wait.
  clearTimeout(midnight);
  const left = untilTomorrow();
  if (left <= TICK) midnight = setTimeout(tick, left);
  checkReminders(new Date());
  void keepYears();
}

async function start() {
  const hyprland = await platform.onHyprland().catch(() => false);
  document.documentElement.classList.toggle('no-bar', hyprland);
  try {
    await loadState();
  } catch (err) {
    console.error('Could not read saved data', err);
    renderShell(); // keeps the title bar, so the window can still be moved and closed
    app.querySelector('nav')!.remove();
    app.querySelector('[data-act="compact"]')!.remove();
    app.querySelector('main')!.innerHTML = `<p class="load-error" role="alert">Your saved data couldn't be read. It has been left untouched, and nothing will be saved until it can be read. Restart the app to try again.</p>`;
    return;
  }
  // The widget's way back to the full window is in the title bar.
  if (hyprland && getState().settings.compact) updateSettings({ compact: false });
  applyTheme();
  subscribe(applyTheme);
  renderShell();
  show('home');
  applyWindowSettings();
  subscribe(applyWindowSettings);
  platform.onVisibility((v) => v && tick());
  setInterval(tick, TICK);
  // Hidden pages and sleeping computers can hold the ticks back. Nobody should ever see or press yesterday's buttons.
  for (const used of ['focus', 'pointerdown', 'keydown']) addEventListener(used, checkDayRollover, true);
  document.addEventListener('visibilitychange', checkDayRollover);
  tick();
  if (!getState().settings.compact) announceVersion();
  initAutostart().catch((err) => console.error('Could not set up opening at sign-in', err));
}

void start();
