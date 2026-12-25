import { createPageFixer } from './page.js';
import { loadSettings, onSettingsChanged, toPageOptions } from './settings.js';

const fixer = createPageFixer(document);

async function applySettings(): Promise<void> {
  const options = toPageOptions(await loadSettings());
  if (options) fixer.start(options);
  else fixer.stop();
}

onSettingsChanged(() => { void applySettings(); });
void applySettings();
