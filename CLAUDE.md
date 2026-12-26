# Koi Calendar

A Tauri 2 desktop app: TypeScript in `src`, Rust in `src-tauri`. See `README.md` for the folders and how to build.

## Every change must work on Windows, Linux and macOS

- Avoid anything that exists on one system only. Where it can't be avoided, put it behind `#[cfg(windows)]`, `#[cfg(target_os = "linux")]` or `#[cfg(target_os = "macos")]`, and give the other systems a working alternative.
- Get folders from Tauri's path API, never from a fixed path or `%APPDATA%`.
- The page runs in Edge WebView2 on Windows and in WebKit on Linux and macOS. Use only web features that Chrome 120 and Safari 17 both have.
- Words that differ between systems, such as "Start with Windows" or "taskbar", go in `WORDS` in `src/settings/settings.ts`, or use `os` from `src/core/platform.ts`.
- Shortcuts use Ctrl on Windows and Linux, and Command on macOS (`e.ctrlKey || e.metaKey`).
- Always keep Linux users on Hyprland in mind. It places and sizes the window itself, so there is no title bar, and the window can be any shape, also smaller than the app's own minimum. Look at each change to the page with `?hyprland` at the end of the preview's address, in small, wide and tall windows.
- Linux tray icons send no click events, and some desktops show no tray at all. Never make the tray the only way to do something.

## Checks

- Run `npm run typecheck`, `npm test`, and `cargo test --locked` in `src-tauri`.
- Those only cover the system they run on. `.github/workflows/build.yml` builds, tests and opens the app on Linux and macOS after a push to any branch.
- Working on Windows is not finished. Before reporting any change as done, test it on Linux and macOS too: wait for that build to pass, and look at its screenshots of the app on both. If a change can't be tested there, say so plainly instead of calling it done.

## Releases

- Always release with `npm run release -- --all`, on Windows. Without `--all` only Windows is published, and the update check then fails on Linux and macOS.
