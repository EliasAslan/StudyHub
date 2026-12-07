/**
 * One right-click menu for the whole website. A row calls
 * `openContextMenu(event, items)` from its contextmenu (or ⋯ click) handler;
 * ContextMenuHost (in the Shell) draws it. Items: see ContextMenu.svelte.
 *
 * The browser's own menu stays available: Shift+right-click, a right-click in
 * a text field, or while text is selected (to copy it). Phone mode keeps its
 * sheets and swipes, so a long press there is left alone.
 */
import { get, writable } from 'svelte/store';
import { mobileMode } from './mobile.js';

export const contextMenu = writable(null);

/** The element whose menu just closed: a press on the same ⋯ button closes the menu (on pointerdown) and must not reopen it (on click). */
let lastClosed = { from: null, at: 0 };

/** Should this event open our menu instead of the browser's? */
export function wantsContextMenu(event) {
  if (event.shiftKey || get(mobileMode)) return false;
  const target = event.target;
  if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return false;
  if (typeof window !== 'undefined' && window.getSelection?.()?.toString()) return false;
  return true;
}

/**
 * @param event  the contextmenu event (or a click on a ⋯ button)
 * @param items  menu items, or a function returning them
 */
export function openContextMenu(event, items, { label = 'Aktionen' } = {}) {
  if (event.type === 'contextmenu' && !wantsContextMenu(event)) return false;
  const list = (typeof items === 'function' ? items() : items) || [];
  if (!list.some((item) => !item.separator)) return false;
  event.preventDefault();
  event.stopPropagation();
  const from = event.currentTarget instanceof Element ? event.currentTarget : event.target;
  if (event.type !== 'contextmenu' && lastClosed.from === from && Date.now() - lastClosed.at < 400) {
    lastClosed = { from: null, at: 0 };
    return false;
  }
  let x = event.clientX;
  let y = event.clientY;
  // Keyboard (menu key) or a button: open below the element.
  if (event.type !== 'contextmenu' || (!x && !y)) {
    const r = from.getBoundingClientRect();
    x = r.left;
    y = r.bottom + 4;
  }
  contextMenu.set({ x, y, items: list, label, from, key: Date.now() });
  return true;
}

export function closeContextMenu({ byTrigger = false } = {}) {
  lastClosed = byTrigger ? { from: get(contextMenu)?.from || null, at: Date.now() } : { from: null, at: 0 };
  contextMenu.set(null);
}

/** Copy text to the clipboard; resolves to whether it worked. */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Svelte action: right-click on the element opens the menu.
 *   use:rowMenu={{ items: () => [...], label: 'Aktionen für …', enabled: true }}
 */
export function rowMenu(node, params) {
  let current = params;
  function handler(event) {
    if (!current || current.enabled === false) return;
    openContextMenu(event, current.items, { label: current.label });
  }
  node.addEventListener('contextmenu', handler);
  return {
    update(next) {
      current = next;
    },
    destroy() {
      node.removeEventListener('contextmenu', handler);
    },
  };
}
