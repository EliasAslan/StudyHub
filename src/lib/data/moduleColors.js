/**
 * One colour per subject (module), used everywhere a subject is marked. A
 * module's own accent wins; modules without one get a colour from this palette
 * by their position, and never one that another subject was given by hand.
 */
export const MODULE_PALETTE = ['#2563eb', '#16a34a', '#d97706', '#db2777', '#7c3aed', '#0891b2', '#dc2626', '#65a30d'];
/** The accent every new module gets; it means "no colour chosen yet". */
export const DEFAULT_MODULE_ACCENT = '#4f46e5';

/** What the colour choice offers. DEFAULT_MODULE_ACCENT must not be in here. */
export const MODULE_SWATCHES = [
  { value: '#2563eb', label: 'Blau' },
  { value: '#0891b2', label: 'Türkis' },
  { value: '#0f766e', label: 'Petrol' },
  { value: '#16a34a', label: 'Grün' },
  { value: '#65a30d', label: 'Limette' },
  { value: '#b45309', label: 'Bernstein' },
  { value: '#ea580c', label: 'Orange' },
  { value: '#dc2626', label: 'Rot' },
  { value: '#db2777', label: 'Pink' },
  { value: '#7c3aed', label: 'Lila' },
  { value: '#4338ca', label: 'Indigo' },
  { value: '#57534e', label: 'Grau' },
];

function chosen(accent) {
  return accent && String(accent).toLowerCase() !== DEFAULT_MODULE_ACCENT ? accent : '';
}

export function moduleColorMap(modules = []) {
  const map = new Map();
  const size = MODULE_PALETTE.length;
  const taken = new Set(modules.map((m) => (chosen(m?.accent) || chosen(m?.color) || '').toLowerCase()).filter(Boolean));
  modules.forEach((m, i) => {
    if (!m?.id) return;
    const own = chosen(m.accent) || chosen(m.color);
    if (own) {
      map.set(m.id, own);
      return;
    }
    let color = MODULE_PALETTE[i % size];
    for (let step = 0; step < size; step += 1) {
      const candidate = MODULE_PALETTE[(i + step) % size];
      if (!taken.has(candidate)) {
        color = candidate;
        break;
      }
    }
    taken.add(color);
    map.set(m.id, color);
  });
  return map;
}

/** A colour for a new module that no other one shows yet, while there are any. */
export function freeModuleColor(modules = []) {
  const shown = new Set([...moduleColorMap(modules).values()].map((c) => c.toLowerCase()));
  return MODULE_PALETTE.find((c) => !shown.has(c)) || MODULE_PALETTE[modules.length % MODULE_PALETTE.length];
}

/** The colour of a module id, or `fallback` when there is none. */
export function moduleColor(map, id, fallback = null) {
  return (id && map.get(id)) || fallback;
}
