import { loadSettings, saveSetting, type Settings } from './settings.js';

const form = document.querySelector<HTMLFormElement>('#settings')!;
const status = document.querySelector<HTMLElement>('#status')!;
const inputs = [...form.querySelectorAll<HTMLInputElement>('input')];

function show(settings: Settings): void {
  for (const input of inputs) input.checked = settings[input.name as keyof Settings];
  const [enabled, ...rest] = inputs;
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
