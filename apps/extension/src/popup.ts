import { loadSettings, saveSetting, type Settings } from './settings.js';

const form = document.querySelector<HTMLFormElement>('#settings')!;
const status = document.querySelector<HTMLElement>('#status')!;
const inputs = [...form.querySelectorAll<HTMLInputElement>('input')];

function show(settings: Settings | null): void {
  if (!settings) {
    for (const input of inputs) input.disabled = true;
    status.textContent = 'The browser could not read the settings. Close this window and open it again.';
    return;
  }
  for (const input of inputs) input.checked = settings[input.name as keyof Settings];
  const [enabled, ...rest] = inputs;
  enabled!.disabled = false;
  for (const input of rest) input.disabled = !enabled!.checked;
}

form.addEventListener('change', async (event) => {
  const input = event.target as HTMLInputElement;
  try {
    await saveSetting(input.name as keyof Settings, input.checked);
    status.textContent = 'Saved. Open Google tabs change right away.';
  } catch {
    status.textContent = 'The browser did not save this change. Try again.';
  }
  show(await loadSettings());
});

show(await loadSettings());
