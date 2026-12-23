import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { LOOKS } from '../src/lib/data/looks.js';
import { ACCENTS } from '../src/lib/stores/app.js';

const css = readFileSync('src/looks.css', 'utf8');
const base = readFileSync('src/app.css', 'utf8');

function tokens(source, selector) {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) return null;
  const block = source.slice(start, source.indexOf('\n}', start));
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1], m[2]]));
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('looks', () => {
  for (const look of LOOKS) {
    for (const dark of [false, true]) {
      it(`${look.id} ${dark ? 'dark' : 'light'}: text is readable on every surface`, () => {
        const root = dark ? tokens(base, '[data-theme="dark"]') : tokens(base, ':root');
        const own = look.id === 'stein' ? {} : tokens(css, `${dark ? '[data-theme="dark"]' : '\n'}[data-look="${look.id}"]`);
        expect(own).not.toBeNull();
        const t = { ...root, ...own };
        for (const surface of ['--frame', '--surface', '--surface-2', '--chrome-neutral', '--chrome-cal']) {
          for (const ink of ['--ink', '--ink-2', '--ink-3']) {
            expect(contrast(t[ink], t[surface]), `${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
          }
        }
        // In the dark the sidebar is the nearer, lighter layer.
        if (dark) expect(luminance(t['--chrome-neutral'])).toBeGreaterThan(luminance(t['--frame']));
      });
    }
    it(`${look.id} brings an accent that exists`, () => expect(ACCENTS).toContain(look.accent));
  }
});
