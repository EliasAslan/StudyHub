/**
 * Browser-only backup helpers. Kept out of the store so the store stays
 * DOM-free for Node tests.
 *
 * Two formats:
 *  - .json: all data, no files (as before; small, readable).
 *  - .zip: data.json plus every attachment file and a files.json index,
 *    so PDFs and photos survive a browser reset or a new computer.
 */

import { exportBackup, importBackup, getState } from '../stores/app.js';
import { listAllAttachments, saveAttachment } from './attachments.js';
import { zipFiles, unzipFiles, textOf } from './zip.js';

function stamp(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function backupFilename(now = new Date(), ext = 'json') {
  return `study-hub-backup-${stamp(now)}.${ext}`;
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadBackup() {
  const json = exportBackup();
  download(new Blob([json], { type: 'application/json' }), backupFilename());
}

/** Safe file name inside the archive. */
function entryName(record) {
  const clean = String(record.name || 'datei').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120);
  return `files/${record.id}/${clean}`;
}

/** Everything, files included, as one .zip. Returns {files, bytes}. */
export async function downloadFullBackup() {
  const json = exportBackup();
  const records = await listAllAttachments();
  const index = [];
  const entries = [{ name: 'data.json', data: json }];
  for (const r of records) {
    if (!r?.blob) continue;
    const data = new Uint8Array(await r.blob.arrayBuffer());
    const name = entryName(r);
    entries.push({ name, data });
    index.push({ id: r.id, ownerId: r.ownerId || null, name: r.name, type: r.type, size: r.size, createdAt: r.createdAt, path: name });
  }
  entries.push({ name: 'files.json', data: JSON.stringify({ version: 1, files: index }, null, 2) });
  const zip = zipFiles(entries);
  download(new Blob([zip], { type: 'application/zip' }), backupFilename(new Date(), 'zip'));
  return { files: index.length, bytes: zip.length };
}

/**
 * Import a .json or .zip backup. For a zip, the data is imported first (with
 * a restore point), then the files are written back to this device.
 */
export async function importBackupFile(file) {
  const isZip = /\.zip$/i.test(file.name) || file.type === 'application/zip';
  if (!isZip) return { ...importBackup(await file.text()), files: 0 };
  const entries = unzipFiles(new Uint8Array(await file.arrayBuffer()));
  const dataEntry = entries.find((e) => e.name === 'data.json');
  if (!dataEntry) return { success: false, error: 'Im ZIP fehlt data.json.' };
  const indexEntry = entries.find((e) => e.name === 'files.json');
  let index = [];
  if (indexEntry) {
    try {
      const parsed = JSON.parse(textOf(indexEntry));
      if (!parsed || typeof parsed !== 'object' || (parsed.files != null && !Array.isArray(parsed.files))) {
        return { success: false, error: 'Im ZIP ist files.json ungültig.' };
      }
      index = parsed.files || [];
    } catch {
      return { success: false, error: 'Im ZIP ist files.json beschädigt.' };
    }
  }
  const result = importBackup(textOf(dataEntry));
  if (!result.success) return result;
  const byPath = new Map(entries.map((e) => [e.name, e]));
  let restored = 0;
  let failed = 0;
  for (const meta of index) {
    const entry = byPath.get(meta.path);
    if (!entry) {
      failed += 1;
      continue;
    }
    try {
      const blob = new File([entry.data], meta.name || 'datei', { type: meta.type || 'application/octet-stream' });
      await saveAttachment(blob, { ownerId: meta.ownerId, id: meta.id, createdAt: meta.createdAt });
      restored += 1;
    } catch {
      failed += 1;
    }
  }
  return { ...result, files: restored, failedFiles: failed };
}

/** All attachments with where they are used, for the files overview. */
export async function attachmentOverview() {
  const records = await listAllAttachments().catch(() => []);
  const state = getState();
  const owners = new Map();
  for (const n of state.notes || []) owners.set(n.id, { kind: 'note', id: n.id, title: n.title || 'Notiz', moduleId: n.moduleId });
  for (const m of state.modules || []) owners.set(m.id, { kind: 'module', id: m.id, title: m.title || m.code, moduleId: m.id });
  return records
    .map(({ blob, ...meta }) => ({ ...meta, owner: owners.get(meta.ownerId) || null }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}
