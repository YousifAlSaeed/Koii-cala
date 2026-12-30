import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import * as autostart from '@tauri-apps/plugin-autostart';
import { sendNotification } from '@tauri-apps/plugin-notification';
import type { Theme, WindowLayer } from './types';

/** What the user picked in the tray menu. Exactly one field is set. */
export interface TrayChoice {
  windowLayer?: WindowLayer;
  compact?: boolean;
  quit?: true;
}

/**
 * The only door to the desktop shell. In a plain browser (npm run dev) the
 * browser version is used so every screen can be worked on without Tauri.
 */
export interface Platform {
  isDesktop: boolean;
  loadState(): Promise<string | null>;
  saveState(json: string): Promise<void>;
  minimize(): void;
  toggleMaximize(): void;
  /** Hides to the tray. */
  close(): void;
  applyWindow(layer: WindowLayer, compact: boolean): Promise<void>;
  /** For what the system draws itself, such as the open list of a menu and the edge of a window that is being made bigger. */
  setTheme(theme: Theme): Promise<void>;
  setAutostart(on: boolean): Promise<void>;
  /** Hyprland places and sizes the window itself, so there the title bar and the window choices go. */
  onHyprland(): Promise<boolean>;
  /** What the user is called on this computer. Can be empty. */
  userName(): Promise<string>;
  /** Actual OS state, which the user may have changed outside the app. */
  getAutostart(): Promise<boolean>;
  notify(title: string, body: string): Promise<void>;
  /** Fires with false when hidden or minimized, true when visible again. */
  onVisibility(fn: (visible: boolean) => void): void;
  onTray(fn: (choice: TrayChoice) => void): void;
  /** Asks GitHub for a newer version. Null when this is the newest. */
  checkUpdate(): Promise<{ version: string; notes: string } | null>;
  /** Installs what the last check found, then restarts. Save first. */
  installUpdate(onProgress: (percent: number) => void): Promise<void>;
  /** Keeps a year of good things where the user can find it, and says where that is. */
  saveYear(year: number, pdf: Uint8Array): Promise<string>;
  /** Keeps a picture of the vision board, as a JPEG, beside the saved state. */
  savePicture(id: string, jpeg: Uint8Array): Promise<void>;
  /** Null when its file is gone. */
  loadPicture(id: string): Promise<Uint8Array | null>;
  removePicture(id: string): Promise<void>;
  /** Ends the app. Save first. */
  quit(): Promise<void>;
}

const agent = globalThis.navigator?.userAgent ?? ''; // the tests have no browser
/** Only for wording. */
export const os = /Windows/.test(agent) ? 'windows' : /Mac/.test(agent) ? 'mac' : 'linux';

const KEY = 'koi-calendar';

/** The browser's own store for pictures. The one for the state is too small for them. */
async function pictures<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const done = <R>(request: IDBRequest<R>) =>
    new Promise<R>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  const opening = indexedDB.open(KEY, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('pictures');
  const db = await done(opening);
  try {
    return await done(ask(db.transaction('pictures', mode).objectStore('pictures')));
  } finally {
    db.close();
  }
}

const browser: Platform = {
  isDesktop: false,
  loadState: async () => localStorage.getItem(KEY),
  saveState: async (json) => localStorage.setItem(KEY, json),
  minimize() {},
  toggleMaximize() {},
  close() {},
  applyWindow: async () => {},
  setTheme: async () => {},
  setAutostart: async () => {},
  getAutostart: async () => false,
  // Add ?hyprland to the address to see the page without its title bar.
  onHyprland: async () => new URLSearchParams(location.search).has('hyprland'),
  // A browser can't know it, so this stands in.
  userName: async () => 'username',
  notify: async (title, body) => console.info(`[notification] ${title}: ${body}`),
  onVisibility(fn) {
    document.addEventListener('visibilitychange', () => fn(!document.hidden));
  },
  onTray() {},
  // Add ?update to the address to see how a new version looks.
  checkUpdate: async () =>
    new URLSearchParams(location.search).has('update') ? { version: '9.9.9', notes: '- A sample note.\n- Another one.' } : null,
  installUpdate: async (onProgress) => onProgress(100),
  saveYear: async (year, pdf) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    link.download = `Good things ${year}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
    return link.download;
  },
  savePicture: async (id, jpeg) => void (await pictures('readwrite', (store) => store.put(jpeg, id))),
  loadPicture: async (id) => (await pictures<Uint8Array | undefined>('readonly', (store) => store.get(id))) ?? null,
  removePicture: (id) => pictures('readwrite', (store) => store.delete(id)),
  quit: async () => {},
};

let lastSave: Promise<void> = Promise.resolve();
let saveFailed = false;

const desktop: Platform = {
  isDesktop: true,
  loadState: () => invoke('load_state'),
  // One at a time, so an older state can never land after a newer one.
  saveState: (json) =>
    (lastSave = lastSave
      .catch(() => {})
      .then(() => invoke<void>('save_state', { json }))
      .then(
        () => {
          saveFailed = false;
        },
        (err) => {
          if (!saveFailed) {
            saveFailed = true;
            sendNotification({
              title: "Your changes aren't being saved",
              body: 'Koi Calendar could not write its file. Check that your disk is not full. It tries again with every change.',
            });
          }
          throw err;
        },
      )),
  minimize: () => void invoke('minimize_window'),
  toggleMaximize: () => void getCurrentWindow().toggleMaximize(),
  close: () => void invoke('hide_window'),
  applyWindow: (layer, compact) => invoke('apply_window', { layer, compact }),
  setTheme: (theme) => invoke('set_theme', { light: theme === 'light' }),
  setAutostart: (on) => (on ? autostart.enable() : autostart.disable()),
  getAutostart: async () => (await autostart.isEnabled()) && !(await invoke<boolean>('autostart_blocked')),
  onHyprland: () => invoke('on_hyprland'),
  userName: () => invoke('user_name'),
  notify: async (title, body) => sendNotification({ title, body }),
  onVisibility: (fn) => void listen<boolean>('visibility', (e) => fn(e.payload)),
  onTray: (fn) => void listen<TrayChoice>('tray', (e) => fn(e.payload)),
  checkUpdate: () => invoke('check_update'),
  installUpdate: (onProgress) => invoke('install_update', { progress: new Channel<number>(onProgress) }),
  saveYear: (year, pdf) => invoke('save_year', { year, pdf }),
  savePicture: (id, jpeg) => invoke('save_picture', { id, jpeg }),
  loadPicture: async (id) => {
    const jpeg = new Uint8Array(await invoke<ArrayBuffer>('load_picture', { id }));
    return jpeg.length ? jpeg : null;
  },
  removePicture: (id) => invoke('remove_picture', { id }),
  quit: () => invoke('quit'),
};

export const platform: Platform = isTauri() ? desktop : browser;

// In the installed app, drop the browser's own page menu and reload keys.
if (platform.isDesktop && import.meta.env.PROD) {
  document.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest('input, textarea')) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && ['r', 'p'].includes(e.key.toLowerCase()))) e.preventDefault();
  });
}
