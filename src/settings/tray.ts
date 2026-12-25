import { platform } from '../core/platform';
import { flush, updateSettings } from '../core/store';

// Lives here rather than in platform.ts, which the store itself depends on.
platform.onTray(async ({ quit, ...change }) => {
  if (!quit) {
    updateSettings(change);
    return;
  }
  try {
    await flush();
  } catch (err) {
    console.error('Could not save before quitting', err);
  }
  await platform.quit();
});
