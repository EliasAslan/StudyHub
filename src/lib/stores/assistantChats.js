/**
 * The assistant's conversations. They live outside the page, so leaving it
 * loses nothing, and are kept in localStorage on this device only: never in
 * the app state, in backups or in the cloud.
 *
 * Shape: {currentId, list: [{id, title, updatedAt, messages}]}, newest first.
 */

import { derived, get, writable } from 'svelte/store';

export const CHATS_KEY = 'studyhub_ai_chats_v1';
const MAX_CHATS = 30;
const MAX_MESSAGES = 200;

const emptyChat = () => ({ id: `chat-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`, title: '', updatedAt: Date.now(), messages: [] });

/**
 * A message as it is after a reload: nothing runs any more and undo functions
 * are gone. Exported for tests.
 */
export function restoredMessage(message) {
  if (!message || typeof message !== 'object' || typeof message.role !== 'string') return null;
  const out = { ...message };
  if (out.pending) {
    out.pending = false;
    if (out.role === 'assistant') out.aborted = true;
  }
  if (out.role === 'activity') out.reads = Array.isArray(out.reads) ? out.reads : [];
  if (out.role === 'actions') {
    out.actions = Array.isArray(out.actions) ? out.actions : [];
    out.results = Array.isArray(out.results) ? out.results : [];
    if (out.status === 'pending' || out.status === 'running') out.status = out.status === 'pending' ? 'expired' : 'unknown';
  }
  return out;
}

export function normalizeChats(raw) {
  const list = (Array.isArray(raw?.list) ? raw.list : [])
    .filter((c) => c && typeof c.id === 'string' && Array.isArray(c.messages))
    .slice(0, MAX_CHATS)
    .map((c) => ({
      id: c.id,
      title: typeof c.title === 'string' ? c.title : '',
      updatedAt: Number(c.updatedAt) || 0,
      messages: c.messages.map(restoredMessage).filter(Boolean).slice(-MAX_MESSAGES),
    }));
  if (!list.length) list.push(emptyChat());
  return { currentId: list.some((c) => c.id === raw?.currentId) ? raw.currentId : list[0].id, list };
}

function read(text) {
  try {
    return normalizeChats(JSON.parse(text));
  } catch {
    return normalizeChats(null);
  }
}

function stored() {
  try {
    return localStorage.getItem(CHATS_KEY);
  } catch {
    return null;
  }
}

export const chats = writable(read(stored()));

/** The open conversation. */
export const currentChat = derived(chats, ($c) => $c.list.find((c) => c.id === $c.currentId) || $c.list[0]);

/** What was typed and pinned but not sent yet. */
export const composer = writable({ input: '', pinnedRefs: [] });

function save(value) {
  if (typeof localStorage === 'undefined') return;
  let list = value.list.filter((c) => c.messages.length);
  // Storage is shared with the app data: when it is full, old chats give way.
  for (;;) {
    try {
      if (list.length) localStorage.setItem(CHATS_KEY, JSON.stringify({ currentId: value.currentId, list }));
      else localStorage.removeItem(CHATS_KEY);
      return;
    } catch {
      if (!list.length) return;
      list = list.slice(0, Math.floor(list.length / 2));
    }
  }
}

// Answers may arrive in many small pieces: write at most a few times a second.
let saveTimer = null;
export function flushChats() {
  clearTimeout(saveTimer);
  saveTimer = null;
  save(get(chats));
}

function change(fn) {
  chats.update(fn);
  if (!saveTimer) saveTimer = setTimeout(flushChats, 300);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => saveTimer && flushChats());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveTimer && flushChats());
}

/** Change the messages of one conversation; it moves to the top of the list. */
export function updateMessages(chatId, fn) {
  change((all) => {
    const chat = all.list.find((c) => c.id === chatId);
    if (!chat) return all;
    const messages = fn(chat.messages).slice(-MAX_MESSAGES);
    const first = messages.find((m) => m.role === 'user')?.text || '';
    const next = { ...chat, messages, title: chat.title || first.replace(/\s+/g, ' ').trim().slice(0, 60), updatedAt: Date.now() };
    return { ...all, list: [next, ...all.list.filter((c) => c.id !== chatId)] };
  });
}

/** Start an empty conversation; an empty one that is there already is reused. */
export function startChat() {
  change((all) => {
    const chat = all.list.find((c) => !c.messages.length) || emptyChat();
    return { currentId: chat.id, list: [chat, ...all.list.filter((c) => c.id !== chat.id)].slice(0, MAX_CHATS) };
  });
  composer.set({ input: '', pinnedRefs: [] });
}

export function openChat(id) {
  change((all) => (all.list.some((c) => c.id === id) ? { ...all, currentId: id } : all));
}

export function deleteChat(id) {
  change((all) => normalizeRest(all, all.list.filter((c) => c.id !== id)));
}

function normalizeRest(all, list) {
  const rest = list.length ? list : [emptyChat()];
  return { currentId: rest.some((c) => c.id === all.currentId) ? all.currentId : rest[0].id, list: rest };
}

export function deleteAllChats() {
  chats.set(normalizeChats(null));
  composer.set({ input: '', pinnedRefs: [] });
  flushChats();
}

/** Another tab wrote its conversations: take them over instead of overwriting them. */
export function adoptStoredChats(text) {
  const next = read(text);
  const open = get(chats).currentId;
  chats.set({ ...next, currentId: next.list.some((c) => c.id === open) ? open : next.currentId });
}
