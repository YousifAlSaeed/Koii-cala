# Koi Calendar

A calendar for your Windows, Mac or Linux desktop with a living koi pond. Do your hobbies, drink your water, and the pond grows with you.

![The cherry blossom pond at sunset, with hobby cards and a jar filling the water glass below](docs/pond.jpg)

## Get it

Download it from the [releases page](https://github.com/YousifAlSaeed/Koii-cala/releases/latest):

**Windows**

- **Koi-Calendar-Setup.exe** installs the app. Best for most people.
- **Koi-Calendar.zip** is the whole program in a folder. Unzip it and open it, with nothing to install.

Windows may warn that the publisher is unknown, because the app has no paid certificate. Choose **More info**, then **Run anyway**.

**macOS** 14 or newer, on Apple silicon or Intel

- **Koi-Calendar.dmg**: open it and drag Koi Calendar into Applications.

The first time, macOS refuses to open it, for the same reason. Open **System Settings**, then **Privacy & Security**, and choose **Open Anyway**.

**Linux** on a 64-bit Intel or AMD computer

- **Koi-Calendar.deb** is for Ubuntu, Debian and Mint.
- **Koi-Calendar.AppImage** is for the others. Allow it to run as a program in its properties, then open it.

Some Linux desktops, such as plain GNOME, show no tray icons. Open the app again to bring its window back.

You only download it once. After that, press **Updates** in the app to get new versions.

## What it does

- **Koi pond.** A cherry blossom pond. The water ripples when your mouse touches it, and the koi react. The light follows your PC's clock through morning, sunset and moonlight.
- **Greeting.** Good morning, afternoon or evening, by name. It uses your username until you enter a name in Settings.
- **Hobbies.** Each hobby is a card. Click it on the days you do it, and it lights up in the color you choose. Each earns XP, and daily streaks earn up to double. Levels bring more koi, lily pads, lotus, petals and fireflies. Miss some days and the water slowly turns murky, but you never lose XP or anything in the pond.
- **Consistency.** A year of paper lanterns in the night sky, one for each day and a column for each week. A day with nothing done is a small star. The more of that day's hobbies you did, the brighter its lantern, and it glows when you did all of them. Tick a hobby and today's lantern rises from the hills. Point at one to see what you did.
- **Water.** Choose how many liters you want in a day (2 is the usual) and how many cups to drink them in. One click on the glass is one cup.
- **Library.** A shelf for your books: what you're reading and on which page, what's up next, and what you finished. Rest the mouse on a book in the shelf and it comes out a little and shows its cover, with its full title, author and number of pages. Open it to see every book and your goal for the year.
- **Forest.** A tree that grows at most one step a day, and only when that day's hobbies earn enough XP: 10 at first, then 20, 30 for green leaves and 40 for pink ones. It stands by a small pond, and is full grown after 30 steps, green after 65 and all sakura after 100. Missed days pause it, but it never shrinks. Click the water to feed the koi. Three badges show your level, your streak and your freezes: every 7 days in a row earn a freeze, you can hold 2, and each one saves your streak on a day you miss.
- **Sleep.** Drag the moon along its arc to the hours you slept, for any day of this week. The goal is 8 hours. The week starts on Sunday, or the day you choose.
- **Breathe.** Press Begin and breathe with the flower: 4 seconds in, 6 seconds out, for 1, 3, 5 or 10 minutes.
- **Good things.** Write down something good, and it is folded into a paper star with the day on it. Every month has its own jar on the shelf. Pull a star out later and watch it unfold. When a year ends, its stars are saved as a PDF in the `Koi Calendar` folder of your Documents, or of your Downloads if your computer keeps the app out of Documents.
- **Goals.** Up to three goals for the year, on a note taped to the wall. Tick one off and a red line goes through it. In a new year the goals you reached make room for new ones, and the others stay.
- **Vision board.** Up to nine of your own pictures, taped up a little askew. Click one to see it large and to write its caption.
- **Coming up.** The days until your next plan, written on the foggy window of a train. From two weeks before, the rainy city slowly gives way to hills and then the sea, and on the day itself the train stops at a station with your plan on its sign. It follows the calendar by itself, or you choose which plan it counts down to. Wipe the fog with your mouse to look outside.
- **Calendar.** A month view for your plans, with reminders. It also shows which days you did your hobbies and reached your water goal.
- **Dark or light.** Deep night blue, or the light blue of pond water, where it is daytime in the forest and behind the jars too. Choose it in Settings, under Look.
- **Window modes.** Normal, pinned to the desktop or always on top, each in full or widget size. Closing the window keeps the app in the tray, where the pond stops drawing. On Hyprland, which places windows itself, there is no title bar and these choices are hidden.

Everything stays on your PC. There is no account, and the app goes online only when you press **Check for updates**, to ask GitHub for the newest version.

Your data is in the folder `com.yousifalsaeed.koicalendar`, with a backup of the previous save beside it. Smaller copies of the pictures on your vision board are in its `pictures` folder. That folder is in `%APPDATA%` on Windows, `~/Library/Application Support` on a Mac and `~/.local/share` on Linux.

## Build it

You need [Node.js](https://nodejs.org) 20 or newer, [Rust](https://rustup.rs) and [what Tauri needs on your system](https://v2.tauri.app/start/prerequisites/).

```powershell
npm install
npm run tauri dev     # run while developing
npm run tauri build   # make the installer
```

The result is written to `src-tauri/target/release/bundle`. Each system can only make its own version. GitHub makes the Linux and macOS ones after every push, and opens each once to take a screenshot: see the **Actions** tab.

`npm run dev` opens just the interface in a browser. Add `?hour=21.5` to the address to see the pond at another time of day. Add `?tree=48` to see the tree at any step from 0 to 100.

`npm test` runs the tests.

## Release an update

1. Raise the version: `npm version patch --no-git-tag-version`
2. Add what's new under that version in `src/updates/notes.json`.
3. Commit and push to `main`.
4. Run `npm run release -- --all` on Windows.

That builds the Windows files, waits for GitHub to make the macOS and Linux ones from the same commit, signs them all and publishes them. Everyone who presses **Check for updates** then gets the new version. Pushing code alone does not reach users.

Without `--all` only Windows is published, and the update check then fails on macOS and Linux.

Releasing needs the [GitHub CLI](https://cli.github.com) and the private signing key in `%USERPROFILE%\.tauri\koi-calendar.key`. Keep a backup of that key and never share it: the app only accepts updates signed with it, so if it is lost, everyone has to download the app again.

## Where things are

| Folder | Contents |
| --- | --- |
| `src/pond` | Water, koi, plants and daylight |
| `src/home` | Hobbies, library, water, forest, sleep, breathing, good things, consistency, goals, vision board and countdown panels |
| `src/calendar`, `src/settings` | The other two screens |
| `src/core` | Saved data, XP rules, reminders and the link to the desktop |
| `src/updates` | What's new and the update window |
| `src-tauri` | The desktop app: window modes, tray, updates and the save file |
| `.github/workflows/build.yml` | Makes the Linux and macOS versions |
| `scripts/release.mjs` | Puts a new version on GitHub |

Pond lighting is decided in `src/pond/daylight.ts`, which is where customizable lighting can plug in later. XP and pond growth are in `src/core/progression.ts`. The tree's rules are in `src/core/forest.ts`.

## License

Koi Calendar is under the [MIT license](LICENSE). The Shippori Mincho and Instrument Serif fonts it uses have their own license, the SIL Open Font License.
