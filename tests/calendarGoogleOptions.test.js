import { describe, it, expect, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { reminderLabel, timedParts, fromTimedParts, allDayParts, fromAllDayParts, remindersText, mirrorReminderOptions } from '../src/lib/data/reminders.js';
import { calendarShape, eventShape, eventPatch, reminderBody } from '../src/lib/services/calendarSync/google.js';
import { visibleBusy, calendarIsShown, calendarLinks, setReminder, reminderFor, externalPayload, writableCalendars } from '../src/lib/services/calendarSync/index.js';

describe('reminder labels and parts', () => {
  it('reads timed reminders like Google', () => {
    expect(reminderLabel(60)).toBe('1 Stunde vorher');
    expect(reminderLabel(30)).toBe('30 Minuten vorher');
    expect(reminderLabel(1440)).toBe('1 Tag vorher');
    expect(reminderLabel(10080)).toBe('1 Woche vorher');
    expect(reminderLabel(0)).toBe('Zu Beginn');
    expect(timedParts(120)).toEqual({ amount: 2, unit: 'hours' });
    expect(fromTimedParts(2, 'hours')).toBe(120);
  });
  it('reads whole-day reminders as day before at a time', () => {
    expect(reminderLabel(900, true)).toBe('Am Vortag um 09:00');
    expect(allDayParts(2340)).toEqual({ days: 2, time: '09:00' });
    expect(fromAllDayParts(1, '18:00')).toBe(360);
    expect(fromAllDayParts(0, '09:00')).toBe(0);
  });
  it('lists reminders of an event, calendar defaults when used', () => {
    expect(remindersText({ useDefault: true }, [{ method: 'popup', minutes: 30 }])).toBe('30 Minuten vorher');
    expect(remindersText({ useDefault: false, overrides: [] }, [{ minutes: 30 }])).toBe('Keine Erinnerung');
    expect(remindersText({ useDefault: false, overrides: [{ method: 'email', minutes: 60 }] })).toBe('1 Stunde vorher (E-Mail)');
  });
  it('offers day-before choices for deadlines', () => {
    const opts = mirrorReminderOptions('homework').map((o) => o.label);
    expect(opts).toContain('Am Vortag um 09:00');
  });
});

describe('Google calendars and events', () => {
  const holidays = calendarShape({ id: 'de.german#holiday@group.v.calendar.google.com', summary: 'Feiertage in Deutschland', backgroundColor: '#16a765', accessRole: 'reader', selected: true });
  const main = calendarShape({ id: 'me@example.com', summary: 'me@example.com', summaryOverride: 'Niklas', primary: true, accessRole: 'owner', backgroundColor: '#039be5', defaultReminders: [{ method: 'popup', minutes: 30 }] });

  it('marks read-only calendars', () => {
    expect(holidays.writable).toBe(false);
    expect(main).toMatchObject({ name: 'Niklas', writable: true, primary: true, defaultReminders: [{ method: 'popup', minutes: 30 }] });
  });

  it('keeps reminders, guests and colour of an event', () => {
    const ev = eventShape(
      {
        id: 'e1',
        summary: 'Treffen',
        colorId: '11',
        start: { dateTime: '2026-12-22T10:00:00+01:00' },
        end: { dateTime: '2026-12-22T11:00:00+01:00' },
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] },
        organizer: { self: true },
        attendees: [
          { email: 'me@example.com', self: true, organizer: true, responseStatus: 'accepted' },
          { email: 'anna@example.com', displayName: 'Anna', responseStatus: 'tentative' },
          { email: 'raum@resource.calendar.google.com', resource: true },
        ],
      },
      main,
    );
    expect(ev).toMatchObject({ calendarId: 'me@example.com', calendarName: 'Niklas', color: '#d50000', editable: true, deletable: true });
    expect(ev.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] });
    expect(ev.guests.map((g) => [g.email, g.status])).toEqual([
      ['me@example.com', 'accepted'],
      ['anna@example.com', 'tentative'],
    ]);
  });

  it('does not offer to change or delete holidays', () => {
    const ev = eventShape({ id: 'h', summary: 'Weihnachten', start: { date: '2026-12-25' }, end: { date: '2026-12-26' }, organizer: { email: 'x' } }, holidays);
    expect(ev).toMatchObject({ allDay: true, editable: false, deletable: false, color: '#16a765' });
  });

  it('sends reminders and guests to Google', () => {
    const body = eventPatch({
      title: 'Lernen',
      allDay: false,
      startIso: 'a',
      endIso: 'b',
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }, { method: 'popup', minutes: 60 }, { method: 'email', minutes: 1440 }] },
      guests: [{ email: 'anna@example.com' }],
      colorId: '',
      free: true,
    });
    expect(body.reminders).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 60 }, { method: 'email', minutes: 1440 }] });
    expect(body.attendees).toEqual([{ email: 'anna@example.com' }]);
    expect(body.colorId).toBeNull();
    expect(body.transparency).toBe('transparent');
  });

  it('turns the mirror reminder setting into Google reminders', () => {
    expect(reminderBody('default')).toBeNull();
    expect(reminderBody('none')).toEqual({ useDefault: false, overrides: [] });
    expect(reminderBody(60)).toEqual({ useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] });
  });
});

describe('showing and hiding calendars', () => {
  const busy = {
    calendars: { google: [{ id: 'a', selected: true }, { id: 'h', selected: false }] },
    byDate: { '2026-12-22': [{ provider: 'google', calendarId: 'a', start: 60, end: 120 }, { provider: 'outlook', calendarId: '', start: 0, end: 30 }] },
    allDay: { '2026-12-25': [{ provider: 'google', calendarId: 'h', title: 'Weihnachten' }] },
  };
  it('follows Google’s own ticks until changed here', () => {
    expect(calendarIsShown({}, 'google', { id: 'h', selected: false })).toBe(false);
    expect(calendarIsShown({ 'google:h': true }, 'google', { id: 'h', selected: false })).toBe(true);
  });
  it('drops events of hidden calendars', () => {
    expect(visibleBusy(busy, {}).allDay['2026-12-25']).toEqual([]);
    expect(visibleBusy(busy, { 'google:h': true }).allDay['2026-12-25']).toHaveLength(1);
    expect(visibleBusy(busy, { 'google:a': false }).byDate['2026-12-22']).toEqual([{ provider: 'outlook', calendarId: '', start: 0, end: 30 }]);
  });
  it('offers the main calendar when the list is unknown', () => {
    expect(writableCalendars({}, 'google').map((c) => c.id)).toEqual(['primary']);
  });
});

describe('reminders of mirrored entries', () => {
  beforeEach(() => {
    calendarLinks.update((all) => ({
      ...all,
      google: { ...all.google, connected: true, mapping: { 'exam-1@studyhub': { remoteId: 'r1', hash: 'h1' }, 'session-2@studyhub': { remoteId: 'r2', hash: 'h2' } } },
    }));
  });
  it('marks only that kind for a new push', () => {
    setReminder('google', 'exams', 1440);
    const link = get(calendarLinks).google;
    expect(link.mapping['exam-1@studyhub'].hash).toBe('');
    expect(link.mapping['session-2@studyhub'].hash).toBe('h2');
    expect(reminderFor(link, 'exam-1@studyhub')).toBe(1440);
    expect(reminderFor(link, 'session-2@studyhub')).toBe('default');
  });
});

describe('dialog payload', () => {
  it('passes the extra fields through', () => {
    const p = externalPayload({ title: 'x', date: '2026-12-22', endDate: '2026-12-23', allDay: true, calendarId: 'c', reminders: { useDefault: true } });
    expect(p).toMatchObject({ title: 'x', date: '2026-12-22', endDate: '2026-12-23', calendarId: 'c', reminders: { useDefault: true } });
  });
});
