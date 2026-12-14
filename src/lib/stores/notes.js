/**
 * Derived note helpers. The link index is built once per state
 * change and reused by every link in reading mode / connections.
 */
import { derived } from 'svelte/store';
import { persistedStore } from './viewPrefs.js';
import { appState } from './app.js';
import { linkIndex, outgoingLinks, backlinks, unlinkedMentions } from '../data/wikiLinks.js';

export const noteLinkIndex = derived(appState, ($s) => linkIndex($s));

export const noteConnections = derived([appState, noteLinkIndex], ([$s, index]) => ({
  outgoing: (noteId) => outgoingLinks($s, noteId, index),
  backlinks: (noteId) => backlinks($s, noteId),
  mentions: (noteId) => unlinkedMentions($s, noteId),
}));

/**
 * Favourite notes: a list of ids kept on this device. Notes in the cloud
 * have no column for it, so favourites do not travel between devices.
 */
export const noteFavorites = persistedStore('studyhub_note_favorites', []);

export function toggleNoteFavorite(id) {
  if (!id) return false;
  let on = false;
  noteFavorites.update((list) => {
    const ids = Array.isArray(list) ? list : [];
    on = !ids.includes(id);
    return on ? [...ids, id] : ids.filter((x) => x !== id);
  });
  return on;
}
