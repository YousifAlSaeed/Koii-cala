/**
 * Publishes the version in package.json to GitHub: an installer, a zip, and the file that tells installed
 * copies about it. Run `npm run release`. Add `-- --build` to only make the files.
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
const publish = !process.argv.includes('--build');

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
tauri('signer', 'sign', '--app-version', version, zip);
const zipSignature = readFileSync(`${zip}.sig`, 'utf8').trim();

const body = notes.map((note) => `- ${note}`).join('\n');
const url = (file) => `https://github.com/${REPO}/releases/download/${tag}/${file}`;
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
      },
    },
    null,
    2,
  ),
);

if (!publish) {
  console.log(`\nMade ${version} in ${OUT}. Nothing was published.`);
} else {
  const page = join(OUT, 'notes.md');
  writeFileSync(
    page,
    `${body}\n\n**Download**\n\n- \`Koi-Calendar-Setup.exe\` installs the app. Best for most people.\n- \`Koi-Calendar.zip\` is the whole program in a folder. Unzip it and open it, with nothing to install.\n\nAlready have it? Press **Updates** in the app. \`latest.json\` is only for the app itself.\n\nWindows may warn that the publisher is unknown, because the app has no paid certificate. Choose **More info**, then **Run anyway**.\n`,
  );
  run('gh', ['release', 'create', tag, installer, zip, manifest, '--repo', REPO, '--target', read('git', ['rev-parse', 'HEAD']), '--title', `Koi Calendar ${version}`, '--notes-file', page]);
}
