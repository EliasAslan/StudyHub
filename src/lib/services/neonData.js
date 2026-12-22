/**
 * Explicit Neon Data API row access.
 *
 * localStorage remains the app datastore; these helpers only move rows for
 * the signed-in user. Ownership always comes from the authenticated session,
 * never from app data or a caller-supplied user_id.
 */

const TABLES = Object.freeze({
  programs: 'user_id,id',
  modules: 'user_id,id',
  topics: 'user_id,id',
  notes: 'user_id,id',
  homework: 'user_id,id',
  exams: 'user_id,id',
  links: 'user_id,id',
  lessons: 'user_id,id',
  checklist_items: 'user_id,id',
  user_settings: 'user_id',
  study_sessions: 'user_id,id',
  focus_timer: 'user_id',
});

export const ALLOWED_TABLES = Object.freeze(Object.keys(TABLES));
const ONE_ROW_TABLES = new Set(['user_settings', 'focus_timer']);

function assertTable(table) {
  if (!Object.hasOwn(TABLES, table)) {
    throw new TypeError(`Unsupported cloud table: ${table}`);
  }
}

async function getAuthenticatedUserId(client) {
  if (!client?.auth?.getUser) {
    throw new TypeError('A Neon client is required.');
  }
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  const userId = data?.user?.id;
  if (!userId) throw new Error('Bitte melde dich zuerst bei Neon an.');
  return userId;
}

/**
 * Fetch only the signed-in user's rows from an allowlisted table.
 * Pass the session's userId when it is already known (one sync resolves it
 * once instead of once per table); it must come from the auth session.
 */
export async function listUserRows(client, table, userId = null) {
  assertTable(table);
  userId = userId || (await getAuthenticatedUserId(client));
  const { data, error } = await client.from(table).select('*').eq('user_id', userId);
  if (error) throw error;
  return Array.isArray(data) ? data : [];
}

/**
 * Split rows by their set of columns. A bulk upsert sends the union of all
 * columns, and the Data API writes NULL (not the column default) where a row
 * lacks one. One such row breaks the whole request with a NOT NULL error.
 */
function groupByColumns(rows) {
  const groups = new Map();
  for (const row of rows) {
    const shape = Object.keys(row).sort().join(',');
    if (!groups.has(shape)) groups.set(shape, []);
    groups.get(shape).push(row);
  }
  return [...groups.values()];
}

/** Upsert rows for the signed-in user; caller-supplied user_id is overwritten. */
export async function upsertUserRows(client, table, rows, userId = null) {
  assertTable(table);
  if (!Array.isArray(rows)) throw new TypeError('Rows must be an array.');
  if (rows.length === 0) return { written: 0 };

  userId = userId || (await getAuthenticatedUserId(client));
  const conflictTarget = TABLES[table];
  const safeRows = rows.map((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new TypeError('Each row must be an object.');
    }
    // One-row-per-user tables are keyed by user_id alone.
    if (!ONE_ROW_TABLES.has(table) && (typeof row.id !== 'string' || !row.id)) {
      throw new TypeError(`Every ${table} row must have a non-empty string id.`);
    }
    return { ...row, user_id: userId };
  });

  for (const group of groupByColumns(safeRows)) {
    const { error } = await client.from(table).upsert(group, { onConflict: conflictTarget });
    if (error) throw error;
  }
  return { written: safeRows.length };
}
