import { describe, expect, it, vi } from 'vitest';
import { loadView, reloadForNewVersion } from '../src/lib/services/appUpdate.js';

function memoryStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) };
}

describe('app update after a deploy', () => {
  it('reloads once, then not again within 30 s', () => {
    const store = memoryStore();
    const reload = vi.fn();
    expect(reloadForNewVersion({ now: 1_000, store, reload })).toBe(true);
    expect(reloadForNewVersion({ now: 20_000, store, reload })).toBe(false);
    expect(reloadForNewVersion({ now: 40_000, store, reload })).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('returns the view when the first load works', async () => {
    const view = { default: 'X' };
    await expect(loadView(async () => view)).resolves.toBe(view);
  });

  it('tries a failed chunk once more before reloading', async () => {
    const view = { default: 'X' };
    const loader = vi.fn().mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module')).mockResolvedValue(view);
    const reload = vi.fn(() => true);
    await expect(loadView(loader, { wait: async () => {}, reload })).resolves.toBe(view);
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the page when the chunk stays missing', async () => {
    const loader = vi.fn().mockRejectedValue(new Error('Failed to fetch dynamically imported module'));
    const reload = vi.fn(() => true);
    const result = loadView(loader, { wait: async () => {}, reload });
    let settled = false;
    result.then(() => (settled = true), () => (settled = true));
    await new Promise((r) => setTimeout(r, 10));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(settled).toBe(false);
  });

  it('shows the error card when it just reloaded (no loop)', async () => {
    const loader = vi.fn().mockRejectedValue(new Error('offline'));
    await expect(loadView(loader, { wait: async () => {}, reload: () => false })).rejects.toThrow('offline');
  });
});
