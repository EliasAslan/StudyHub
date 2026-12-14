import { describe, expect, it } from 'vitest';
import { moduleColorMap, moduleColor, MODULE_PALETTE } from '../src/lib/data/moduleColors.js';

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
  it('falls back when there is no module', () => {
    const map = moduleColorMap([]);
    expect(moduleColor(map, null, 'x')).toBe('x');
    expect(moduleColor(map, 'missing', 'y')).toBe('y');
  });
});
