import { platform } from '../core/platform';
import { flush, updateSettings } from '../core/store';

export async function saveAndQuit() {
  try {
    await flush();
  } catch (err) {
    console.error('Could not save before quitting', err);
  }
  await platform.quit();
}

// Lives here rather than in platform.ts, which the store itself depends on.
platform.onTray(({ quit, ...change }) => {
  if (quit) void saveAndQuit();
  else updateSettings(change);
});
