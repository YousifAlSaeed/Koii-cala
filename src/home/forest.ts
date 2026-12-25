import { today } from '../core/dates';
import { FULL_BLOOM, FULL_WOOD, getTree, treeSays } from '../core/forest';
import { getProgress } from '../core/progression';
import { getState, subscribe } from '../core/store';
import type { Mount } from '../core/types';
import { FLAME } from './stats';
import { treeSvg } from './tree-art';

const GROW_MS = 1400;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Add ?tree=48 to the preview's address to see the tree at that step, 0 to 100. Only the drawing changes. */
const devTree = import.meta.env.DEV ? new URLSearchParams(globalThis.location?.search).get('tree') : null;

/** A box with one tree that grows with each day's XP. The rules are in core/forest.ts. */
export const mountForest: Mount = (root) => {
  root.innerHTML = `
    <div class="tree">
      <header class="tree-head">
        <h2>Forest</h2>
        <span class="tree-streak" title="Your streak">${FLAME}<b></b></span>
        <p class="tree-next" role="status"></p>
      </header>
      <div class="tree-box"></div>
      <div class="tree-bar"><i></i></div>
      <div class="tree-xp"><span></span><span></span></div>
    </div>`;
  const $ = <T extends Element>(sel: string) => root.querySelector<T>(sel)!;
  const box = $<HTMLElement>('.tree-box');

  let shown = -1;
  let frame = 0;

  function draw(step: number) {
    cancelAnimationFrame(frame);
    const before = shown;
    shown = step;
    if (before < 0 || step <= before || step > FULL_WOOD || calm.matches) {
      box.innerHTML = treeSvg(step, before < 0 ? step : before);
      return;
    }
    // The wood grows to its new size in front of you.
    const start = performance.now();
    const next = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / GROW_MS));
      box.innerHTML = treeSvg(before + (step - before) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
  }

  function render() {
    const tree = getTree(getState(), today());
    const step = devTree === null ? tree.step : Math.max(0, Math.min(FULL_BLOOM, Math.round(Number(devTree)) || 0));
    if (step !== shown) draw(step);
    const { level, streak } = getProgress(getState(), today());
    const done = tree.step === FULL_BLOOM;
    $('.tree-streak b').textContent = String(streak);
    $('.tree-streak').setAttribute('aria-label', `Streak: ${streak}`);
    $('.tree-next').textContent = `Level ${level}, ${treeSays(tree)}`;
    $<HTMLElement>('.tree-bar i').style.transform = `scaleX(${done || tree.grewToday ? 1 : tree.have / tree.need})`;
    // The tree takes one step a day, so a full bar stays full until tomorrow.
    $('.tree-xp :first-child').textContent = done ? 'Fully grown' : tree.grewToday ? 'Grew today' : `${tree.have} of ${tree.need} XP`;
    $('.tree-xp :last-child').textContent = `${tree.earnedToday} XP earned today`;
  }

  render();
  const off = subscribe(render);
  return () => {
    off();
    cancelAnimationFrame(frame);
    root.replaceChildren();
  };
};
