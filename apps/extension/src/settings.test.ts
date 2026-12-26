import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const start = vi.fn();
const stop = vi.fn();
vi.mock('./page.js', () => ({ createPageFixer: () => ({ start, stop }) }));

let read: () => Promise<Record<string, unknown>>;
let changed: (changes: object, area: string) => void = () => {};

describe('settings that cannot be read', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    start.mockClear();
    stop.mockClear();
    vi.stubGlobal('document', {});
    vi.stubGlobal('chrome', { storage: {
      local: { get: () => read(), set: async () => {} },
      onChanged: { addListener: (listener: typeof changed) => { changed = listener; } }
    } });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('uses the defaults on a first run', async () => {
    read = async () => ({});
    await import('./content.js');
    await vi.runAllTimersAsync();
    expect(start).toHaveBeenCalledExactlyOnceWith({ text: true, field: true });
  });

  it('does not turn itself on after a failed read', async () => {
    read = async () => ({ enabled: false, searchBox: false });
    await import('./content.js');
    await vi.runAllTimersAsync();
    expect(stop).toHaveBeenCalledTimes(1);
    read = async () => { throw new Error('storage'); };
    changed({}, 'local');
    await vi.runAllTimersAsync();
    expect(start).not.toHaveBeenCalled();
  });

  it('tries again, and applies the setting once it can be read', async () => {
    let failures = 2;
    read = async () => { if (failures-- > 0) throw new Error('storage'); return { enabled: true, searchBox: false }; };
    await import('./content.js');
    await vi.runAllTimersAsync();
    expect(start).toHaveBeenCalledExactlyOnceWith({ text: true, field: false });
  });

  it('ignores an older read that answers last', async () => {
    const answers: Array<(value: Record<string, unknown>) => void> = [];
    read = () => new Promise((done) => { answers.push(done); });
    await import('./content.js');
    changed({}, 'local');
    answers[1]!({ enabled: false });
    await vi.runAllTimersAsync();
    answers[0]!({ enabled: true });
    await vi.runAllTimersAsync();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });
});
