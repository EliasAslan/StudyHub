import { describe, expect, it } from 'vitest';
import { DEFAULT_MODULE_ACCENT, freeModuleColor, moduleColorMap, moduleColor, MODULE_PALETTE, MODULE_SWATCHES } from '../src/lib/data/moduleColors.js';

describe('module colours', () => {
  it('uses the accent, else a stable palette colour by position', () => {
    const map = moduleColorMap([{ id: 'a', accent: '#123456' }, { id: 'b' }, { id: 'c', accent: '' }]);
    expect(moduleColor(map, 'a')).toBe('#123456');
    expect(moduleColor(map, 'b')).toBe(MODULE_PALETTE[1]);
    expect(moduleColor(map, 'c')).toBe(MODULE_PALETTE[2]);
  });
  it('treats the default accent as not chosen', () => {
    const map = moduleColorMap([{ id: 'a', accent: '#4F46E5' }]);
    expect(moduleColor(map, 'a')).toBe(MODULE_PALETTE[0]);
  });
  it('never gives a subject the colour another one was given by hand', () => {
    const map = moduleColorMap([{ id: 'a' }, { id: 'b', accent: MODULE_PALETTE[0] }, { id: 'c' }]);
    expect(new Set(map.values()).size).toBe(3);
    expect(moduleColor(map, 'b')).toBe(MODULE_PALETTE[0]);
  });
  it('a new subject starts with a free colour', () => {
    const modules = [{ id: 'a' }, { id: 'b', accent: MODULE_PALETTE[1] }];
    expect([...moduleColorMap(modules).values()]).not.toContain(freeModuleColor(modules));
    expect(freeModuleColor(MODULE_PALETTE.map((accent, i) => ({ id: `m${i}`, accent })))).toBe(MODULE_PALETTE[0]);
  });
  it('offers no colour that would count as not chosen', () => {
    expect(MODULE_SWATCHES.map((s) => s.value)).not.toContain(DEFAULT_MODULE_ACCENT);
  });
  it('falls back when there is no module', () => {
    const map = moduleColorMap([]);
    expect(moduleColor(map, null, 'x')).toBe('x');
    expect(moduleColor(map, 'missing', 'y')).toBe('y');
  });
});
