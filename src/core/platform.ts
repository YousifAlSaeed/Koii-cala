import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import * as autostart from '@tauri-apps/plugin-autostart';
import { sendNotification } from '@tauri-apps/plugin-notification';
import type { WindowLayer } from './types';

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
  setAutostart(on: boolean): Promise<void>;
  /** Actual OS state, which the user may have changed outside the app. */
  getAutostart(): Promise<boolean>;
  notify(title: string, body: string): Promise<void>;
  /** Fires with false when hidden or minimized, true when visible again. */
  onVisibility(fn: (visible: boolean) => void): void;
  onTray(fn: (choice: TrayChoice) => void): void;
  /** Ends the app. Save first. */
  quit(): Promise<void>;
}

const KEY = 'koi-calendar';

const browser: Platform = {
  isDesktop: false,
  loadState: async () => localStorage.getItem(KEY),
  saveState: async (json) => localStorage.setItem(KEY, json),
  minimize() {},
  toggleMaximize() {},
  close() {},
  applyWindow: async () => {},
  setAutostart: async () => {},
  getAutostart: async () => false,
  notify: async (title, body) => console.info(`[notification] ${title}: ${body}`),
  onVisibility(fn) {
    document.addEventListener('visibilitychange', () => fn(!document.hidden));
  },
  onTray() {},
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
  setAutostart: (on) => (on ? autostart.enable() : autostart.disable()),
  getAutostart: () => autostart.isEnabled(),
  notify: async (title, body) => sendNotification({ title, body }),
  onVisibility: (fn) => void listen<boolean>('visibility', (e) => fn(e.payload)),
  onTray: (fn) => void listen<TrayChoice>('tray', (e) => fn(e.payload)),
  quit: () => invoke('quit'),
};

export const platform: Platform = isTauri() ? desktop : browser;

// In the installed app, drop the browser's own page menu and reload keys.
if (platform.isDesktop && import.meta.env.PROD) {
  document.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest('input, textarea')) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F5' || (e.ctrlKey && ['r', 'p'].includes(e.key.toLowerCase()))) e.preventDefault();
  });
}
