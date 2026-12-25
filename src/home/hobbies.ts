import { today } from '../core/dates';
import { getProgress, nextLevelAdds } from '../core/progression';
import { getState, subscribe, update } from '../core/store';
import type { Hobby, Mount } from '../core/types';

const NOTICE_MS = 8000;
const MURKY = 0.4;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

const PENCIL = icon('<path d="m5 19 1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z"/>');
const CHECK = icon('<path class="hob-tick" d="m6.5 12.5 4 4 7.5-9"/>');

interface Item {
  el: HTMLLIElement;
  render(hobby: Hobby, done: boolean): void;
  focus(): void;
  /** Brief "+12 XP" on the button. */
  celebrate(text: string): void;
}

const isDone = (id: string) => getState().hobbyLog[today()]?.includes(id) ?? false;
const active = () => getState().hobbies.filter((h) => !h.archived);
const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');
const sameName = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();

export const mountHobbies: Mount = (root) => {
  root.innerHTML = `
    <div class="hob">
      <header class="hob-head">
        <h2>Hobbies</h2>
        <span class="hob-count"></span>
        <span class="hob-streak"></span>
      </header>
      <div class="hob-level">
        <span class="hob-level-name"></span>
        <div class="hob-bar" role="progressbar" aria-label="XP to next level" aria-valuemin="0"><i></i></div>
        <span class="hob-xp"></span>
        <p class="hob-next"></p>
      </div>
      <div class="hob-scroll">
        <div class="hob-empty">
          <p>What do you enjoy doing?</p>
          <p class="hob-empty-more">Add a hobby and click it on the days you do it. That earns XP, and XP brings new life to your pond.</p>
        </div>
        <ul class="hob-list" aria-label="Your hobbies"></ul>
      </div>
      <div class="hob-notice" hidden>
        <span role="status" dir="auto"></span>
        <button type="button" class="home-btn">Undo</button>
      </div>
      <form class="hob-add">
        <input type="text" maxlength="60" dir="auto" autocomplete="off" placeholder="Add a hobby" aria-label="New hobby" />
        <button class="home-btn">Add</button>
      </form>
      <span class="sr-only" role="status"></span>
    </div>`;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $('.hob');
  const list = $('.hob-list');
  const bar = $('.hob-bar');
  const barFill = $('.hob-bar i');
  const noticeEl = $('.hob-notice');
  const noticeText = $('.hob-notice span');
  const undoBtn = $('.hob-notice button');
  const form = $<HTMLFormElement>('.hob-add');
  const input = $<HTMLInputElement>('.hob-add input');
  const announcer = $('.sr-only');

  const items = new Map<string, Item>();

  // --- Notice line: "Removed Guitar [Undo]" or a short message ---
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let undo: (() => void) | undefined;

  function hideNotice() {
    clearTimeout(noticeTimer);
    noticeEl.hidden = true;
    undo = undefined;
  }
  function showNotice(text: string, onUndo?: () => void) {
    clearTimeout(noticeTimer);
    undo = onUndo;
    undoBtn.hidden = !onUndo;
    noticeEl.hidden = false;
    noticeText.textContent = text;
    const expire = () => {
      // Never vanish from under the pointer or the keyboard focus.
      if (noticeEl.matches(':hover, :focus-within')) noticeTimer = setTimeout(expire, NOTICE_MS);
      else hideNotice();
    };
    noticeTimer = setTimeout(expire, NOTICE_MS);
  }
  undoBtn.addEventListener('click', () => {
    const run = undo;
    hideNotice();
    run?.();
  });

  // --- Actions ---
  function toggle(id: string) {
    const before = getProgress(getState(), today());
    update((s) => {
      const day = today();
      const ids = s.hobbyLog[day] ?? [];
      const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
      if (next.length) s.hobbyLog[day] = next;
      else delete s.hobbyLog[day];
    });
    if (!isDone(id)) return;
    const after = getProgress(getState(), today());
    const text = `+${after.xp - before.xp} XP` + (after.level > before.level ? `, level ${after.level}` : '');
    items.get(id)?.celebrate(text);
    announcer.textContent = text;
  }

  const setArchived = (id: string, archived: boolean) =>
    update((s) => {
      const hobby = s.hobbies.find((h) => h.id === id);
      if (hobby) hobby.archived = archived;
    });

  function remove(id: string, name: string) {
    setArchived(id, true);
    showNotice(`Removed ${name}`, () => {
      const clash = active().find((h) => sameName(h.name, name));
      if (clash) return showNotice(`${clash.name} is already on your list`);
      setArchived(id, false);
      items.get(id)?.focus();
    });
    undoBtn.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = cleanName(input.value);
    if (!name) return input.focus();
    // A renamed hobby can share its name with a removed one; the visible one counts first.
    const twins = getState().hobbies.filter((h) => sameName(h.name, name));
    const twin = twins.find((h) => !h.archived) ?? twins[0];
    if (twin && !twin.archived) return showNotice(`${twin.name} is already on your list`);

    hideNotice();
    input.value = '';
    // Adding a removed hobby again brings the old one back, so it can't be counted twice in a day.
    const id = twin?.id ?? crypto.randomUUID();
    if (twin) setArchived(id, false);
    else update((s) => s.hobbies.push({ id, name, createdOn: today(), archived: false }));
    items.get(id)?.el.scrollIntoView({ block: 'nearest' });
    input.focus();
  });

  // --- One hobby ---
  function createItem(id: string): Item {
    const el = document.createElement('li');
    el.innerHTML = `
      <div class="hob-row">
        <button type="button" class="hob-toggle" aria-pressed="false">
          <span class="hob-check">${CHECK}</span>
          <span class="hob-name" dir="auto"></span>
        </button>
        <button type="button" class="hob-edit">${PENCIL}</button>
      </div>
      <form class="hob-editor" hidden>
        <input type="text" maxlength="60" dir="auto" autocomplete="off" aria-label="Hobby name" />
        <button type="submit" class="home-btn">Save</button>
        <button type="button" class="home-btn hob-remove">Remove</button>
      </form>`;
    const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
    const row = q('.hob-row');
    const toggleBtn = q('.hob-toggle');
    const label = q('.hob-name');
    const editBtn = q('.hob-edit');
    const editor = q<HTMLFormElement>('.hob-editor');
    const field = q<HTMLInputElement>('.hob-editor input');
    let name = '';

    function setEditing(on: boolean) {
      row.hidden = on;
      editor.hidden = !on;
    }
    function save() {
      if (editor.hidden) return;
      const next = cleanName(field.value);
      setEditing(false);
      if (!next || next === name) return;
      const clash = active().find((h) => h.id !== id && sameName(h.name, next));
      if (clash) return showNotice(`${clash.name} is already on your list`);
      update((s) => {
        const hobby = s.hobbies.find((h) => h.id === id);
        if (hobby) hobby.name = next;
      });
    }

    toggleBtn.addEventListener('click', () => toggle(id));
    // Holding Enter would otherwise tick and untick over and over.
    toggleBtn.addEventListener('keydown', (e) => e.repeat && e.key === 'Enter' && e.preventDefault());
    editBtn.addEventListener('click', () => {
      field.value = name;
      setEditing(true);
      field.focus();
      field.select();
    });
    editor.addEventListener('submit', (e) => {
      e.preventDefault();
      save();
      editBtn.focus();
    });
    editor.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      setEditing(false);
      editBtn.focus();
    });
    editor.addEventListener('focusout', (e) => {
      // Clicking elsewhere keeps the new name; switching to another window leaves the editor open.
      if (document.hasFocus() && !editor.contains(e.relatedTarget as Node | null)) save();
    });
    q('.hob-remove').addEventListener('click', () => {
      setEditing(false);
      remove(id, name);
    });

    return {
      el,
      focus: () => toggleBtn.focus(),
      render(hobby, done) {
        if (hobby.name !== name) {
          name = hobby.name;
          label.textContent = name;
          editBtn.setAttribute('aria-label', `Edit ${name}`);
          editBtn.title = 'Rename or remove';
        }
        toggleBtn.setAttribute('aria-pressed', String(done));
        if (!done) toggleBtn.querySelector('.hob-gain')?.remove();
      },
      celebrate(text) {
        const gain = document.createElement('span');
        gain.className = 'hob-gain';
        gain.setAttribute('aria-hidden', 'true');
        gain.textContent = text;
        gain.addEventListener('animationend', () => gain.remove());
        toggleBtn.append(gain);
      },
    };
  }

  // --- Rendering: existing elements are kept, so focus, typing and animations survive ---
  function render() {
    const state = getState();
    const hobbies = active();
    const doneToday = new Set(state.hobbyLog[today()] ?? []);

    const ids = new Set(hobbies.map((h) => h.id));
    for (const [id, item] of items) {
      if (ids.has(id)) continue;
      item.el.remove();
      items.delete(id);
    }
    hobbies.forEach((hobby, i) => {
      let item = items.get(hobby.id);
      if (!item) items.set(hobby.id, (item = createItem(hobby.id)));
      item.render(hobby, doneToday.has(hobby.id));
      if (list.children[i] !== item.el) list.insertBefore(item.el, list.children[i] ?? null);
    });
    panel.classList.toggle('is-empty', !hobbies.length);

    const done = hobbies.filter((h) => doneToday.has(h.id)).length;
    $('.hob-count').textContent = hobbies.length ? `${done} of ${hobbies.length} today` : '';

    const p = getProgress(state, today());
    const bonus = p.multiplier > 1 ? `, ${Number(p.multiplier.toFixed(1))}x XP` : '';
    $('.hob-streak').textContent = p.streak ? `${p.streak}-day streak${bonus}` : '';
    $('.hob-level-name').textContent = `Level ${p.level}`;
    $('.hob-xp').textContent = `${p.levelXp} of ${p.levelSize} XP`;
    bar.setAttribute('aria-valuemax', String(p.levelSize));
    bar.setAttribute('aria-valuenow', String(p.levelXp));
    barFill.style.transform = `scaleX(${p.levelXp / p.levelSize})`;

    const adds = nextLevelAdds(p.level);
    $('.hob-next').textContent =
      p.clarity < MURKY
        ? 'The pond is getting murky. A few steady days will clear it.'
        : adds
          ? `Level ${p.level + 1} brings ${adds}`
          : 'Your pond is in full bloom';
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    clearTimeout(noticeTimer);
    root.replaceChildren();
  };
};
