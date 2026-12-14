/**
 * The two changelogs (website: CHANGELOG.md, desktop app:
 * desktop/companion/CHANGELOG.md) as data for the "Was ist neu" view.
 *
 * Format of both files: a "## X.Y.Z" heading per version, newest first, an
 * optional "_TT.MM.JJJJ_" line under it, then "- " bullets whose wrapped lines
 * are indented. Inline: **bold**, `code` and [text](url) (shown as text).
 */

/** Parses a changelog into [{ version, date, items: [[{ text, bold?, code? }]] }]. Pure. */
export function parseChangelog(markdown) {
  const versions = [];
  let current = null;
  let item = null;
  for (const raw of String(markdown || '').replace(/\r/g, '').split('\n')) {
    const heading = /^##\s+(\d+\.\d+\.\d+)\s*$/.exec(raw);
    if (heading) {
      current = { version: heading[1], date: '', items: [] };
      versions.push(current);
      item = null;
      continue;
    }
    if (!current) continue;
    const date = /^_(\d{2}\.\d{2}\.\d{4})_\s*$/.exec(raw.trim());
    if (date && !current.items.length) {
      current.date = date[1];
      continue;
    }
    const bullet = /^-\s+(.*)$/.exec(raw);
    if (bullet) {
      item = bullet[1];
      current.items.push(item);
    } else if (item !== null && /^\s+\S/.test(raw)) {
      item += ` ${raw.trim()}`;
      current.items[current.items.length - 1] = item;
    } else if (!raw.trim()) {
      item = null;
    }
  }
  for (const v of versions) v.items = v.items.map(inlineParts);
  return versions;
}

/** Splits a line into plain, bold and code parts; links keep their text. Pure. */
export function inlineParts(line) {
  const text = String(line).replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  const parts = [];
  const re = /\*\*(.+?)\*\*|`([^`]+)`/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push(m[1] !== undefined ? { text: m[1], bold: true } : { text: m[2], code: true });
    last = re.lastIndex;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** -1, 0 or 1 for two "X.Y.Z" versions. Pure. */
export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}
