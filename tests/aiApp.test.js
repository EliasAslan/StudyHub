import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { AI_TOOLS, APP_TOOLS, agentSystemPrompt, planWrite, runReadTool } from '../src/lib/data/aiTools.js';
import { appState, replaceState } from '../src/lib/stores/app.js';
import { defaultState } from '../src/lib/data/entities.js';
import { cleanReply, runAgent } from '../src/lib/services/ai/agent.js';
import { withRetry } from '../src/lib/services/ai/retry.js';
import { createStateReader, eventRows } from '../src/lib/services/ai/assistantState.js';
import { changedEvent, eventPayload, executeAppActions, runAppTool, undoAppResults } from '../src/lib/services/ai/appActions.js';
import { historyOf } from '../src/lib/services/ai/session.js';
import { normalizeChats } from '../src/lib/stores/assistantChats.js';
import { allDayByDate, busyByDate } from '../src/lib/services/calendarSync/diff.js';
import { addDays, dateKey } from '../src/lib/data/dates.js';

const NOW = new Date('2026-12-24T10:00:00');
const at = (text) => new Date(text).toISOString();

const raw = {
  dentist: { provider: 'google', source: 'Google', eventId: 'e1', calendarId: 'me', calendarName: 'Privat', title: 'Zahnarzt', location: 'Bern', start: at('2026-12-24T14:00:00'), end: at('2026-12-24T15:00:00'), editable: true, deletable: true, guests: [] },
  party: { provider: 'google', source: 'Google', eventId: 'e2', calendarId: 'me', calendarName: 'Privat', title: 'Silvester', start: at('2026-12-31T22:00:00'), end: at('2027-01-01T02:00:00'), editable: true, deletable: true, guests: [] },
  trip: { provider: 'google', source: 'Google', eventId: 'e3', calendarId: 'me', calendarName: 'Privat', title: 'Skilager', allDay: true, date: '2026-12-26', endDate: '2026-12-29', editable: true, deletable: true, guests: [] },
  invite: { provider: 'google', source: 'Google', eventId: 'e4', calendarId: 'me', title: 'Chor', start: at('2026-12-25T18:00:00'), end: at('2026-12-25T19:00:00'), editable: false, deletable: true, canRespond: true, response: 'needsAction', organizer: 'Mia', guests: [{ email: 'mia@example.com', organizer: true }, { email: 'ich@example.com', self: true }] },
};
const rows = eventRows({ byDate: busyByDate([raw.dentist, raw.party, raw.invite], (d) => dateKey(d)), allDay: allDayByDate([raw.trip], addDays) });
const idOf = (title) => rows.find((r) => r.title === title).id;

function appStateWith(calendar = {}) {
  return {
    ...defaultState(),
    app: {
      calendar: { connected: ['Google Kalender'], creatable: true, signedIn: true, calendars: [{ id: 'me', name: 'Privat', primary: true, writable: true }, { id: 'hol', name: 'Feiertage' }], events: rows, ...calendar },
      device: { layout: 'zen', workMinutes: 25 },
      favorites: [],
      focus: { status: 'aus' },
    },
  };
}

describe('events of connected calendars', () => {
  it('lists every event once, also over midnight and over several days', () => {
    expect(rows.map((r) => r.title).sort()).toEqual(['Chor', 'Silvester', 'Skilager', 'Zahnarzt']);
    expect(rows.find((r) => r.title === 'Silvester')).toMatchObject({ date: '2026-12-31', endDate: '2027-01-01', start: '22:00', end: '02:00' });
    expect(rows.find((r) => r.title === 'Skilager')).toMatchObject({ date: '2026-12-26', endDate: '2026-12-28', allDay: true });
  });

  it('shows them in the agenda, the list, the search and the overview', () => {
    const s = appStateWith();
    const agenda = runReadTool(s, 'get_agenda', { from: '2026-12-24', to: '2026-12-28' }, NOW);
    expect(agenda.days[0].events[0]).toMatchObject({ title: 'Zahnarzt', start: '14:00', calendar: 'Privat', location: 'Bern' });
    expect(agenda.days[4].events[0].title).toBe('Skilager');
    expect(runReadTool(s, 'list_items', { type: 'Termine', from: '2026-12-28', to: '2026-12-28' }, NOW).items.map((e) => e.title)).toEqual(['Skilager']);
    expect(runReadTool(s, 'search', { query: 'zahnarzt' }, NOW).events).toHaveLength(1);
    expect(runReadTool(s, 'get_overview', {}, NOW).eventsToday).toHaveLength(1);
  });

  it('says when no calendar is connected', () => {
    const s = appStateWith({ connected: [], creatable: false, events: [] });
    expect(runReadTool(s, 'get_agenda', {}, NOW).calendar.note).toMatch(/kein Google/);
    expect(agentSystemPrompt(NOW, s.app)).toMatch(/kein Google- oder Outlook-Kalender verbunden/);
    expect(planWrite(s, 'create_item', { type: 'event', fields: { title: 'x', date: '2026-12-24' } }).error).toMatch(/verbunden/);
  });

  it('plans new events, and asks first when that needs a sign-in or invites somebody', () => {
    const fields = { title: 'Kino', date: '24.12.2026', start: '8:15 Uhr' };
    const { action } = planWrite(appStateWith(), 'create_item', { type: 'event', fields });
    expect(action).toMatchObject({ fields: { date: '2026-12-24', start: '08:15', calendarId: 'me' }, significant: false });
    expect(planWrite(appStateWith({ signedIn: false }), 'create_item', { type: 'event', fields }).action.significant).toBe(true);
    const invite = planWrite(appStateWith(), 'create_item', { type: 'event', fields: { ...fields, guests: ['a@example.com'] } }).action;
    expect(invite).toMatchObject({ significant: true, warning: expect.stringMatching(/Einladung/) });
    expect(planWrite(appStateWith(), 'create_item', { type: 'event', fields: { ...fields, guests: ['Anna'] } }).error).toMatch(/keine E-Mail/);
    expect(planWrite(appStateWith(), 'create_item', { type: 'event', fields: { ...fields, calendarId: 'hol' } }).error).toMatch(/nichts eingetragen/);
    expect(planWrite(appStateWith(), 'create_item', { type: 'event', fields: { ...fields, end: '07:00' } }).error).toMatch(/nach start/);
  });

  it('always asks before changing or deleting an event', () => {
    const s = appStateWith();
    expect(planWrite(s, 'update_item', { type: 'event', id: idOf('Zahnarzt'), fields: { start: '15:00' } }).action.significant).toBe(true);
    expect(planWrite(s, 'delete_item', { type: 'event', id: idOf('Zahnarzt') }).action.significant).toBe(true);
    // An end that stays the same is still an end the user asked for.
    expect(planWrite(s, 'update_item', { type: 'event', id: idOf('Zahnarzt'), fields: { start: '13:00', end: '15:00' } }).action.fields).toEqual({ start: '13:00', end: '15:00' });
  });

  it('answers invitations but does not change events of others', () => {
    const s = appStateWith();
    expect(planWrite(s, 'update_item', { type: 'event', id: idOf('Chor'), fields: { title: 'x' } }).error).toMatch(/jemand anderem/);
    expect(planWrite(s, 'update_item', { type: 'event', id: idOf('Chor'), fields: { response: 'accepted' } }).action.significant).toBe(true);
    expect(planWrite(s, 'update_item', { type: 'event', id: idOf('Zahnarzt'), fields: { response: 'accepted', title: 'x' } }).error).toMatch(/allein senden/);
  });

  it('keeps the length and the last day when an event moves', () => {
    const find = (title) => rows.find((r) => r.title === title);
    expect(changedEvent(find('Zahnarzt'), { start: '16:30' })).toMatchObject({ date: '2026-12-24', startMin: 990, endMin: 1050 });
    expect(changedEvent(find('Zahnarzt'), { start: '13:00', end: '15:00' })).toMatchObject({ startMin: 780, endMin: 900 });
    expect(changedEvent(find('Silvester'), { title: 'Neujahr' })).toMatchObject({ title: 'Neujahr', startMin: 1320, endMin: 1560 });
    expect(changedEvent(find('Skilager'), { date: '2026-12-27' })).toMatchObject({ date: '2026-12-27', endDate: '2026-12-30', allDay: true });
    expect(eventPayload({ title: 'x', date: '2026-12-24' })).toMatchObject({ allDay: true, endDate: '2026-12-25' });
  });
});

describe('what only the running app offers', () => {
  beforeEach(() => {
    const state = defaultState();
    state.modules = [{ id: 'm1', programId: 'program-emvs', code: 'MATH', title: 'Mathematik', attachments: [], createdAt: 1, updatedAt: 1 }];
    state.notes = [{ id: 'n1', title: 'Ableitungen', body: '', moduleId: 'm1', type: 'note', attachments: [], createdAt: 1, updatedAt: 1 }];
    replaceState(state, { saveNow: false });
  });

  const plan = (state, name, args) => {
    const result = planWrite(state, name, args);
    if (result.error) throw new Error(result.error);
    return result.action;
  };

  it('stays out of the tools for other apps', () => {
    expect(AI_TOOLS).toHaveLength(8);
    expect(JSON.stringify(AI_TOOLS)).not.toMatch(/timetable|settings|copyLessonsFrom|"event"/);
    expect(APP_TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(['control_focus', 'read_file', 'manage_app', 'open_page']));
    expect(planWrite(defaultState(), 'update_item', { type: 'settings', id: 'settings', fields: { theme: 'dark' } }).error).toMatch(/Unbekannte Art/);
    expect(planWrite(defaultState(), 'update_item', { type: 'checklist', id: 'studied', fields: { checked: true } }).error).toMatch(/kann nicht geändert/);
  });

  it('changes settings, periods, favourites and the daily list, and undoes all of it', async () => {
    const state = createStateReader().now();
    const before = structuredClone(get(appState).settings);
    const results = await executeAppActions(
      [
        plan(state, 'update_item', { type: 'settings', id: 'settings', fields: { dayStartsAt: '9:00', workMinutes: 40, layout: 'classic' } }),
        plan(state, 'create_item', { type: 'timetable', fields: { name: '1. Quartal', from: '2026-08-17', to: '2026-11-08' } }),
        plan(state, 'update_item', { type: 'note', id: 'n1', fields: { favorite: true, type: 'summary' } }),
        plan(state, 'update_item', { type: 'checklist', id: 'studied', fields: { checked: true } }),
        plan(state, 'update_item', { type: 'module', id: 'm1', fields: { overviewNoteId: 'n1' } }),
      ],
      state,
    );
    expect(results.map((r) => r.error)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    let now = createStateReader().now();
    expect(runReadTool(now, 'get_item', { type: 'settings', id: 'settings' }, NOW)).toMatchObject({ dayStartsAt: '09:00', workMinutes: 40, layout: 'classic' });
    expect(runReadTool(now, 'list_items', { type: 'timetable' }, NOW).total).toBe(1);
    expect(runReadTool(now, 'get_item', { type: 'note', id: 'n1' }, NOW)).toMatchObject({ favorite: true, type: 'summary' });
    expect(runReadTool(now, 'list_items', { type: 'checklist' }, NOW).items[0].checked).toBe(true);

    expect(await undoAppResults(results)).toBe(0);
    now = createStateReader().now();
    expect(runReadTool(now, 'get_item', { type: 'settings', id: 'settings' }, NOW)).toMatchObject({ dayStartsAt: before.dayStartsAt, workMinutes: 25, layout: 'zen' });
    expect(runReadTool(now, 'list_items', { type: 'timetable' }, NOW).total).toBe(0);
    expect(runReadTool(now, 'get_item', { type: 'note', id: 'n1' }, NOW).favorite).toBeUndefined();
    expect(runReadTool(now, 'list_items', { type: 'checklist' }, NOW).items[0].checked).toBeUndefined();
  });

  it('takes an own accent colour and the text size, and undoes both', async () => {
    const now = () => createStateReader().now();
    const read = () => runReadTool(now(), 'get_item', { type: 'settings', id: 'settings' }, NOW);
    const update = (fields) => plan(now(), 'update_item', { type: 'settings', id: 'settings', fields });
    expect(() => update({ accent: 'petrol' })).toThrow();
    const { accent } = read();
    const results = await executeAppActions([update({ accent: '#0F766E', textSize: 'large' })], now());
    expect(read()).toMatchObject({ accent: '#0f766e', textSize: 'large' });
    await undoAppResults(results);
    expect(read()).toMatchObject({ accent, textSize: 'normal' });
  });

  it('puts a new lesson into the current period', () => {
    const state = createStateReader().now();
    state.settings = { ...state.settings, timetables: [{ id: 't1', name: 'Jahr', from: '2000-01-01', to: '2100-01-01' }] };
    expect(plan(state, 'create_item', { type: 'lesson', fields: { dayOfWeek: 1, start: '08:00', end: '09:00' } }).fields.timetableId).toBe('t1');
  });

  it('answers a failed app action instead of throwing', async () => {
    expect(await runAppTool('read_file', { type: 'module', id: 'm1' })).toMatchObject({ ok: false, error: expect.stringMatching(/keine Datei/) });
    expect(await runAppTool('manage_app', { action: 'sync_calendar' })).toMatchObject({ ok: false });
    expect(await runAppTool('open_page', { page: 'note', id: 'zz' })).toMatchObject({ ok: false });
    expect(await runAppTool('control_focus', { action: 'pause' })).toMatchObject({ ok: false });
  });
});

describe('models that answer imperfectly', () => {
  it('accepts fields as text or beside the type', () => {
    const s = defaultState();
    expect(planWrite(s, 'create_item', { type: 'homework', fields: '{"title":"Lesen"}' }).action.fields.title).toBe('Lesen');
    expect(planWrite(s, 'create_item', { type: 'homework', title: 'Lesen', dueDate: '2026-12-30' }).action.fields.dueDate).toBe('2026-12-30');
  });

  it('removes written-out thinking', () => {
    expect(cleanReply('<think>hm</think>\nHallo')).toBe('Hallo');
    expect(cleanReply('hm\n</think>Hallo')).toBe('Hallo');
  });

  it('tries again on a short limit, not on a long one or another error', async () => {
    const failing = (code, retryAfter) => Object.assign(new Error(code), { code, retryAfter });
    const pause = vi.fn(async () => {});
    const flaky = vi.fn().mockRejectedValueOnce(failing('server')).mockRejectedValueOnce(failing('rate-limit', 5)).mockResolvedValue('ok');
    expect(await withRetry(flaky, { pause })).toBe('ok');
    expect(pause.mock.calls.map((c) => c[0])).toEqual([2, 5]);
    await expect(withRetry(async () => { throw failing('rate-limit', 60); }, { pause })).rejects.toMatchObject({ code: 'rate-limit' });
    await expect(withRetry(async () => { throw failing('auth'); }, { pause })).rejects.toMatchObject({ code: 'auth' });
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('runs app tools and waits for slow reads', async () => {
    const replies = [
      { toolCalls: [{ id: 'a', name: 'control_focus', args: { action: 'start' } }, { id: 'b', name: 'get_agenda', args: {} }] },
      { content: 'Läuft.', toolCalls: [] },
    ];
    const seen = [];
    const chat = async (messages) => (seen.push(messages), replies.shift());
    const runApp = vi.fn(async () => ({ ok: true }));
    const result = await runAgent({ chat, tools: APP_TOOLS, messages: [], getState: async () => appStateWith(), runApp, execute: vi.fn(), confirm: vi.fn(), now: () => NOW });
    expect(result.text).toBe('Läuft.');
    expect(runApp).toHaveBeenCalledWith('control_focus', { action: 'start' });
    expect(seen[1].at(-1).content).toContain('Zahnarzt');
  });
});

describe('conversations', () => {
  it('survive a reload with everything that was running marked as over', () => {
    const { list, currentId } = normalizeChats({
      currentId: 'c1',
      list: [{ id: 'c1', title: 'x', updatedAt: 1, messages: [{ role: 'user', text: 'Hallo' }, { role: 'actions', status: 'pending', actions: [] }, { role: 'assistant', text: 'Ha', pending: true }, null] }],
    });
    expect(currentId).toBe('c1');
    expect(list[0].messages.map((m) => [m.role, m.status, m.pending, m.aborted])).toEqual([
      ['user', undefined, undefined, undefined],
      ['actions', 'expired', undefined, undefined],
      ['assistant', undefined, false, true],
    ]);
    expect(normalizeChats('kaputt').list).toHaveLength(1);
  });

  it('tell the model what was changed, with ids', () => {
    const action = { op: 'create', type: 'exam', title: 'Mathe' };
    const history = historyOf([
      { role: 'user', text: 'Trag Mathe ein' },
      { role: 'activity', reads: [] },
      { role: 'actions', status: 'undone', actions: [action], results: [{ ok: true, id: 'e9' }] },
      { role: 'assistant', text: 'Eingetragen.' },
    ]);
    expect(history.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(history[1].content).toMatch(/id e9\): ausgeführt, vom Nutzer rückgängig gemacht[\s\S]*Eingetragen\./);
  });
});
