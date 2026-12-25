# Koi Calendar

A calendar for your Windows desktop with a living koi pond. Do your hobbies, drink your water, and the pond grows with you.

![The pond at sunset, with hobbies and the water glass below](docs/pond.jpg)

## What it does

- **Koi pond.** The water ripples when your mouse touches it, and the koi react. The light follows your PC's clock through morning, sunset and moonlight.
- **Hobbies.** Add your hobbies and click one on the days you do it. Each earns XP, and daily streaks earn up to double. Levels bring more koi, lily pads, lotus, petals and fireflies. Miss some days and the water slowly turns murky, but you never lose XP or anything in the pond.
- **Water.** Choose how many cups make a full day (5 or more). One click on the glass is one cup.
- **Calendar.** A month view for your plans, with reminders. It also shows which days you did your hobbies and reached your water goal.
- **Window modes.** Normal, pinned to the desktop or always on top, each in full or widget size. Closing the window keeps the app in the tray, where the pond stops drawing.

Everything stays on your PC. There is no account and no internet use.

Your data is in `%APPDATA%\com.yousifalsaeed.koicalendar`, with a backup of the previous save beside it.

## Build it

You need [Node.js](https://nodejs.org) 20 or newer, [Rust](https://rustup.rs) and the Microsoft C++ Build Tools.

```powershell
npm install
npm run tauri dev     # run while developing
npm run tauri build   # make the installer
```

The installer is written to `src-tauri/target/release/bundle/nsis`.

`npm run dev` opens just the interface in a browser. Add `?hour=21.5` to the address to see the pond at another time of day.

`npm test` runs the tests.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/pond` | Water, koi, plants and daylight |
| `src/home` | Hobbies and water panels |
| `src/calendar`, `src/settings` | The other two screens |
| `src/core` | Saved data, XP rules, reminders and the link to Windows |
| `src-tauri` | The Windows app: window modes, tray and the save file |

Pond lighting is decided in `src/pond/daylight.ts`, which is where customizable lighting can plug in later. XP and pond growth are in `src/core/progression.ts`.
