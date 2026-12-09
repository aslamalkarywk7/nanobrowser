// The chrome tab host against a gone tab: Chrome rejects with "No tab with given id N."
// when a tab closes mid-operation. That race is expected; genuine errors still propagate.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chromeTabHost, isNoTabError, tabGoneError } from '../chrome-host';

const gone = () => new Error('No tab with given id 724440665.');

function installChrome(overrides: {
  update?: ReturnType<typeof vi.fn>;
  remove?: ReturnType<typeof vi.fn>;
  get?: ReturnType<typeof vi.fn>;
}) {
  const onUpdated = { addListener: vi.fn(), removeListener: vi.fn() };
  (globalThis as { chrome?: unknown }).chrome = {
    tabs: {
      get: overrides.get ?? vi.fn(async () => ({ id: 7, windowId: 1, url: 'https://example.com/', title: 'Example', active: true, status: 'complete' })),
      update: overrides.update ?? vi.fn(async () => ({ id: 7, windowId: 1 })),
      remove: overrides.remove ?? vi.fn(async () => undefined),
      onUpdated,
    },
  };
  return onUpdated;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('isNoTabError / tabGoneError', () => {
  it('recognises only the gone-tab rejection', () => {
    expect(isNoTabError(gone())).toBe(true);
    expect(isNoTabError(new Error('some other failure'))).toBe(false);
    expect(isNoTabError('No tab with given id 7.')).toBe(false);
    expect(isNoTabError(undefined)).toBe(false);
  });

  it('names the tab and points at tabs list', () => {
    const err = tabGoneError(724440665);
    expect(err.code).toBe('TAB_NOT_IN_SESSION');
    expect(err.message).toContain('724440665');
    expect(err.message).toContain('tabs list');
  });
});

describe('chromeTabHost with a tab that closes mid-operation', () => {
  it('activate: a gone tab becomes TAB_NOT_IN_SESSION, other errors propagate', async () => {
    installChrome({ update: vi.fn(async () => { throw gone(); }) });
    await expect(chromeTabHost.activate(724440665)).rejects.toMatchObject({ code: 'TAB_NOT_IN_SESSION' });

    installChrome({ update: vi.fn(async () => { throw new Error('Extension context invalidated.'); }) });
    await expect(chromeTabHost.activate(7)).rejects.toThrow('Extension context invalidated.');
  });

  it('close: already-gone is success, other errors propagate', async () => {
    installChrome({ remove: vi.fn(async () => { throw gone(); }) });
    await expect(chromeTabHost.close(724440665)).resolves.toBeUndefined();

    installChrome({ remove: vi.fn(async () => { throw new Error('cannot remove'); }) });
    await expect(chromeTabHost.close(7)).rejects.toThrow('cannot remove');
  });

  it('get: a gone tab reads as null, never a rejection', async () => {
    installChrome({ get: vi.fn(async () => { throw gone(); }) });
    await expect(chromeTabHost.get(724440665)).resolves.toBeNull();
  });

  it('load: a tab closing during navigation rejects as TAB_NOT_IN_SESSION, not TIMEOUT', async () => {
    installChrome({ update: vi.fn(async () => { throw gone(); }) });
    await expect(chromeTabHost.load!(724440665, 'https://example.com/', 5_000)).rejects.toMatchObject({
      code: 'TAB_NOT_IN_SESSION',
    });
  });

  it('load: a genuine update failure is not dressed up as a gone tab', async () => {
    installChrome({ update: vi.fn(async () => { throw new Error('Cannot access a chrome:// URL'); }) });
    await expect(chromeTabHost.load!(7, 'chrome://settings', 5_000)).rejects.toThrow('Cannot access a chrome:// URL');
  });

  it('setDiscardable: a gone tab is quietly ignored (best-effort)', async () => {
    installChrome({ update: vi.fn(async () => { throw gone(); }) });
    await expect(chromeTabHost.setDiscardable!(724440665, true)).resolves.toBeUndefined();
  });
});
