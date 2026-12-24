import { describe, expect, it } from 'vitest';
import { appointmentExternal, isAppointment } from '../src/lib/data/appointments.js';
import { normalizeState } from '../src/lib/data/entities.js';
import { conflictText, dayLoad, sessionConflicts } from '../src/lib/data/planning.js';
import { currentGap, dayContext, rankCandidates, todayTimeline } from '../src/lib/data/today.js';
import { buildEvents } from '../src/lib/services/calendarExport.js';
import { yearModel } from '../src/lib/components/calendar/spatialCalendar.js';
import { fromRow, toRow } from '../src/lib/services/cloudMap.js';
import { dueReminders, islandContent } from '../desktop/companion/src/logic.js';

const DAY = '2026-12-22';
const now = new Date(`${DAY}T10:00:00`);
const external = appointmentExternal({ location: 'Bahnhofstrasse 1', description: 'Karte mitnehmen' });
const state = () =>
  normalizeState({
    sessions: [
      { id: 'a1', title: 'Zahnarzt', date: DAY, start: '14:00', minutes: 60, external },
      { id: 'a2', title: 'Geburtstag', date: DAY, start: '', minutes: 60, external: appointmentExternal() },
      { id: 's1', title: 'Analysis', date: DAY, start: '14:30', minutes: 60 },
    ],
    settings: { dayStartsAt: '08:00', dayEndsAt: '20:00' },
  });

describe('plain appointments', () => {
  it('survive the cloud and may last longer than a study session', () => {
    const long = normalizeState({ sessions: [{ id: 'a', title: 'Ausflug', date: DAY, start: '08:00', minutes: 720, external }] }).sessions[0];
    expect(long.minutes).toBe(720);
    const back = fromRow('sessions', JSON.parse(JSON.stringify(toRow('sessions', long))));
    expect(isAppointment(back)).toBe(true);
    expect(back.external).toEqual(external);
  });

  it('take time but are no planned study time', () => {
    const load = dayLoad(state(), DAY, new Date(`${DAY}T00:00:00`));
    expect(load.plannedMinutes).toBe(60);
    expect(load.freeMinutes).toBe(12 * 60 - 90); // the all-day one blocks nothing
    expect(dayContext(state(), now).plannedMinutes).toBe(60);
  });

  it('are never suggested as work and never blamed for a clash', () => {
    const s = state();
    expect(rankCandidates(s, now).map((c) => c.id)).toEqual(['s1']);
    expect(sessionConflicts(s, s.sessions[0])).toEqual([]);
    expect(conflictText(sessionConflicts(s, s.sessions[2]))).toBe('Überschneidet sich mit einem Termin');
    expect(currentGap(s, now)).toMatchObject({ until: '14:00', label: 'Termin' });
    expect(todayTimeline(s, now).items.find((i) => i.id === 'a1')).toMatchObject({ title: 'Zahnarzt', detail: 'Bahnhofstrasse 1' });
  });

  it('go to other calendars under their own name', () => {
    const ev = buildEvents(state(), { from: DAY, to: DAY }).find((e) => e.uid === 'session-a1@studyhub');
    expect(ev).toMatchObject({ summary: 'Zahnarzt', description: 'Bahnhofstrasse 1\nKarte mitnehmen', startMin: 840, endMin: 900 });
  });

  it('have their own calendar filter', () => {
    const count = (categories) => yearModel(2026, state(), categories, now)[11].sessionCount;
    expect(count({})).toBe(3);
    expect(count({ events: false })).toBe(1);
    expect(count({ sessions: false })).toBe(2);
  });

  it('are called «Termin» in the desktop app', () => {
    const at = new Date(`${DAY}T13:56:00`);
    expect(islandContent({ state: state(), now: at })).toMatchObject({ title: 'Zahnarzt', detail: 'Termin in 4 Min' });
    expect(dueReminders(state(), at)).toMatchObject([{ title: 'Termin in 4 Min', body: 'Zahnarzt' }]);
  });
});
