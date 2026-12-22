import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mergeStates,
  syncState,
  uploadMergedData,
  checkAccountBinding,
  getLastSyncedUid,
  setLastSyncedUid,
  clearLastSyncedUid,
  CLOUD_UID_KEY,
  recordsEqual,
  changedRows,
} from '../src/lib/services/cloudSync.js';
import { toCloudDataset, fromCloudDataset } from '../src/lib/services/cloudMap.js';
import { upsertUserRows } from '../src/lib/services/neonData.js';
import { defaultState } from '../src/lib/data/entities.js';

const UID = '11111111-1111-4111-8111-111111111111';
const T1 = 1_700_000_000_000;
const T2 = T1 + 1_000;
const T3 = T1 + 2_000;

function module(overrides = {}) {
  return {
    id: 'm1',
    programId: 'program-emvs',
    code: 'M294',
    title: 'Datenbanken',
    accent: '#4f46e5',
    order: 0,
    createdAt: T1,
    updatedAt: T1,
    ...overrides,
  };
}

function note(overrides = {}) {
  return {
    id: 'n1',
    moduleId: 'm1',
    topicId: null,
    title: 'SQL',
    body: '',
    type: 'note',
    attachments: [],
    createdAt: T1,
    updatedAt: T1,
    ...overrides,
  };
}

// Build every test state from one default snapshot. defaultState() stamps its
// seed records with Date.now(), so two separate calls can land a millisecond
// apart, make the seeds differ between "local" and "cloud", and inflate
// erasureCount at random.
const BASE_STATE = defaultState();

function stateWith(overrides = {}) {
  return { ...structuredClone(BASE_STATE), ...overrides };
}

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

function fakeClient({ user = UID, tables = {} } = {}) {
  const store = {};
  for (const [table, rows] of Object.entries(tables)) {
    store[table] = rows.map((row) => ({ user_id: UID, ...row }));
  }

  const keyFor = (table) => (table === 'user_settings' ? 'user_id' : 'id');

  return {
    auth: {
      async getUser() {
        return { data: { user: user ? { id: user } : null }, error: null };
      },
    },
    from(table) {
      return {
        select() {
          return {
            async eq(column, value) {
              const rows = (store[table] || []).filter((row) => row[column] === value);
              return { data: rows.map((row) => ({ ...row })), error: null };
            },
          };
        },
        async upsert(rows, options) {
          if (!store[table]) store[table] = [];
          const key = options?.onConflict === 'user_id' ? 'user_id' : keyFor(table);
          for (const row of rows) {
            const index = store[table].findIndex((existing) => existing[key] === row[key]);
            if (index >= 0) store[table][index] = { ...row };
            else store[table].push({ ...row });
          }
          return { error: null };
        },
      };
    },
    _store: store,
  };
}

describe('mergeStates', () => {
  it('keeps the newest version by updatedAt', () => {
    const local = stateWith({ notes: [note({ title: 'lokal', updatedAt: T2 })] });
    const cloud = stateWith({ notes: [note({ title: 'cloud', updatedAt: T1 })] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes).toHaveLength(1);
    expect(mergedState.notes[0].title).toBe('lokal');
  });

  it('adds cloud-only records to an empty local device', () => {
    const local = stateWith();
    const cloud = stateWith({ notes: [note()] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes.map((n) => n.id)).toEqual(['n1']);
    expect(local.notes).toHaveLength(0);
  });

  it('keeps local-only records', () => {
    const local = stateWith({ notes: [note()] });
    const cloud = stateWith();
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes.map((n) => n.id)).toEqual(['n1']);
  });

  it('lets a tombstone delete an older record', () => {
    const local = stateWith({ notes: [note({ updatedAt: T1 })] });
    const cloud = stateWith({ tombstones: [{ collection: 'notes', id: 'n1', deletedAt: T2 }] });
    const { mergedState, erasureCount } = mergeStates(local, cloud);
    expect(mergedState.notes).toEqual([]);
    expect(mergedState.tombstones).toEqual([{ collection: 'notes', id: 'n1', deletedAt: T2 }]);
    expect(erasureCount).toBe(1);
  });

  it('revives a record newer than its tombstone', () => {
    const local = stateWith({ notes: [note({ updatedAt: T3 })] });
    const cloud = stateWith({ tombstones: [{ collection: 'notes', id: 'n1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes.map((n) => n.id)).toEqual(['n1']);
    expect(mergedState.tombstones).toEqual([]);
  });

  it('takes the newer of two tombstones', () => {
    const local = stateWith({ tombstones: [{ collection: 'notes', id: 'n1', deletedAt: T1 }] });
    const cloud = stateWith({ tombstones: [{ collection: 'notes', id: 'n1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.tombstones).toEqual([{ collection: 'notes', id: 'n1', deletedAt: T2 }]);
  });

  it('cascades a deleted module to its children', () => {
    const local = stateWith({
      notes: [note()],
      homework: [{ id: 'h1', moduleId: 'm1', title: 'x', updatedAt: T1 }],
      links: [{ id: 'l1', moduleId: 'm1', label: 'x', url: 'https://x.ch', updatedAt: T1 }],
      lessons: [{ id: 'le1', moduleId: 'm1', dayOfWeek: 1, start: '08:00', end: '09:00', updatedAt: T1 }],
    });
    const cloud = stateWith({ tombstones: [{ collection: 'modules', id: 'm1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);

    expect(mergedState.notes).toEqual([]);
    expect(mergedState.homework).toEqual([]);
    expect(mergedState.links).toEqual([]);
    expect(mergedState.lessons).toEqual([]);
    expect(mergedState.tombstones).toEqual(
      expect.arrayContaining([
        { collection: 'modules', id: 'm1', deletedAt: T2 },
        { collection: 'notes', id: 'n1', deletedAt: T2 },
        { collection: 'homework', id: 'h1', deletedAt: T2 },
        { collection: 'links', id: 'l1', deletedAt: T2 },
        { collection: 'lessons', id: 'le1', deletedAt: T2 },
      ]),
    );
  });

  it('keeps module-less records when a module is deleted', () => {
    const local = stateWith({ notes: [note({ moduleId: null })] });
    const cloud = stateWith({ tombstones: [{ collection: 'modules', id: 'm1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes).toHaveLength(1);
  });

  it('clears deleted topic references but keeps the records', () => {
    const local = stateWith({
      notes: [note({ topicId: 't1', updatedAt: T1 })],
      homework: [{ id: 'h1', topicId: 't1', title: 'x', updatedAt: T1 }],
      exams: [{ id: 'e1', moduleId: 'm1', topicIds: ['t1', 't2'], title: 'x', updatedAt: T1 }],
    });
    const cloud = stateWith({ tombstones: [{ collection: 'topics', id: 't1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);

    expect(mergedState.notes).toHaveLength(1);
    expect(mergedState.notes[0].topicId).toBeNull();
    expect(mergedState.notes[0].updatedAt).toBe(T2);
    expect(mergedState.homework[0].topicId).toBeNull();
    expect(mergedState.exams[0].topicIds).toEqual(['t2']);
    expect(mergedState.tombstones).toContainEqual({ collection: 'topics', id: 't1', deletedAt: T2 });
  });

  it('merges settings by updatedAt', () => {
    const local = stateWith({ settings: { ...defaultState().settings, theme: 'dark', updatedAt: T1 } });
    const cloud = stateWith({ settings: { ...defaultState().settings, theme: 'light', updatedAt: T2 } });
    expect(mergeStates(local, cloud).mergedState.settings.theme).toBe('light');

    const newerLocal = stateWith({ settings: { ...defaultState().settings, theme: 'dark', updatedAt: T3 } });
    expect(mergeStates(newerLocal, cloud).mergedState.settings.theme).toBe('dark');
  });

  it('keeps local-only checklist state', () => {
    const local = stateWith({ checklist: { date: '2026-11-05', checked: { studied: true } } });
    const { mergedState } = mergeStates(local, stateWith());
    expect(mergedState.checklist).toEqual({ date: '2026-11-05', checked: { studied: true } });
  });

  it('does not mutate the input state arrays', () => {
    const local = stateWith({ notes: [note()] });
    const cloud = stateWith({ tombstones: [{ collection: 'modules', id: 'm1', deletedAt: T2 }] });
    mergeStates(local, cloud);
    expect(local.notes).toHaveLength(1);
  });

  it('does not mutate local records when a topic delete clears references', () => {
    const local = stateWith({ notes: [note({ topicId: 't1' })] });
    const cloud = stateWith({ tombstones: [{ collection: 'topics', id: 't1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.notes[0].topicId).toBeNull();
    expect(local.notes[0].topicId).toBe('t1');
  });

  it('keeps device-only settings when newer cloud settings win', () => {
    const local = stateWith({
      settings: { ...defaultState().settings, theme: 'system', accent: 'green', remindersDay: 2, updatedAt: T1 },
    });
    const cloud = stateWith({
      settings: { theme: 'dark', currentProgramId: 'program-bm', updatedAt: T2 },
    });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.settings).toMatchObject({
      accent: 'green',
      remindersDay: 2,
      theme: 'system',
      currentProgramId: 'program-bm',
      updatedAt: T2,
    });
  });

  it('keeps the parent id on module and topic tombstones', () => {
    const local = stateWith({ modules: [module()] });
    const cloud = stateWith({ tombstones: [{ collection: 'modules', id: 'm1', deletedAt: T2 }] });
    const { mergedState } = mergeStates(local, cloud);
    expect(mergedState.tombstones.find((t) => t.id === 'm1')).toMatchObject({ programId: 'program-emvs' });
  });
});

describe('changedRows', () => {
  it('skips rows that already match the cloud', () => {
    const rows = toCloudDataset(stateWith({ notes: [note()] })).notes;
    expect(changedRows('notes', rows, rows)).toEqual([]);
    expect(changedRows('notes', rows, [])).toHaveLength(1);
  });

  it('borrows a missing parent id from the cloud row for module deletes', () => {
    const tomb = { collection: 'modules', id: 'm1', deletedAt: T2 };
    const rows = toCloudDataset(stateWith({ tombstones: [tomb] })).modules;
    const cloudRows = toCloudDataset(stateWith({ modules: [module()] })).modules;
    const [out] = changedRows('modules', rows, cloudRows);
    expect(out).toMatchObject({ id: 'm1', program_id: 'program-emvs', deleted_at: T2 });
  });

  it('skips a parentless module delete that never reached the cloud', () => {
    const rows = toCloudDataset(
      stateWith({ tombstones: [{ collection: 'modules', id: 'local-only', deletedAt: T2 }] }),
    ).modules;
    expect(changedRows('modules', rows, [])).toEqual([]);
  });

  it('does not rewrite a tombstone the cloud already has', () => {
    const rows = toCloudDataset(stateWith({ tombstones: [{ collection: 'notes', id: 'gone', deletedAt: T2 }] })).notes;
    expect(changedRows('notes', rows, rows)).toEqual([]);
  });
});

describe('recordsEqual', () => {
  it('compares nested values', () => {
    expect(recordsEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true);
    expect(recordsEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] })).toBe(false);
    expect(recordsEqual({ a: null }, { a: undefined })).toBe(false);
  });
});

describe('account binding', () => {
  beforeEach(() => {
    globalThis.localStorage = memoryStorage();
    clearLastSyncedUid();
  });

  afterEach(() => {
    clearLastSyncedUid();
    delete globalThis.localStorage;
  });

  it('treats a first sync as unbound', () => {
    expect(checkAccountBinding(UID, stateWith())).toMatchObject({ status: 'first', lastUid: null });
  });

  it('accepts the same account', () => {
    setLastSyncedUid(UID);
    expect(getLastSyncedUid()).toBe(UID);
    expect(checkAccountBinding(UID, stateWith()).status).toBe('ok');
  });

  it('blocks another account with local content', () => {
    setLastSyncedUid('other');
    expect(checkAccountBinding(UID, stateWith({ notes: [note()] })).status).toBe('mismatch');
  });

  it('allows another account on an empty device', () => {
    setLastSyncedUid('other');
    expect(checkAccountBinding(UID, stateWith()).status).toBe('switch-empty');
  });

  it('stores the binding under its own key', () => {
    setLastSyncedUid(UID);
    expect(globalThis.localStorage.getItem(CLOUD_UID_KEY)).toBe(UID);
    clearLastSyncedUid();
    expect(globalThis.localStorage.getItem(CLOUD_UID_KEY)).toBeNull();
  });
});

describe('syncState and upload', () => {
  beforeEach(() => {
    globalThis.localStorage = memoryStorage();
    clearLastSyncedUid();
  });

  afterEach(() => {
    clearLastSyncedUid();
    delete globalThis.localStorage;
  });

  it('fetches, merges and reports the cloud state', async () => {
    const cloud = stateWith({ notes: [note({ title: 'cloud' })] });
    const client = fakeClient({ tables: toCloudDataset(cloud) });
    const result = await syncState(client, stateWith({ notes: [note({ title: 'lokal', updatedAt: T2 })] }));

    expect(result.uid).toBe(UID);
    expect(result.mergedState.notes[0].title).toBe('lokal');
    expect(result.cloudState.notes[0].title).toBe('cloud');
  });

  it('refuses to sync into another account', async () => {
    setLastSyncedUid('other');
    const client = fakeClient();
    await expect(syncState(client, stateWith({ notes: [note()] }))).rejects.toMatchObject({
      code: 'ACCOUNT_MISMATCH',
    });
  });

  it('uploads rows parent-first and verifies the round-trip', async () => {
    const client = fakeClient();
    const merged = stateWith({
      modules: [module()],
      notes: [note()],
      checklistItems: [{ id: 'c1', text: 'x', kind: 'custom', order: 0, createdAt: T1, updatedAt: T1 }],
      settings: { ...defaultState().settings, theme: 'dark', updatedAt: T2 },
    });

    const result = await uploadMergedData(client, merged);
    expect(result.uid).toBe(UID);
    expect(result.ledger.find((l) => l.table === 'modules')).toMatchObject({ written: 1, skipped: false });
    expect(result.ledger.find((l) => l.table === 'user_settings')).toMatchObject({ written: 1 });

    expect(client._store.notes[0].title).toBe('SQL');
    expect(client._store.user_settings[0].theme).toBe('dark');
    expect(getLastSyncedUid()).toBe(UID);
  });

  it('uploads tombstones as minimal soft-deleted rows', async () => {
    const client = fakeClient();
    const merged = stateWith({ tombstones: [{ collection: 'notes', id: 'gone', deletedAt: T2 }] });

    await uploadMergedData(client, merged);
    expect(client._store.notes).toHaveLength(1);
    expect(client._store.notes[0]).toMatchObject({ id: 'gone', deleted_at: T2 });
  });

  it('fails verification when the cloud changes a row', async () => {
    const client = fakeClient();
    const originalUpsert = client.from;
    client.from = (table) => {
      const builder = originalUpsert(table);
      return {
        ...builder,
        async upsert(rows, options) {
          const tampered = rows.map((row) => (table === 'notes' ? { ...row, title: 'geändert' } : row));
          return builder.upsert(tampered, options);
        },
      };
    };

    await expect(
      uploadMergedData(client, stateWith({ notes: [note()] })),
    ).rejects.toMatchObject({ code: 'VERIFY_FAILED' });
  });

  it('uploads a deleted and an edited homework in the same sync', async () => {
    // The Data API writes NULL for columns a row lacks while another row of the
    // same request has them; Postgres then refuses the whole request (23502).
    const notNull = { homework: ['important', 'subtasks', 'title', 'done'], study_sessions: ['title', 'minutes', 'status'] };
    const client = fakeClient({ tables: { study_sessions: [] } });
    const from = client.from;
    client.from = (table) => {
      const builder = from(table);
      return {
        ...builder,
        async upsert(rows, options) {
          const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
          for (const column of notNull[table] || []) {
            if (columns.includes(column) && rows.some((row) => row[column] == null)) {
              return { error: { code: '23502', message: `null value in column "${column}" of relation "${table}"` } };
            }
          }
          return builder.upsert(rows, options);
        },
      };
    };
    const hw = (id) => ({ id, title: id, dueDate: '2026-12-24', done: false, important: true, subtasks: [], createdAt: T1, updatedAt: T1 });
    await uploadMergedData(client, stateWith({ homework: [hw('a'), hw('b')] }));

    await uploadMergedData(
      client,
      stateWith({
        homework: [{ ...hw('b'), title: 'neu', updatedAt: T2 }],
        tombstones: [{ collection: 'homework', id: 'a', deletedAt: T2 }],
      }),
    );
    const stored = Object.fromEntries(client._store.homework.map((row) => [row.id, row]));
    expect(stored.a.deleted_at).toBe(T2);
    expect(stored.b.title).toBe('neu');
  });

  it('keeps rows with different columns in separate requests', async () => {
    const shapes = [];
    const client = fakeClient();
    const from = client.from;
    client.from = (table) => ({
      ...from(table),
      async upsert(rows) {
        shapes.push(rows.map((row) => row.id));
        return { error: null };
      },
    });
    await upsertUserRows(client, 'homework', [{ id: 'a', title: '' }, { id: 'b' }, { title: '', id: 'c' }], UID);
    expect(shapes).toEqual([['a', 'c'], ['b']]);
  });

  it('writes only rows that changed since the last cloud state', async () => {
    const base = stateWith({ notes: [note(), note({ id: 'n2', title: 'Zwei' })] });
    const client = fakeClient({ tables: toCloudDataset(base) });
    // Same defaults as base: defaultState() stamps Date.now(), which may tick between calls.
    const edited = { ...base, notes: [note({ title: 'neu', updatedAt: T2 }), note({ id: 'n2', title: 'Zwei' })] };

    const result = await uploadMergedData(client, edited);
    expect(result.ledger.find((l) => l.table === 'notes')).toMatchObject({ written: 1 });
    expect(result.ledger.find((l) => l.table === 'programs')).toMatchObject({ written: 0, skipped: true });
    expect(client._store.notes.find((r) => r.id === 'n1').title).toBe('neu');
  });

  it('uploads a module delete with its program id', async () => {
    const client = fakeClient({ tables: toCloudDataset(stateWith({ modules: [module()] })) });
    const merged = stateWith({
      tombstones: [{ collection: 'modules', id: 'm1', deletedAt: T2, programId: 'program-emvs' }],
    });
    await uploadMergedData(client, merged);
    expect(client._store.modules[0]).toMatchObject({ id: 'm1', program_id: 'program-emvs', deleted_at: T2 });
  });

  it('round-trips a full dataset through a fake cloud', async () => {
    const cloud = fromCloudDataset(toCloudDataset(stateWith({ notes: [note()] })));
    expect(cloud.notes[0].title).toBe('SQL');
  });
});
