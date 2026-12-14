/**
 * One colour per subject (module), used by the calendar. A module's own
 * accent wins; modules without one get a fixed colour from this palette by
 * their position, so the same subject always looks the same.
 */
export const MODULE_PALETTE = ['#2563eb', '#16a34a', '#d97706', '#db2777', '#7c3aed', '#0891b2', '#dc2626', '#65a30d'];
/** The accent every new module gets; it means "no colour chosen yet". */
export const DEFAULT_MODULE_ACCENT = '#4f46e5';

function chosen(accent) {
  return accent && String(accent).toLowerCase() !== DEFAULT_MODULE_ACCENT ? accent : '';
}

export function moduleColorMap(modules = []) {
  const map = new Map();
  modules.forEach((m, i) => {
    if (m?.id) map.set(m.id, chosen(m.accent) || chosen(m.color) || MODULE_PALETTE[i % MODULE_PALETTE.length]);
  });
  return map;
}

/** The colour of a module id, or `fallback` when there is none. */
export function moduleColor(map, id, fallback = null) {
  return (id && map.get(id)) || fallback;
}
