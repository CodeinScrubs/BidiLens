import type { PageFixerOptions } from './page.js';

/** What the user can change in the popup. Kept on this device only. */
export interface Settings {
  enabled: boolean;
  searchBox: boolean;
}

export const DEFAULT_SETTINGS: Settings = { enabled: true, searchBox: true };

interface StorageArea {
  get(keys: Settings): Promise<Partial<Record<keyof Settings, unknown>>>;
  set(items: Partial<Settings>): Promise<void>;
}

/** The part of the extension API that is used here. Firefox has it too. */
declare const chrome: {
  storage: {
    local: StorageArea;
    onChanged: { addListener(listener: (changes: object, area: string) => void): void };
  };
};

/** Null when the browser cannot read them. The user may have turned a switch off. */
export async function loadSettings(): Promise<Settings | null> {
  try {
    const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
    const settings = { ...DEFAULT_SETTINGS };
    for (const key of Object.keys(settings) as (keyof Settings)[]) {
      if (typeof stored[key] === 'boolean') settings[key] = stored[key];
    }
    return settings;
  } catch {
    return null;
  }
}

export async function saveSetting(key: keyof Settings, value: boolean): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export function onSettingsChanged(listener: () => void): void {
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') listener();
  });
}

export function toPageOptions(settings: Settings): PageFixerOptions | null {
  if (!settings.enabled) return null;
  return { text: true, field: settings.searchBox };
}
