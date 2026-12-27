import { cleanCaption, columnsFor, keptSize, MAX_CAPTION, MAX_PICTURES, tiltOf } from '../core/pictures';
import { platform } from '../core/platform';
import { getState, subscribe, update } from '../core/store';
import type { Picture } from '../core/types';

const NOTICE_MS = 9000;
const icon = (path: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

/** A picture the user chose, as a JPEG that is not too big. Fails when it is not a picture this system can read. */
async function readPicture(file: File): Promise<{ jpeg: Uint8Array; ratio: number }> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('It has no size');
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = keptSize(image.naturalWidth, image.naturalHeight);
    const pen = canvas.getContext('2d')!;
    // Shows through the clear parts of a PNG, which would be black.
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) throw new Error('It could not be made smaller');
    return { jpeg: new Uint8Array(await blob.arrayBuffer()), ratio: canvas.width / canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The user's own pictures, taped to a board. A click takes one off to look at it. */
export function mountVision(root: HTMLElement, onOpen: (open: boolean) => void): () => void {
  root.innerHTML = `
    <div class="vis">
      <header class="vis-head"><h2>Vision board</h2>
        <button type="button" class="panel-icon panel-open" data-do="add" title="Add pictures" aria-label="Add pictures">${icon('<path d="M12 5v14M5 12h14"/>')}</button>
      </header>
      <div class="vis-stage">
        <ul class="vis-board"></ul>
        <div class="vis-empty">
          <div class="vis-blanks" aria-hidden="true"><i></i><i></i><i></i></div>
          <p>Pin up what you're dreaming of.</p>
          <button type="button" class="vis-btn" data-do="add">Add pictures</button>
        </div>
      </div>
      <p class="vis-says" role="status"></p>
      <input type="file" accept="image/*" multiple hidden>
    </div>`;
  const $ = <T extends HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const board = $('.vis-board');
  const chooser = $<HTMLInputElement>('input[type="file"]');
  const says = $('.vis-says');

  const view = document.createElement('dialog');
  view.className = 'paper-view vis-view';
  view.setAttribute('aria-label', 'Picture');
  view.innerHTML = `
    <div class="vis-room"><figure class="vis-big"><img alt=""><input type="text" class="vis-caption" dir="auto" autocomplete="off" maxlength="${MAX_CAPTION}" placeholder="Write a caption" aria-label="Caption"></figure></div>
    <div class="paper-actions"><button type="button" class="paper-btn" data-do="remove"></button><button type="button" class="paper-btn is-main" data-do="close">Back to the board</button></div>`;
  document.body.append(view);
  const big = view.querySelector('img')!;
  const caption = view.querySelector('input')!;
  const remover = view.querySelector<HTMLElement>('[data-do="remove"]')!;

  let gone = false;
  let busy = false;
  /** The picture that is off the board. */
  let shown: string | undefined;
  let sayTimer: ReturnType<typeof setTimeout> | undefined;
  /** Addresses of the pictures that were read so far. Null for one whose file is gone. */
  const urls = new Map<string, string | null>();

  const say = (text: string) => {
    clearTimeout(sayTimer);
    says.textContent = text;
    if (text) sayTimer = setTimeout(() => say(''), NOTICE_MS);
  };
  const keepUrl = (id: string, jpeg: Uint8Array | null) =>
    urls.set(id, jpeg && URL.createObjectURL(new Blob([jpeg as BlobPart], { type: 'image/jpeg' })));
  const dropUrl = (id: string) => {
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
  };

  const loading = new Set<string>();
  async function load(id: string) {
    if (urls.has(id) || loading.has(id)) return;
    loading.add(id);
    const jpeg = await platform.loadPicture(id).catch((err) => {
      console.error('Could not read a picture', err);
      return null;
    });
    loading.delete(id);
    if (gone) return;
    keepUrl(id, jpeg);
    render();
  }

  const drawn = new Map<string, HTMLElement>();
  function draw(picture: Picture): HTMLElement {
    const item = document.createElement('li');
    item.innerHTML = '<button type="button" class="vis-photo"><img alt="" draggable="false"><span dir="auto"></span></button>';
    const button = item.querySelector('button')!;
    button.dataset.id = picture.id;
    button.style.cssText = `--ratio:${picture.ratio};--tilt:${tiltOf(picture.id)}deg`;
    return item;
  }

  function render() {
    const { pictures } = getState();
    const columns = columnsFor(pictures.length);
    root.firstElementChild!.classList.toggle('is-empty', !pictures.length);
    board.dataset.columns = String(columns);
    board.style.setProperty('--columns', String(columns));
    board.style.setProperty('--rows', String(Math.ceil(pictures.length / columns)));
    for (const [id, item] of drawn) {
      if (pictures.some((p) => p.id === id)) continue;
      item.remove();
      drawn.delete(id);
      dropUrl(id);
    }
    for (const picture of pictures) {
      let item = drawn.get(picture.id);
      if (!item) {
        item = draw(picture);
        drawn.set(picture.id, item);
        board.append(item);
      }
      const url = urls.get(picture.id);
      const button = item.querySelector('button')!;
      const image = item.querySelector('img')!;
      if (url && image.src !== url) image.src = url;
      button.classList.toggle('is-lost', url === null);
      item.querySelector('span')!.textContent = picture.caption;
      button.title = url === null ? "This picture's file is gone" : picture.caption;
      button.setAttribute('aria-label', picture.caption || 'Picture without a caption');
      if (url === undefined) void load(picture.id);
    }
  }

  // --- Adding ---
  async function add(files: File[]) {
    if (busy || !files.length) return;
    busy = true;
    const room = MAX_PICTURES - getState().pictures.length;
    let problem = files.length > room ? `The board holds ${MAX_PICTURES} pictures, so not all of them were added.` : '';
    const added: string[] = [];
    say(files.length > 1 ? 'Adding your pictures…' : 'Adding your picture…');
    for (const file of files.slice(0, room)) {
      let picture;
      try {
        picture = await readPicture(file);
      } catch (err) {
        console.error('Could not read a picture', err);
        problem = `${file.name} couldn't be opened. Try a JPEG or PNG picture.`;
        continue;
      }
      const id = crypto.randomUUID();
      try {
        await platform.savePicture(id, picture.jpeg);
      } catch (err) {
        console.error('Could not save a picture', err);
        problem = "The picture couldn't be saved. Check that your disk is not full.";
        break;
      }
      // The page can be left meanwhile, and the picture is still kept.
      if (!gone) keepUrl(id, picture.jpeg);
      added.push(id);
      update((s) => void s.pictures.push({ id, caption: '', ratio: Number(picture.ratio.toFixed(4)) }));
    }
    busy = false;
    if (gone) return;
    say(problem);
    // One picture can have its caption right away.
    if (added.length === 1 && !problem) show(added[0], true);
  }
  function choose() {
    if (getState().pictures.length >= MAX_PICTURES) return say(`The board is full with ${MAX_PICTURES} pictures. Remove one first.`);
    chooser.click();
  }
  chooser.addEventListener('change', () => {
    const files = [...(chooser.files ?? [])];
    chooser.value = ''; // so the same file can be chosen again
    void add(files);
  });

  // --- Looking at one ---
  function show(id: string, write = false) {
    const picture = getState().pictures.find((p) => p.id === id);
    if (!picture) return;
    shown = id;
    const url = urls.get(id);
    if (url) big.src = url;
    else big.removeAttribute('src');
    big.alt = picture.caption;
    caption.value = picture.caption;
    remover.dataset.do = 'remove';
    remover.textContent = 'Remove';
    view.style.setProperty('--ratio', String(picture.ratio));
    view.showModal();
    onOpen(true);
    (write ? caption : view.querySelector<HTMLElement>('[data-do="close"]')!).focus({ preventScroll: true });
  }
  function keepCaption() {
    const text = cleanCaption(caption.value);
    const id = shown;
    if (getState().pictures.some((p) => p.id === id && p.caption !== text))
      update((s) => void (s.pictures.find((p) => p.id === id)!.caption = text));
  }
  caption.addEventListener('blur', keepCaption);
  caption.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    // Closing gives the focus back to the add button, and on Linux the same Enter then pressed it.
    e.preventDefault();
    view.close();
  });
  view.addEventListener('close', () => {
    keepCaption();
    const id = shown;
    shown = undefined;
    onOpen(false);
    (drawn.get(id!)?.querySelector('button') ?? $('[data-do="add"]')).focus({ preventScroll: true });
  });
  view.addEventListener('click', (e) => {
    const target = e.target as Element;
    const does = target.closest<HTMLElement>('[data-do]')?.dataset.do;
    if (does === 'remove') {
      remover.dataset.do = 'remove-now';
      remover.textContent = 'Remove for good?';
    } else if (does === 'remove-now') {
      const id = shown!;
      update((s) => void (s.pictures = s.pictures.filter((p) => p.id !== id)));
      view.close();
      platform.removePicture(id).catch((err) => console.error('Could not remove a picture', err));
    } else if (does === 'close' || !target.closest('.vis-big, .paper-actions')) view.close();
  });

  root.addEventListener('click', (e) => {
    const target = e.target as Element;
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
    if (id) show(id);
    else if (target.closest('[data-do="add"]')) choose();
  });

  render();
  const off = subscribe(render);
  return () => {
    off();
    gone = true;
    clearTimeout(sayTimer);
    if (view.open) view.close();
    view.remove();
    for (const id of [...urls.keys()]) dropUrl(id);
    root.replaceChildren();
  };
}
