import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { compareVersions, inlineParts, parseChangelog } from '../src/lib/data/changelog.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('changelog', () => {
  it('parses versions, dates and wrapped bullets', () => {
    const md = '# Titel\n\nIntro\n\n## 1.2.0\n\n_14.12.2026_\n\n- **Neu:** eins\n  weiter\n- zwei\n\n## 1.1.0\n\n- alt\n';
    const [a, b] = parseChangelog(md);
    expect(a.version).toBe('1.2.0');
    expect(a.date).toBe('14.12.2026');
    expect(a.items).toEqual([[{ text: 'Neu:', bold: true }, { text: ' eins weiter' }], [{ text: 'zwei' }]]);
    expect(b).toMatchObject({ version: '1.1.0', date: '' });
  });

  it('keeps link text and marks code', () => {
    expect(inlineParts('Siehe [Doku](docs/x.md) und `npm run`')).toEqual([{ text: 'Siehe Doku und ' }, { text: 'npm run', code: true }]);
  });

  it('compares versions numerically', () => {
    expect(compareVersions('2.10.0', '2.9.1')).toBe(1);
    expect(compareVersions('1.3.3', '1.3.3')).toBe(0);
    expect(compareVersions('1.0.0', '1.0.1')).toBe(-1);
  });

  it('both real changelogs are newest first, dated, and match package.json', () => {
    const pkg = JSON.parse(read('package.json'));
    const app = JSON.parse(read('desktop/companion/package.json'));
    for (const [file, version] of [['CHANGELOG.md', pkg.version], ['desktop/companion/CHANGELOG.md', app.version]]) {
      const list = parseChangelog(read(file));
      expect(list[0].version, file).toBe(version);
      for (let i = 1; i < list.length; i++) expect(compareVersions(list[i - 1].version, list[i].version), file).toBe(1);
      for (const v of list) {
        expect(v.date, `${file} ${v.version}`).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
        expect(v.items.length, `${file} ${v.version}`).toBeGreaterThan(0);
      }
    }
  });
});
