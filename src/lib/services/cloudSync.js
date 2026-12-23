/**
 * Neon sync for the v3 schema.
 *
 * Local state is always the datastore. Sync is best-effort: merge the cloud
 * into the local state with last-write-wins, then upload the merged result.
 * Nothing here writes localStorage; the caller applies the merged state.
 */

import { listUserRows, upsertUserRows } from './neonData.js';
import { mergeTimetables } from '../data/timetables.js';
import {
  UPLOAD_ORDER,
  TABLE_FOR_COLLECTION,
  toCloudDataset,
  fromCloudDataset,
  fromRow,
  isEmptyDataset,
  countDataset,
  CLOUD_LEVEL,
  LEVEL_2_TABLES,
  LEVEL_3_COLUMNS,
  rowForLevel,
} from './cloudMap.js';

export const CLOUD_UID_KEY = 'studyhub_cloud_uid_v1';
export const EXPECTED_TABLES = Object.freeze(Object.values(TABLE_FOR_COLLECTION));
/** Tables every cloud has; the level-2 ones may be missing on an older schema. */
export const REQUIRED_TABLES = Object.freeze(EXPECTED_TABLES.filter((t) => !LEVEL_2_TABLES.includes(t)));

/** True when the Data API says the table does not exist (older schema). */
export function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const status = Number(error.status || error.statusCode || 0);
  const msg = String(error.message || '');
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    status === 404 ||
    /relation .* does not exist|could not find the table|schema cache/i.test(msg)
  );
}

/**
 * Schema level of a fetched dataset: 2 when every level-2 table answered, 3
 * when a row shows the level-3 columns. An empty account shows no columns and
 * counts as 2 until its first settings row is there.
 */
export function cloudLevelOf(tables) {
  if (!LEVEL_2_TABLES.every((t) => Array.isArray(tables?.[t]))) return 1;
  const shows = Object.entries(LEVEL_3_COLUMNS).some(([table, columns]) =>
    (tables[table] || []).some((row) => columns.every((c) => Object.hasOwn(row || {}, c))),
  );
  return shows ? CLOUD_LEVEL : 2;
}

const ENTITY_COLLECTIONS = UPLOAD_ORDER.filter((c) => c !== 'settings');
const CHILD_COLLECTIONS = Object.freeze(['topics', 'notes', 'homework', 'exams', 'links', 'lessons']);

export function recordsEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return a === b;
  if (typeof a !== 'object') return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!recordsEqual(a[i], b[i])) return false;
    }
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) if (!Object.hasOwn(b, k)) return false;
  for (const k of keysA) if (!recordsEqual(a[k], b[k])) return false;
  return true;
}

function readUidKey() {
  try {
    return globalThis.localStorage?.getItem(CLOUD_UID_KEY) ?? null;
  } catch {
    return null;
  }
}

function writeUidKey(uid) {
  try {
    if (!globalThis.localStorage) return false;
    if (uid === null || uid === undefined) globalThis.localStorage.removeItem(CLOUD_UID_KEY);
    else globalThis.localStorage.setItem(CLOUD_UID_KEY, String(uid));
    return true;
  } catch {
    return false;
  }
}

export function getLastSyncedUid() {
  return readUidKey();
}

export function setLastSyncedUid(uid) {
  writeUidKey(uid);
}

export function clearLastSyncedUid() {
  writeUidKey(null);
}

export async function getSessionUserId(client) {
  if (!client?.auth?.getUser) throw new TypeError('A Neon client is required.');
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  const uid = data?.user?.id;
  if (!uid) throw new Error('Bitte melde dich zuerst bei Neon an.');
  return uid;
}

export function checkAccountBinding(currentUid, localState) {
  const lastUid = getLastSyncedUid();
  if (!lastUid) return { status: 'first', lastUid: null, currentUid };
  if (lastUid === currentUid) return { status: 'ok', lastUid, currentUid };
  return {
    status: isEmptyDataset(localState) ? 'switch-empty' : 'mismatch',
    lastUid,
    currentUid,
  };
}

export function describeConflict(localState, cloudState) {
  return {
    localEmpty: isEmptyDataset(localState),
    cloudEmpty: isEmptyDataset(cloudState),
    bothNonEmpty: !isEmptyDataset(localState) && !isEmptyDataset(cloudState),
    localCounts: countDataset(localState),
    cloudCounts: countDataset(cloudState),
  };
}

/** Fetch every table in parallel. Pass the session uid to skip per-table lookups. */
export async function fetchCloudDataset(client, uid = null, tableNames = EXPECTED_TABLES) {
  const userId = uid || (await getSessionUserId(client));
  const entries = await Promise.all(
    tableNames.map(async (table) => {
      try {
        return [table, await listUserRows(client, table, userId)];
      } catch (error) {
        // A level-2 table on an older cloud: sync the rest, keep these local.
        if (LEVEL_2_TABLES.includes(table) && isMissingTableError(error)) return [table, null];
        throw error;
      }
    }),
  );
  const tables = Object.fromEntries(entries);
  if (tableNames === EXPECTED_TABLES) validateCloudDatasetShape(tables);
  return tables;
}

export function validateCloudDatasetShape(tables) {
  if (!tables || typeof tables !== 'object') throw new Error('Cloud-Daten sind ungültig.');
  for (const table of EXPECTED_TABLES) {
    if (LEVEL_2_TABLES.includes(table) && tables[table] === null) continue;
    if (!Array.isArray(tables[table])) {
      throw new Error(`Cloud-Daten sind unvollständig (Tabelle fehlt: ${table}).`);
    }
    if (table === 'user_settings') continue;
    for (const row of tables[table]) {
      if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !row.id) {
        throw new Error(`Cloud-Daten sind ungültig (Tabelle ${table} enthält Zeile ohne id).`);
      }
    }
  }
  return true;
}

function itemTimestamp(item) {
  return typeof item?.updatedAt === 'number' ? item.updatedAt : 0;
}

function tombstoneKey(collection, id) {
  return `${collection}\u0000${id}`;
}

/**
 * Soft-deleted module and topic rows still need their parent id: the
 * database keeps program_id / module_id NOT NULL with a foreign key. Carry
 * the parent on the tombstone so the delete can always be uploaded.
 */
function parentFields(collection, ...sources) {
  const key = collection === 'modules' ? 'programId' : collection === 'topics' ? 'moduleId' : null;
  if (!key) return {};
  for (const source of sources) {
    if (source && typeof source[key] === 'string' && source[key]) return { [key]: source[key] };
  }
  return {};
}

function makeTombstone(collection, id, deletedAt, ...sources) {
  return { collection, id, deletedAt, ...parentFields(collection, ...sources) };
}

/** Settings the user_settings table actually stores. */
export const SYNCED_SETTINGS = Object.freeze([
  'theme',
  'navCollapsed',
  'email',
  'emailReminders',
  'lastExportAt',
  'changeCount',
  'currentProgramId',
  'dayStartsAt',
  'dayEndsAt',
  'freeDays',
  'timetables',
  'updatedAt',
]);

/**
 * Newer cloud settings win only for the fields the cloud stores. Everything
 * else (accent, reminder day, focus-only, widget autosave, …) stays as this
 * device has it instead of silently resetting to defaults. The cloud only
 * knows light/dark, so a local "system" theme is kept.
 */
export function mergeCloudSettings(localSettings = {}, cloudSettings = {}) {
  const next = { ...localSettings };
  for (const key of SYNCED_SETTINGS) {
    if (Object.hasOwn(cloudSettings, key)) next[key] = cloudSettings[key];
  }
  if (localSettings.theme === 'system') next.theme = 'system';
  return next;
}

/**
 * Pure merge: cloud is source of truth, local is offline cache.
 * A live record newer than a tombstone revives it (undo/restore wins).
 */
export function mergeStates(localState = {}, cloudState = {}) {
  const localTombstones = new Map(
    (localState.tombstones || []).map((t) => [tombstoneKey(t.collection, t.id), t]),
  );
  const cloudTombstones = new Map(
    (cloudState.tombstones || []).map((t) => [tombstoneKey(t.collection, t.id), t]),
  );

  const merged = {};
  const mergedTombstones = [];
  let erasureCount = 0;

  for (const collection of ENTITY_COLLECTIONS) {
    const localItems = new Map((localState[collection] || []).map((item) => [item.id, item]));
    const cloudItems = new Map((cloudState[collection] || []).map((item) => [item.id, item]));
    const ids = new Set([...localItems.keys(), ...cloudItems.keys()]);
    // Tombstones outlive the records they delete, so carry them even when
    // neither side still has a live item for that id.
    for (const tombstone of [...(localState.tombstones || []), ...(cloudState.tombstones || [])]) {
      if (tombstone?.collection === collection && tombstone.id) ids.add(tombstone.id);
    }
    const rows = [];

    for (const id of ids) {
      const local = localItems.get(id);
      const cloud = cloudItems.get(id);
      const localTomb = localTombstones.get(tombstoneKey(collection, id));
      const cloudTomb = cloudTombstones.get(tombstoneKey(collection, id));
      const tombstone = localTomb || cloudTomb;

      if (tombstone) {
        const deletedAt = Math.max(localTomb?.deletedAt || 0, cloudTomb?.deletedAt || 0);
        const winner = itemTimestamp(local) >= itemTimestamp(cloud) ? local : cloud;
        if (winner && itemTimestamp(winner) > deletedAt) {
          rows.push(winner);
        } else {
          mergedTombstones.push(makeTombstone(collection, id, deletedAt, localTomb, cloudTomb, local, cloud));
          if (local && !localTomb) erasureCount += 1;
        }
        continue;
      }

      if (local && cloud) {
        const localWins = itemTimestamp(local) >= itemTimestamp(cloud);
        // Fields an older cloud does not store stay as this device has them.
        const winner = localWins ? local : { ...local, ...cloud };
        rows.push(winner);
        if (!localWins && itemTimestamp(local) !== itemTimestamp(cloud)) erasureCount += 1;
      } else if (local) {
        rows.push(local);
      } else if (cloud) {
        rows.push(cloud);
      }
    }
    merged[collection] = rows;
  }

  // A deleted program takes its modules with it. Keep the merge consistent
  // with the database FK, which cascades from programs to modules.
  const deletedPrograms = new Map(
    mergedTombstones
      .filter((t) => t.collection === 'programs')
      .map((t) => [t.id, t.deletedAt]),
  );
  if (deletedPrograms.size) {
    merged.modules = (merged.modules || []).filter((module) => {
      if (!deletedPrograms.has(module.programId)) return true;
      const deletedAt = deletedPrograms.get(module.programId);
      if (!mergedTombstones.some((t) => t.collection === 'modules' && t.id === module.id)) {
        mergedTombstones.push(makeTombstone('modules', module.id, deletedAt, module));
      }
      return false;
    });
  }

  // A deleted module takes its children with it (FK closure).
  const deletedModules = new Map(
    mergedTombstones
      .filter((t) => t.collection === 'modules')
      .map((t) => [t.id, t.deletedAt]),
  );
  if (deletedModules.size) {
    for (const collection of CHILD_COLLECTIONS) {
      merged[collection] = (merged[collection] || []).filter((item) => {
        if (!item.moduleId || !deletedModules.has(item.moduleId)) return true;
        const deletedAt = deletedModules.get(item.moduleId);
        if (!mergedTombstones.some((t) => t.collection === collection && t.id === item.id)) {
          mergedTombstones.push(makeTombstone(collection, item.id, deletedAt, item));
        }
        return false;
      });
    }
  }

  // A deleted topic only clears references; notes and homework survive.
  const deletedTopics = new Map(
    mergedTombstones
      .filter((t) => t.collection === 'topics')
      .map((t) => [t.id, t.deletedAt]),
  );
  // Copies, never in-place edits: the inputs are the live app state.
  if (deletedTopics.size) {
    const clearTopic = (item) => {
      if (!item.topicId || !deletedTopics.has(item.topicId)) return item;
      const deletedAt = deletedTopics.get(item.topicId) || 0;
      return { ...item, topicId: null, updatedAt: Math.max(itemTimestamp(item), deletedAt) };
    };
    merged.notes = (merged.notes || []).map(clearTopic);
    merged.homework = (merged.homework || []).map(clearTopic);
    merged.exams = (merged.exams || []).map((exam) => {
      if (!Array.isArray(exam.topicIds) || !exam.topicIds.some((id) => deletedTopics.has(id))) return exam;
      return {
        ...exam,
        topicIds: exam.topicIds.filter((id) => !deletedTopics.has(id)),
        updatedAt: Math.max(itemTimestamp(exam), ...deletedTopics.values()),
      };
    });
  }

  const localSettings = localState.settings || {};
  const cloudSettings = cloudState.settings || {};
  let settings =
    itemTimestamp(localSettings) >= itemTimestamp(cloudSettings)
      ? localSettings
      : mergeCloudSettings(localSettings, cloudSettings);
  // Lessons point at these periods: merge them one by one, so a theme changed
  // on another device never throws away the quarters set up on this one.
  if (Array.isArray(cloudSettings.timetables)) {
    const timetables = mergeTimetables(localSettings.timetables, cloudSettings.timetables);
    if (!recordsEqual(timetables, settings.timetables || [])) settings = { ...settings, timetables };
  }

  const mergedState = {
    ...merged,
    schemaVersion: localState.schemaVersion,
    checklist: localState.checklist || { date: null, checked: {} },
    settings,
    tombstones: mergedTombstones,
  };

  return { mergedState, erasureCount, needsBackupPrompt: erasureCount > 10 };
}

export async function syncState(client, localState) {
  const uid = await getSessionUserId(client);
  const binding = checkAccountBinding(uid, localState);
  if (binding.status === 'mismatch') {
    const err = new Error('Dieses Gerät gehört zu einem anderen Konto.');
    err.code = 'ACCOUNT_MISMATCH';
    err.binding = binding;
    throw err;
  }

  const cloudTables = await fetchCloudDataset(client, uid);
  const cloudLevel = cloudLevelOf(cloudTables);
  const cloudState = fromCloudDataset(cloudTables);
  // A level-1 cloud has no sessions table: keep local sessions untouched.
  if (cloudLevel < 2) cloudState.sessions = [...(localState.sessions || [])];
  const result = mergeStates(localState, cloudState);
  return { ...result, uid, cloudState, cloudTables, cloudLevel };
}

const PARENT_COLUMN = Object.freeze({ modules: 'program_id', topics: 'module_id' });

/**
 * Rows that actually need writing: new or changed compared with the cloud.
 * Tombstones of modules/topics borrow a missing parent id from the cloud row;
 * without one there is nothing in the cloud to delete, so they are skipped
 * (an empty parent id would violate the foreign key and fail every sync).
 */
export function changedRows(collection, rows, cloudRows = []) {
  const cloudById = new Map(cloudRows.map((row) => [row?.id, row]));
  const parentColumn = PARENT_COLUMN[collection];
  const out = [];
  for (const row of rows) {
    const existing = cloudById.get(row.id);
    let next = row;
    if (parentColumn && row.deleted_at != null && !row[parentColumn]) {
      if (!existing?.[parentColumn]) continue;
      next = { ...row, [parentColumn]: existing[parentColumn] };
    }
    if (existing) {
      const same =
        existing.deleted_at != null && next.deleted_at != null
          ? true
          : recordsEqual(fromRow(collection, existing), fromRow(collection, next));
      if (same) continue;
    }
    out.push(next);
  }
  return out;
}

/**
 * Upload the merged state: only changed rows, parent tables first, then read
 * the written rows back and compare. Pass the cloud tables from syncState to
 * diff against; without them they are fetched first.
 */
export async function uploadMergedData(client, mergedState, { cloudTables = null, uid = null } = {}) {
  const userId = uid || (await getSessionUserId(client));
  const before = cloudTables || (await fetchCloudDataset(client, userId));
  const level = cloudLevelOf(before);
  const full = toCloudDataset(mergedState);
  const dataset = {};
  for (const [table, rows] of Object.entries(full)) {
    if (level < 2 && LEVEL_2_TABLES.includes(table)) continue;
    // Without the period column another device would show the lessons of all
    // quarters on top of each other: new ones wait here for the migration.
    const known = new Set((before[table] || []).map((row) => row?.id));
    const ready = table === 'lessons' && level < 3 ? rows.filter((row) => !row.timetable_id || known.has(row.id)) : rows;
    dataset[table] = ready.map((row) => rowForLevel(table, row, level));
  }
  const sent = {};
  const ledger = [];

  for (const collection of UPLOAD_ORDER) {
    const table = TABLE_FOR_COLLECTION[collection];
    if (!(table in dataset)) continue;
    const all = dataset[table] || [];
    let rows;
    if (collection === 'settings') {
      const current = before[table]?.[0];
      rows = current && recordsEqual(fromRow('settings', current), fromRow('settings', all[0])) ? [] : all;
    } else {
      rows = changedRows(collection, all, before[table] || []);
    }
    if (rows.length === 0) {
      ledger.push({ table, written: 0, skipped: true });
      continue;
    }
    const res = await upsertUserRows(client, table, rows, userId);
    sent[table] = rows;
    ledger.push({ table, written: res.written, skipped: false });
  }

  const writtenTables = Object.keys(sent);
  const verifyTables = writtenTables.length ? await fetchCloudDataset(client, userId, writtenTables) : {};
  const mismatches = [];
  for (const collection of UPLOAD_ORDER) {
    const table = TABLE_FOR_COLLECTION[collection];
    const sentRows = sent[table] || [];
    if (sentRows.length === 0) continue;
    const backRows = verifyTables[table] || [];
    if (collection === 'settings') {
      const expected = fromRow('settings', sentRows[0]);
      const actual = backRows[0] ? fromRow('settings', backRows[0]) : null;
      if (!actual || !recordsEqual(actual, expected)) {
        mismatches.push({ table, reason: actual ? 'value-mismatch' : 'missing' });
      }
      continue;
    }
    const byId = new Map(backRows.map((row) => [row?.id, row]));
    for (const sent of sentRows) {
      const back = byId.get(sent.id);
      if (!back) {
        mismatches.push({ table, id: sent.id, reason: 'missing' });
        continue;
      }
      const expected = fromRow(collection, sent);
      const actual = fromRow(collection, back);
      if (!recordsEqual(actual, expected)) {
        mismatches.push({ table, id: sent.id, reason: 'value-mismatch' });
      }
    }
  }

  if (mismatches.length) {
    const first = mismatches[0];
    const err = new Error(
      `Verifikation fehlgeschlagen (${mismatches.length} Datensätze, z. B. ${first.table}/${first.id || 'settings'}).`,
    );
    err.code = 'VERIFY_FAILED';
    err.ledger = ledger;
    err.mismatches = mismatches;
    throw err;
  }

  setLastSyncedUid(userId);
  return { uid: userId, ledger, level };
}

/** Fetch + merge without uploading; used by "Cloud laden". */
export async function downloadCloudData(client, localState) {
  const result = await syncState(client, localState);
  return result;
}

/** Push local state (merged first, so nothing is lost) and return the merged state. */
export async function uploadLocalData(client, localState) {
  const result = await syncState(client, localState);
  await uploadMergedData(client, result.mergedState, { cloudTables: result.cloudTables, uid: result.uid });
  return result;
}
