import { describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { calendarLinks, connectedProviders, mirroredCount, syncProvider } from '../src/lib/services/calendarSync/index.js';
import { pickCalendar } from '../src/lib/services/calendarSync/google.js';

describe('calendar links', () => {
  it('lists connected providers in display order and counts mirrored entries', () => {
    const links = {
      google: { connected: false, mapping: {} },
      outlook: { connected: true, mapping: { a: { remoteId: '1' }, b: { remoteId: '2' } } },
    };
    expect(connectedProviders(links)).toEqual(['outlook']);
    expect(mirroredCount(links.outlook)).toBe(2);
    expect(mirroredCount(undefined)).toBe(0);
  });

  it('waits for one click instead of showing an error when a background sync has no sign-in', async () => {
    calendarLinks.update((all) => ({ ...all, google: { ...all.google, connected: true, calendarId: 'cal' } }));
    // No browser: Google sign-in cannot load, as after a reload without a token.
    const result = await syncProvider('google', () => ({}), { interactive: false });
    expect(result).toEqual({ needsAuth: true });
    const link = get(calendarLinks).google;
    expect(link).toMatchObject({ pending: true, needsConfirm: true, lastError: '' });
  });
});

describe('Study Hub calendar in Google', () => {
  it('reuses an existing calendar and marks the other copies for removal', () => {
    expect(pickCalendar(['a', 'b', 'c'], 'b')).toEqual({ keep: 'b', extra: ['a', 'c'] });
    expect(pickCalendar(['a', 'b'], 'gone')).toEqual({ keep: 'a', extra: ['b'] });
    expect(pickCalendar(['a'], '')).toEqual({ keep: 'a', extra: [] });
    expect(pickCalendar([], 'x')).toEqual({ keep: '', extra: [] });
  });
});
