import type { WindowLayer } from './types';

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
};

// DESKTOP agent: replace with the Tauri implementation when running inside Tauri.
export const platform: Platform = browser;
