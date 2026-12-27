import { describe, it, expect } from 'vitest';
import { accentTokens, accentCss, contrast, isCustomAccent } from '../src/lib/data/accentColor.js';

const samples = ['#ffffff', '#000000', '#ffff00', '#00ff00', '#0000ff', '#ff0000', '#ff69b4', '#808080', '#0f766e', '#c0ffee', '#123456'];

describe('own accent colour', () => {
  it.each(samples)('%s stays readable in light and dark', (hex) => {
    const { light, dark } = accentTokens(hex);
    for (const t of [light, dark]) {
      expect(contrast(t.ink, t.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.strong, t.soft)).toBeGreaterThanOrEqual(4.5);
    }
    // Coloured text on the busiest surfaces of the looks.
    expect(contrast(light.strong, '#e7e5df')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark.accent, '#2b2a26')).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps a colour that is already readable', () => {
    expect(accentTokens('#0f766e').light.accent).toBe('#0f766e');
  });

  it('accepts only full hex colours', () => {
    expect(isCustomAccent('#0f766e')).toBe(true);
    for (const bad of ['blue', '#fff', '', null, '#12345g', '#123456;}']) expect(isCustomAccent(bad)).toBe(false);
  });

  it('covers both themes', () => expect(accentCss('#0f766e')).toMatch(/\[data-accent="custom"\].*\[data-theme="dark"\]\[data-accent="custom"\]/));
});
