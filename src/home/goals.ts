import { goalAt, markGoal, MAX_GOAL_TEXT, MAX_GOALS, writeGoal } from '../core/goals';
import { today } from '../core/dates';
import { getState, subscribe, update } from '../core/store';
import type { Mount } from '../core/types';

const ORDER = ['first', 'second', 'third'];
/** From this many letters on, a goal is written smaller. */
const LONG = 42;

/** A note with three goals for the year. Typing on a line sets its goal, and emptying it takes the goal away. */
export const mountGoals: Mount = (root) => {
  root.innerHTML = `
    <div class="goals">
      <div class="goals-note">
        <header class="goals-head"><h2>Goals</h2><span></span></header>
        <ul>${ORDER.slice(0, MAX_GOALS)
          .map(
            (nth) => `
          <li class="goal">
            <div class="goal-text"><textarea rows="1" dir="auto" maxlength="${MAX_GOAL_TEXT}" spellcheck="false" aria-label="Your ${nth} goal" placeholder="Your ${nth} goal"></textarea></div>
            <input type="checkbox" class="goal-check">
          </li>`,
          )
          .join('')}</ul>
      </div>
    </div>`;
  const year = root.querySelector('.goals-head span')!;
  const rows = [...root.querySelectorAll<HTMLElement>('.goal')].map((row) => ({
    row,
    field: row.querySelector('textarea')!,
    check: row.querySelector<HTMLInputElement>('.goal-check')!,
  }));

  /** The field is as high as its text, which the page measures from a hidden copy. */
  const fit = (field: HTMLTextAreaElement) => {
    field.parentElement!.dataset.text = field.value || field.placeholder;
    field.parentElement!.classList.toggle('is-long', field.value.length >= LONG);
  };

  function render() {
    const s = getState();
    year.textContent = today().slice(0, 4);
    rows.forEach(({ row, field, check }, place) => {
      const goal = goalAt(s, place, today());
      const text = goal?.text ?? '';
      // Never under the user's hands.
      if (document.activeElement !== field) field.value = text;
      field.title = text;
      fit(field);
      check.checked = !!goal?.doneOn;
      check.disabled = !goal;
      check.title = !goal ? '' : goal.doneOn ? 'Not done yet' : 'Done';
      check.setAttribute('aria-label', goal ? `Done: ${text}` : 'Done');
      row.classList.toggle('is-done', !!goal?.doneOn);
    });
  }

  rows.forEach(({ field, check }, place) => {
    let before = '';
    field.addEventListener('focus', () => (before = field.value));
    field.addEventListener('input', () => fit(field));
    field.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      field.blur();
    });
    // Also when the window itself loses the focus, so nothing typed is lost.
    field.addEventListener('blur', () => {
      // Compared with what stood here, or a reached goal would be written again if the year changes under the cursor.
      if (field.value !== before) update((s) => writeGoal(s, place, field.value, today(), () => crypto.randomUUID()));
      field.value = goalAt(getState(), place, today())?.text ?? '';
      fit(field);
      field.scrollTop = 0;
    });
    check.addEventListener('change', () => update((s) => markGoal(s, place, check.checked, today())));
  });

  render();
  const off = subscribe(render);
  return () => {
    off();
    root.replaceChildren();
  };
};
