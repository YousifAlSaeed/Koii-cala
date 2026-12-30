import { version } from '../../package.json';
import { formatTime } from '../calendar/format';
import { today } from '../core/dates';
import { os, platform } from '../core/platform';
import { clampCups, cupMl, getState, liters, subscribe, update, updateSettings } from '../core/store';
import { MAX_CUPS, MAX_NAME, MIN_CUPS, type Mount, type PondQuality, type Settings, type Theme, type WindowLayer } from '../core/types';
import { openUpdates } from '../updates/updates';
import { saveAndQuit } from './tray';

/** What each system calls things. */
const WORDS = {
  windows: {
    pinned: 'Stays behind your other windows, with no taskbar button. Open it from the tray icon.',
    autostart: 'Start with Windows',
    autostartOn: "Windows didn't accept this. In Task Manager, open Startup apps and check that Koi Calendar is not disabled.",
    autostartOff: "Windows didn't accept this. You can switch Koi Calendar off in Task Manager, under Startup apps.",
    notifyCheck: 'check that Windows notifications are on and Focus assist is off.',
    notifyFailed: 'Check Notifications in Windows Settings.',
  },
  mac: {
    pinned: 'Stays behind your other windows. Open it from the Dock or the menu bar.',
    autostart: 'Open at login',
    autostartOn: "Your Mac didn't accept this. In System Settings, open General, then Login Items, and check that Koi Calendar is allowed.",
    autostartOff: "Your Mac didn't accept this. You can switch Koi Calendar off in System Settings, under General, then Login Items.",
    notifyCheck: 'open Notifications in System Settings, allow Koi Calendar, and check that Focus is off.',
    notifyFailed: 'Check Notifications in System Settings.',
  },
  linux: {
    pinned: 'Stays behind your other windows, with no taskbar button. Open it from the tray icon, or by starting the app again.',
    autostart: 'Start when you sign in',
    autostartOn: "Your system didn't accept this. Check the startup apps in your desktop's settings.",
    autostartOff: "Your system didn't accept this. You can switch Koi Calendar off in your desktop's startup apps.",
    notifyCheck: "check that notifications are on in your desktop's settings and Do Not Disturb is off.",
    notifyFailed: "Check the notifications in your desktop's settings.",
  },
}[os];

const row = (id: string, label: string, hint: string, control: string) => `
  <div class="set-row">
    <div class="set-text"><label for="${id}">${label}</label><p id="${id}-hint">${hint}</p></div>
    ${control}
  </div>`;

const toggle = (id: string, label: string, hint: string) =>
  row(id, label, hint, `<input class="switch" type="checkbox" role="switch" id="${id}" aria-describedby="${id}-hint" />`);

const choices = (name: string, legend: string, options: [value: string, label: string, hint: string][]) => `
  <fieldset class="set-choices">
    <legend>${legend}</legend>
    ${options
      .map(
        ([value, label, hint]) => `
      <label class="choice"><input type="radio" name="${name}" value="${value}" />
        <span class="choice-text"><span>${label}</span><span class="choice-hint">${hint}</span></span></label>`,
      )
      .join('')}
  </fieldset>`;

const hours = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `<option value="${from + i}">${formatTime(`${from + i}:00`)}</option>`).join('');

const HTML = `
  <div class="panel set-panel"><div class="set-scroll" tabindex="-1"><div class="set-page">
    <h1>Settings</h1>

    <section aria-labelledby="set-you"><h2 id="set-you">You</h2>
      ${row(
        'set-name',
        'Your name',
        'Used in the greeting over the pond. Leave it empty to use your username on this computer.',
        `<input class="set-name" id="set-name" type="text" maxlength="${MAX_NAME}" dir="auto" autocomplete="off" spellcheck="false" aria-describedby="set-name-hint" />`,
      )}
    </section>

    <section aria-labelledby="set-look"><h2 id="set-look">Look</h2>
      ${choices('theme', 'Colors', [
        ['dark', 'Dark', 'Deep night blue.'],
        ['light', 'Light', 'The light blue of pond water.'],
      ])}
    </section>

    <section aria-labelledby="set-window"><h2 id="set-window">Window</h2>
      <div class="set-own-window">
      ${choices('layer', 'Where the calendar sits', [
        ['normal', 'Normal window', 'Behaves like any other window.'],
        ['pinned', 'Pinned to desktop', WORDS.pinned],
        ['top', 'Always on top', 'Stays in front of your other windows.'],
      ])}
      ${toggle('set-compact', 'Widget size', 'Shrinks to a small pond, hobbies and water. Its top-right corner button brings the full window back.')}
      </div>
      ${toggle('set-autostart', WORDS.autostart, 'Opens the calendar when you sign in.')}
      <p class="set-error" id="set-autostart-error" role="alert"></p>
      ${
        // Elsewhere there is always a tray icon or a menu bar to quit from.
        os === 'linux'
          ? `<div class="set-row">
        <div class="set-text"><span>Quit</span><p>Closing the window only hides it, so reminders still reach you. Start the app again to bring it back.</p></div>
        <button class="btn" id="set-quit">Quit Koi Calendar</button>
      </div>`
          : ''
      }
    </section>

    <section aria-labelledby="set-pond"><h2 id="set-pond">Pond</h2>
      ${choices('quality', 'Smoothness', [
        ['eco', 'Light', 'Uses the least power. Good for laptops on battery.'],
        ['balanced', 'Balanced', 'Smooth water at a low cost. Right for most PCs.'],
        ['high', 'Smoothest', 'The finest water and motion. Uses more of your graphics card.'],
      ])}
    </section>

    <section aria-labelledby="set-water"><h2 id="set-water">Water</h2>
      ${row(
        'set-cups',
        'Cups a day',
        '',
        `<div class="stepper">
          <button class="icon-btn" data-step="-1" aria-label="One cup less">&minus;</button>
          <input id="set-cups" type="number" min="${MIN_CUPS}" max="${MAX_CUPS}" aria-describedby="set-cups-hint" />
          <button class="icon-btn" data-step="1" aria-label="One cup more">+</button>
        </div>`,
      )}
      ${toggle('set-water-reminders', 'Water reminders', 'A quiet nudge when you fall a cup or more behind, at most every 90 minutes.')}
      <div class="set-row">
        <div class="set-text"><span>Waking hours</span><p>Water reminders stay inside these hours.</p></div>
        <div class="set-hours">
          <select id="set-from" aria-label="Awake from">${hours(0, 22)}</select>
          <span>to</span>
          <select id="set-to" aria-label="Awake until">${hours(1, 23)}</select>
        </div>
      </div>
    </section>

    <section aria-labelledby="set-calendar"><h2 id="set-calendar">Calendar</h2>
      ${row(
        'set-week',
        'First day of the week',
        'The first column of the month.',
        `<select id="set-week" aria-describedby="set-week-hint">
          <option value="6">Saturday</option><option value="0">Sunday</option><option value="1">Monday</option>
        </select>`,
      )}
      ${toggle('set-event-reminders', 'Event reminders', 'Shows a notification at the time you chose for each plan.')}
      <div class="set-row">
        <div class="set-text"><span>Check notifications</span><p id="set-test-result" role="status">Shows one now, so you know reminders will reach you.</p></div>
        <button class="btn" id="set-test">Send a test</button>
      </div>
    </section>

    <section aria-labelledby="set-updates"><h2 id="set-updates">Updates</h2>
      <div class="set-row">
        <div class="set-text"><span>Version ${version}</span><p>See what's new, or get the newest version from GitHub.</p></div>
        <button class="btn" id="set-open-updates">Check for updates</button>
      </div>
    </section>
  </div></div></div>`;

export const mountSettings: Mount = (root) => {
  root.innerHTML = HTML;
  const $ = <T extends HTMLElement = HTMLInputElement>(sel: string) => root.querySelector<T>(sel)!;
  const radios = (name: string) => [...root.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
  const name = $('#set-name');
  const cups = $('#set-cups');
  const from = $<HTMLSelectElement>('#set-from');
  const to = $<HTMLSelectElement>('#set-to');
  const week = $<HTMLSelectElement>('#set-week');
  const autostart = $('#set-autostart');
  const autostartError = $<HTMLElement>('#set-autostart-error');
  const testResult = $<HTMLElement>('#set-test-result');
  let mounted = true;

  function render() {
    const s = getState().settings;
    for (const r of radios('layer')) r.checked = r.value === s.windowLayer;
    for (const r of radios('quality')) r.checked = r.value === s.quality;
    for (const r of radios('theme')) r.checked = r.value === s.theme;
    $('#set-compact').checked = s.compact;
    $('#set-water-reminders').checked = s.waterReminders;
    $('#set-event-reminders').checked = s.eventReminders;
    // Not while it is being typed in.
    if (document.activeElement !== name) name.value = s.name;
    cups.value = String(s.cupsGoal);
    $<HTMLElement>('#set-cups-hint').textContent = `For ${liters(s.waterMl)} a day, each cup is about ${cupMl(s)} ml. The button on the Water panel changes the liters.`;
    $<HTMLButtonElement>('[data-step="-1"]').disabled = s.cupsGoal <= MIN_CUPS;
    $<HTMLButtonElement>('[data-step="1"]').disabled = s.cupsGoal >= MAX_CUPS;
    from.value = String(s.dayStartHour);
    to.value = String(s.dayEndHour);
    for (const option of to.options) option.disabled = Number(option.value) <= s.dayStartHour;
    week.value = String(s.weekStart);
  }

  const setCups = (n: number) => {
    update((s) => {
      s.settings.cupsGoal = clampCups(n);
      const now = s.water[today()];
      if (now) now.goal = s.settings.cupsGoal;
    });
    // Also when nothing changed, to replace an out-of-range number that was typed.
    render();
  };

  for (const r of radios('layer')) r.addEventListener('change', () => updateSettings({ windowLayer: r.value as WindowLayer }));
  for (const r of radios('quality')) r.addEventListener('change', () => updateSettings({ quality: r.value as PondQuality }));
  for (const r of radios('theme')) r.addEventListener('change', () => updateSettings({ theme: r.value as Theme }));
  const bind = (sel: string, key: 'compact' | 'waterReminders' | 'eventReminders') =>
    $(sel).addEventListener('change', (e) => updateSettings({ [key]: (e.target as HTMLInputElement).checked }));
  bind('#set-compact', 'compact');
  bind('#set-water-reminders', 'waterReminders');
  bind('#set-event-reminders', 'eventReminders');

  // With every letter, so a name is kept even if the window closes while typing.
  name.addEventListener('input', () => updateSettings({ name: name.value.trim() }));
  platform.userName().then((found) => (name.placeholder = found), () => {});
  cups.addEventListener('change', () => setCups(cups.value === '' ? getState().settings.cupsGoal : cups.valueAsNumber));
  for (const b of root.querySelectorAll<HTMLButtonElement>('[data-step]')) {
    b.addEventListener('click', () => setCups(getState().settings.cupsGoal + Number(b.dataset.step)));
  }

  from.addEventListener('change', () => {
    const dayStartHour = Number(from.value);
    updateSettings({ dayStartHour, dayEndHour: Math.max(getState().settings.dayEndHour, dayStartHour + 1) });
  });
  to.addEventListener('change', () => updateSettings({ dayEndHour: Number(to.value) }));
  week.addEventListener('change', () => updateSettings({ weekStart: Number(week.value) as Settings['weekStart'] }));

  /** The system has the last word: the user can also switch this off there. */
  async function readAutostart() {
    const on = await platform.getAutostart();
    if (getState().settings.autostart !== on) updateSettings({ autostart: on });
    if (mounted) autostart.checked = on;
    return on;
  }
  autostart.disabled = true;
  readAutostart()
    .catch(() => {
      autostart.checked = getState().settings.autostart;
    })
    .finally(() => {
      autostart.disabled = false;
    });
  autostart.addEventListener('change', async () => {
    const wanted = autostart.checked;
    autostart.disabled = true;
    autostartError.textContent = '';
    let failed = false;
    try {
      await platform.setAutostart(wanted);
    } catch (err) {
      console.error('Autostart', err);
      failed = true;
    }
    try {
      failed = (await readAutostart()) !== wanted || failed;
    } catch {
      autostart.checked = !wanted;
      failed = true;
    }
    if (failed) {
      autostartError.textContent = wanted ? WORDS.autostartOn : WORDS.autostartOff;
    }
    autostart.disabled = false;
  });

  root.querySelector('#set-quit')?.addEventListener('click', () => void saveAndQuit());
  $('#set-open-updates').addEventListener('click', () => openUpdates(true));
  $('#set-test').addEventListener('click', async () => {
    try {
      await platform.notify('Koi Calendar', 'Reminders will look like this.');
      testResult.textContent = `Sent. If nothing appeared, ${WORDS.notifyCheck}`;
    } catch (err) {
      console.error('Notification', err);
      testResult.textContent = `The notification couldn't be sent. ${WORDS.notifyFailed}`;
    }
  });

  render();
  const off = subscribe(render);
  return () => {
    mounted = false;
    off();
    root.replaceChildren();
  };
};
