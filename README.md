# Koi Calendar

A calendar for your Windows desktop with a living koi pond. Do your hobbies, drink your water, and the pond grows with you.

![The cherry blossom pond at sunset, with hobby cards and a jar filling the water glass below](docs/pond.jpg)

## Get it

Download it from the [releases page](https://github.com/YousifAlSaeed/Koii-cala/releases/latest):

- **Koi-Calendar-Setup.exe** installs the app. Best for most people.
- **Koi-Calendar.zip** is the whole program in a folder. Unzip it and open it, with nothing to install.

Windows may warn that the publisher is unknown, because the app has no paid certificate. Choose **More info**, then **Run anyway**.

You only download it once. After that, press **Updates** in the app to get new versions.

## What it does

- **Koi pond.** A cherry blossom pond. The water ripples when your mouse touches it, and the koi react. The light follows your PC's clock through morning, sunset and moonlight.
- **Hobbies.** Each hobby is a card. Click it on the days you do it, and it lights up in the color you choose. Each earns XP, and daily streaks earn up to double. Levels bring more koi, lily pads, lotus, petals and fireflies. Miss some days and the water slowly turns murky, but you never lose XP or anything in the pond.
- **Water.** Choose how many liters you want in a day (2 is the usual) and how many cups to drink them in. One click on the glass is one cup.
- **Library.** A shelf for your books: what you're reading and on which page, what's up next, and what you finished. Open it to see every book and your goal for the year.
- **Calendar.** A month view for your plans, with reminders. It also shows which days you did your hobbies and reached your water goal.
- **Window modes.** Normal, pinned to the desktop or always on top, each in full or widget size. Closing the window keeps the app in the tray, where the pond stops drawing.

Everything stays on your PC. There is no account, and the app goes online only when you press **Check for updates**, to ask GitHub for the newest version.

Your data is in `%APPDATA%\com.yousifalsaeed.koicalendar`, with a backup of the previous save beside it.

## Build it

You need [Node.js](https://nodejs.org) 20 or newer, [Rust](https://rustup.rs) and [what Tauri needs on your system](https://v2.tauri.app/start/prerequisites/).

```powershell
npm install
npm run tauri dev     # run while developing
npm run tauri build   # make the installer
```

The result is written to `src-tauri/target/release/bundle`. Each system can only make its own version. GitHub makes the Linux and macOS ones after every push, and opens each once to take a screenshot: see the **Actions** tab.

`npm run dev` opens just the interface in a browser. Add `?hour=21.5` to the address to see the pond at another time of day.

`npm test` runs the tests.

## Release an update

1. Raise the version: `npm version patch --no-git-tag-version`
2. Add what's new under that version in `src/updates/notes.json`.
3. Commit and push to `main`.
4. Run `npm run release`.

That builds the installer and the zip, signs them and puts them on GitHub. Everyone who presses **Check for updates** then gets the new version. Pushing code alone does not reach users.

`npm run release -- --all` also publishes the macOS and Linux versions, which GitHub makes from the same commit.

Releasing needs the [GitHub CLI](https://cli.github.com) and the private signing key in `%USERPROFILE%\.tauri\koi-calendar.key`. Keep a backup of that key and never share it: the app only accepts updates signed with it, so if it is lost, everyone has to download the app again.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/pond` | Water, koi, plants and daylight |
| `src/home` | Hobbies, library and water panels |
| `src/calendar`, `src/settings` | The other two screens |
| `src/core` | Saved data, XP rules, reminders and the link to the desktop |
| `src/updates` | What's new and the update window |
| `src-tauri` | The desktop app: window modes, tray, updates and the save file |
| `.github/workflows/build.yml` | Makes the Linux and macOS versions |
| `scripts/release.mjs` | Puts a new version on GitHub |

Pond lighting is decided in `src/pond/daylight.ts`, which is where customizable lighting can plug in later. XP and pond growth are in `src/core/progression.ts`.
