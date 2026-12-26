import { createPageFixer } from './page.js';
import { loadSettings, onSettingsChanged, toPageOptions } from './settings.js';

const fixer = createPageFixer(document);

const RETRY_MS = 500;
let latest = 0;

/** After a failed read the page stays as it is, and the read is tried again. */
async function applySettings(retries = 3): Promise<void> {
  latest += 1;
  const request = latest;
  const settings = await loadSettings();
  // A newer request has already read, or will read, newer settings.
  if (request !== latest) return;
  if (!settings) {
    if (retries > 0) setTimeout(() => { if (request === latest) void applySettings(retries - 1); }, RETRY_MS);
    return;
  }
  const options = toPageOptions(settings);
  if (options) fixer.start(options);
  else fixer.stop();
}

onSettingsChanged(() => { void applySettings(); });
void applySettings();
