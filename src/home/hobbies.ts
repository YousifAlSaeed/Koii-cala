import { keepDue } from '../core/consistency';
import { today } from '../core/dates';
import { getProgress, XP_PER_HOBBY } from '../core/progression';
import { getState, subscribe, update } from '../core/store';
import type { Hobby, Mount } from '../core/types';
import { anchorPopup } from './popup';

const NOTICE_MS = 8000;
const MURKY = 0.4;

const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

const PLUS = icon('<path d="M12 5v14M5 12h14"/>');
const PENCIL = icon('<path d="m5 19 1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L9 18l-4 1Z"/>');

/** In the order of the .tint-0, .tint-1… styles. */
const COLORS = ['Pink', 'Gold', 'Green', 'Purple', 'Blue', 'Coral'];
/** The chosen color, or the next in turn. Removed hobbies stay in the list, so nobody's color shifts. */
const tintOf = (hobby: Hobby) => {
  const n = hobby.color ?? getState().hobbies.findIndex((h) => h.id === hobby.id);
  return COLORS[n] ? n : Math.max(0, n) % COLORS.length || 0;
};

interface Item {
  el: HTMLLIElement;
  render(hobby: Hobby, done: boolean, worth: number): void;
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
        <div class="hob-title">
          <h2>Hobbies</h2>
          <p class="hob-also">or anything you're consistent on</p>
        </div>
        <span class="hob-count"></span>
        <span class="hob-line" aria-hidden="true"></span>
        <button type="button" class="panel-icon panel-open" popovertarget="hob-add" title="Add a hobby or habit" aria-label="Add a hobby or habit">${PLUS}</button>
      </header>
      <p class="hob-murky" hidden>The pond is getting murky. A few steady days will clear it.</p>
      <div class="hob-scroll">
        <div class="hob-empty">
          <p>What do you want to stay consistent with?</p>
          <p class="hob-empty-more">Add a hobby, or part of your daily routine like brushing your teeth. Click it on the days you do it. That earns XP, and XP brings new life to your pond.</p>
          <button type="button" class="home-btn" popovertarget="hob-add">Add a hobby or habit</button>
        </div>
        <ul class="hob-list" aria-label="Your hobbies"></ul>
      </div>
      <div class="hob-notice" hidden>
        <span role="status" dir="auto"></span>
        <button type="button" class="home-btn">Undo</button>
      </div>
      <form class="hob-add panel-popup" id="hob-add" popover role="dialog" aria-label="Add a hobby or habit">
        <label for="hob-new">What do you want to add?</label>
        <p class="hob-add-hint">A hobby, or anything you do every day. For a routine, you can put the time in the name.</p>
        <div class="hob-add-row">
          <input id="hob-new" type="text" maxlength="60" dir="auto" autocomplete="off" autofocus placeholder="Brush teeth, 8 AM" />
          <button class="home-btn">Add</button>
        </div>
        <p class="hob-add-error" role="status"></p>
      </form>
      <span class="sr-only" role="status"></span>
    </div>`;

  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const panel = $('.hob');
  const list = $('.hob-list');
  const noticeEl = $('.hob-notice');
  const noticeText = $('.hob-notice span');
  const undoBtn = $('.hob-notice button');
  const form = $<HTMLFormElement>('.hob-add');
  const input = $<HTMLInputElement>('.hob-add input');
  const announcer = $('.sr-only');
  const line = $('.hob-line');
  const addError = $('.hob-add-error');
  const unanchor = anchorPopup(form, $('.panel-open'));
  form.addEventListener('beforetoggle', () => {
    input.value = '';
    addError.textContent = '';
  });
  input.addEventListener('input', () => (addError.textContent = ''));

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
      keepDue(s, day);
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
      keepDue(s, today());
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
    if (twin && !twin.archived) {
      addError.textContent = `${twin.name} is already on your list`;
      return input.select();
    }

    hideNotice();
    // Adding a removed hobby again brings the old one back, so it can't be counted twice in a day.
    const id = twin?.id ?? crypto.randomUUID();
    if (twin) setArchived(id, false);
    else {
      update((s) => {
        s.hobbies.push({ id, name, createdOn: today(), archived: false });
        keepDue(s, today());
      });
    }
    form.hidePopover();
    items.get(id)?.el.scrollIntoView({ block: 'nearest' });
    items.get(id)?.focus();
  });

  // --- One hobby ---
  function createItem(id: string): Item {
    const el = document.createElement('li');
    el.innerHTML = `
      <div class="hob-row">
        <button type="button" class="hob-toggle" aria-pressed="false">
          <span class="hob-emblem"></span>
          <span class="hob-name" dir="auto"></span>
          <span class="hob-state"></span>
        </button>
        <button type="button" class="hob-edit">${PENCIL}</button>
      </div>
      ${/* Safari gives a clicked button the focus only if it has a tabindex, and losing the focus closes the editor. */ ''}
      <form class="hob-editor" hidden>
        <input type="text" maxlength="60" dir="auto" autocomplete="off" aria-label="Hobby name" />
        <div class="hob-colors" role="radiogroup" aria-label="Color">${COLORS.map(
          (color, i) => `<input type="radio" tabindex="0" name="color-${id}" value="${i}" class="tint-${i}" aria-label="${color}" title="${color}" />`,
        ).join('')}</div>
        <button type="submit" class="home-btn" tabindex="0">Save</button>
        <button type="button" class="home-btn hob-remove" tabindex="0">Remove</button>
      </form>`;
    const q = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
    const row = q('.hob-row');
    const toggleBtn = q('.hob-toggle');
    const label = q('.hob-name');
    const status = q('.hob-state');
    const editBtn = q('.hob-edit');
    const editor = q<HTMLFormElement>('.hob-editor');
    const field = q<HTMLInputElement>('.hob-editor input');
    const swatches = el.querySelectorAll<HTMLInputElement>('.hob-colors input');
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
    // Holding Enter would otherwise light and unlight it over and over.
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
    // A color shows at once, on the card and on the line.
    q('.hob-colors').addEventListener('change', (e) => {
      const color = Number((e.target as HTMLInputElement).value);
      update((s) => {
        const hobby = s.hobbies.find((h) => h.id === id);
        if (hobby) hobby.color = color;
      });
    });
    q('.hob-remove').addEventListener('click', () => {
      setEditing(false);
      remove(id, name);
    });

    return {
      el,
      focus: () => toggleBtn.focus(),
      render(hobby, done, worth) {
        if (hobby.name !== name) {
          name = hobby.name;
          label.textContent = name;
          editBtn.setAttribute('aria-label', `Edit ${name}`);
          editBtn.title = 'Rename, change color or remove';
        }
        const tint = tintOf(hobby);
        el.className = `hob-card tint-${tint}`;
        swatches[tint].checked = true;
        toggleBtn.setAttribute('aria-pressed', String(done));
        status.textContent = done ? 'Done today' : `+${worth} XP`;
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

    const progress = getProgress(state, today());
    const worth = Math.round(XP_PER_HOBBY * progress.multiplier);

    const ids = new Set(hobbies.map((h) => h.id));
    for (const [id, item] of items) {
      if (ids.has(id)) continue;
      item.el.remove();
      items.delete(id);
    }
    hobbies.forEach((hobby, i) => {
      let item = items.get(hobby.id);
      if (!item) items.set(hobby.id, (item = createItem(hobby.id)));
      item.render(hobby, doneToday.has(hobby.id), worth);
      if (list.children[i] !== item.el) list.insertBefore(item.el, list.children[i] ?? null);
    });
    panel.classList.toggle('is-empty', !hobbies.length);

    // One circle per card, in the same order and color.
    line.style.setProperty('--count', String(Math.max(1, hobbies.length)));
    while (line.children.length > hobbies.length) line.lastChild!.remove();
    while (line.children.length < hobbies.length) line.append(document.createElement('i'));
    hobbies.forEach((hobby, i) => {
      const dot = line.children[i] as HTMLElement;
      dot.className = `tint-${tintOf(hobby)}${doneToday.has(hobby.id) ? ' is-done' : ''}`;
      dot.title = hobby.name;
    });

    const done = hobbies.filter((h) => doneToday.has(h.id)).length;
    $('.hob-count').textContent = hobbies.length ? `${done} of ${hobbies.length} today` : '';

    $('.hob-murky').hidden = progress.clarity >= MURKY;
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    unanchor();
    clearTimeout(noticeTimer);
    root.replaceChildren();
  };
};
