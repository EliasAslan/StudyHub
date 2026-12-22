/**
 * Entf (Delete) or Rücktaste (Backspace) without modifiers, pressed outside a
 * text field: the calendar deletes the entry that is open or focused.
 */
export function isDeleteKey(event) {
  if (event.key !== 'Delete' && event.key !== 'Backspace') return false;
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const t = event.target;
  if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return false;
  return true;
}
