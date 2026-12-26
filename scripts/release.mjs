/**
 * Publishes the version in package.json to GitHub, with the file that tells installed copies about it.
 * Run on Windows:
 *   npm run release              Windows only
 *   npm run release -- --all     Windows, macOS and Linux
 *   npm run release -- --build   only makes the Windows files, publishes nothing
 * GitHub makes the macOS and Linux files after each push (.github/workflows/build.yml). They are downloaded and
 * signed here, so the key stays on this PC. A commit that was already built and checked on another branch is not
 * waited for again on main.
 * Needs the GitHub CLI (`gh`) and the signing key. Without that key, installed copies refuse the update.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const REPO = 'YousifAlSaeed/Koii-cala';
const KEY = process.env.KOI_SIGNING_KEY ?? join(homedir(), '.tauri', 'koi-calendar.key');
const OUT = 'src-tauri/target/publish';
const WORKFLOW = 'build.yml';
const publish = !process.argv.includes('--build');
const all = process.argv.includes('--all');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const notes = JSON.parse(readFileSync('src/updates/notes.json', 'utf8'))[version];
const tag = `v${version}`;

const stop = (why) => {
  console.error(`\nNot released. ${why}`);
  process.exit(1);
};
const run = (cmd, args, options = {}) => execFileSync(cmd, args, { stdio: 'inherit', ...options });
const read = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const tauri = (...args) =>
  run(process.execPath, ['node_modules/@tauri-apps/cli/tauri.js', ...args], {
    env: { ...process.env, TAURI_SIGNING_PRIVATE_KEY: readFileSync(KEY, 'utf8').trim(), TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.KOI_SIGNING_PASSWORD ?? '' },
  });

/** Signs a finished file, and returns the signature the updater asks for. */
const sign = (file) => {
  tauri('signer', 'sign', '--app-version', version, file);
  return readFileSync(`${file}.sig`, 'utf8').trim();
};

/** Waits until GitHub has built this exact commit, on any branch, then downloads the macOS and Linux files into OUT. */
async function downloadBuilds() {
  const commit = read('git', ['rev-parse', 'HEAD']);
  // Only pushes to this repository, never what someone else sends in. A finished build first, then one still running.
  const find = () => {
    const builds = JSON.parse(
      read('gh', ['run', 'list', '--repo', REPO, '--workflow', WORKFLOW, '--commit', commit, '--event', 'push', '--json', 'databaseId,url,status,conclusion']),
    );
    return builds.find((b) => b.conclusion === 'success') ?? builds.find((b) => b.status !== 'completed') ?? builds[0];
  };
  let build = find();
  // A build takes a moment to appear after a push.
  for (let i = 0; !build && i < 12; i++) {
    await new Promise((done) => setTimeout(done, 5000));
    build = find();
  }
  if (!build) stop(`GitHub has not built this commit. Look at https://github.com/${REPO}/actions`);
  console.log(`\n${build.conclusion === 'success' ? 'Using' : 'Waiting for'} the macOS and Linux files of ${build.url}`);
  try {
    run('gh', ['run', 'watch', String(build.databaseId), '--repo', REPO, '--exit-status', '--compact', '--interval', '15']);
  } catch {
    stop(`The macOS or Linux build failed: ${build.url}`);
  }
  for (const name of ['release-macos', 'release-linux']) {
    run('gh', ['run', 'download', String(build.databaseId), '--repo', REPO, '--name', name, '--dir', OUT]);
  }
}

if (!notes?.length) stop(`Add what's new in ${version} to src/updates/notes.json.`);
if (!existsSync(KEY)) stop(`The signing key is missing: ${KEY}`);
if (publish) {
  if (read('git', ['status', '--porcelain'])) stop('Commit your changes first.');
  read('git', ['fetch', 'origin']);
  if (read('git', ['rev-parse', 'HEAD']) !== read('git', ['rev-parse', 'origin/main'])) stop('Push your commits to main first.');
  if (read('gh', ['release', 'list', '--repo', REPO, '--json', 'tagName', '--jq', '.[].tagName']).split('\n').includes(tag)) {
    stop(`${tag} is already on GitHub. Raise the version: npm version patch --no-git-tag-version`);
  }
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'Koi Calendar'), { recursive: true });
if (publish && all) await downloadBuilds();
tauri('build', '--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } }));

const setup = `src-tauri/target/release/bundle/nsis/Koi Calendar_${version}_x64-setup.exe`;
const installer = join(OUT, 'Koi-Calendar-Setup.exe');
copyFileSync(setup, installer);
const installerSignature = readFileSync(`${setup}.sig`, 'utf8').trim();

copyFileSync('src-tauri/target/release/koi-calendar.exe', join(OUT, 'Koi Calendar', 'Koi Calendar.exe'));
writeFileSync(
  join(OUT, 'Koi Calendar', 'Read me.txt'),
  'Koi Calendar\r\n\r\nMove this folder where you want to keep it, then open "Koi Calendar.exe". Nothing needs installing.\r\nTo get a newer version, press Updates in the app.\r\n',
);
const zip = join(OUT, 'Koi-Calendar.zip');
// Windows' own tar, which can write zip files.
run(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', OUT, 'Koi Calendar']);
const zipSignature = sign(zip);

if (!publish) {
  console.log(`\nMade the Windows files of ${version} in ${OUT}. Nothing was published.`);
  process.exit();
}

const macUpdate = join(OUT, 'Koi-Calendar-Mac.app.tar.gz');
const appImage = join(OUT, 'Koi-Calendar.AppImage');
const deb = join(OUT, 'Koi-Calendar.deb');
const body = notes.map((note) => `- ${note}`).join('\n');
const url = (file) => `https://github.com/${REPO}/releases/download/${tag}/${file}`;
const mac = all && { url: url('Koi-Calendar-Mac.app.tar.gz'), signature: sign(macUpdate) };
const others = all && {
  'darwin-aarch64': mac,
  'darwin-x86_64': mac,
  'linux-x86_64': { url: url('Koi-Calendar.AppImage'), signature: sign(appImage) },
  'linux-x86_64-deb': { url: url('Koi-Calendar.deb'), signature: sign(deb) },
};
const manifest = join(OUT, 'latest.json');
writeFileSync(
  manifest,
  JSON.stringify(
    {
      version,
      notes: body,
      pub_date: new Date().toISOString(),
      platforms: {
        'windows-x86_64': { url: url('Koi-Calendar-Setup.exe'), signature: installerSignature },
        'windows-x86_64-portable': { url: url('Koi-Calendar.zip'), signature: zipSignature },
        ...others,
      },
    },
    null,
    2,
  ),
);

const otherSystems = `
**macOS 14 or newer**

- \`Koi-Calendar.dmg\`: open it and drag Koi Calendar into Applications.

The first time, macOS refuses to open it, because the app has no paid certificate. Open **System Settings**, then **Privacy & Security**, and choose **Open Anyway**.

**Linux (64-bit Intel or AMD)**

- \`Koi-Calendar.deb\` is for Ubuntu, Debian and Mint.
- \`Koi-Calendar.AppImage\` is for the others. Allow it to run as a program in its properties, then open it.

\`Koi-Calendar-Mac.app.tar.gz\` is only for the app itself.
`;
const page = join(OUT, 'notes.md');
writeFileSync(
  page,
  `${body}

**Windows**

- \`Koi-Calendar-Setup.exe\` installs the app. Best for most people.
- \`Koi-Calendar.zip\` is the whole program in a folder. Unzip it and open it, with nothing to install.

Windows may warn that the publisher is unknown, because the app has no paid certificate. Choose **More info**, then **Run anyway**.
${all ? otherSystems : ''}
Already have it? Press **Updates** in the app. \`latest.json\` is only for the app itself.
`,
);
const files = [installer, zip, manifest, ...(all ? [join(OUT, 'Koi-Calendar.dmg'), macUpdate, deb, appImage] : [])];
run('gh', ['release', 'create', tag, ...files, '--repo', REPO, '--target', read('git', ['rev-parse', 'HEAD']), '--title', `Koi Calendar ${version}`, '--notes-file', page]);
