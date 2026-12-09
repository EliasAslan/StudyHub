import { describe, it, expect } from 'vitest';
import { normalizeState } from '../src/lib/data/entities.js';
import {
  inferReminderCategory,
  parseReminderInput,
  advanceRecurringReminder,
  evaluateAlerts,
  formatReminderWhen,
  quickTimePresets,
} from '../src/lib/data/reminders.js';
import { createWorkTimer, STATUS } from '../src/lib/services/pomodoro.js';

const at = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min, 0, 0);

describe('inferReminderCategory', () => {
  it('detects phone/call intent from German and English keywords', () => {
    expect(inferReminderCategory('Herr Keller anrufen')).toBe('call');
    expect(inferReminderCategory('Rückruf wegen Technik')).toBe('call');
    expect(inferReminderCategory('Call Sarah back')).toBe('call');
  });

  it('detects study intent and falls back to personal', () => {
    expect(inferReminderCategory('Mathe Prüfung vorbereiten')).toBe('study');
    expect(inferReminderCategory('Blumen giessen')).toBe('personal');
  });
});

describe('parseReminderInput', () => {
  const base = at(2026, 12, 2, 16, 0); // Wed 2 Dec 2026, 16:00

  it('parses relative minutes and strips the time expression from title', () => {
    const p = parseReminderInput('Herr Keller anrufen in 20 min', base);
    expect(p.title).toBe('Herr Keller anrufen');
    expect(p.category).toBe('call');
    expect(p.explicitTime).toBe(true);
    expect(p.dueAt).toBe(at(2026, 12, 2, 16, 20).getTime());
  });

  it('parses explicit clock times and rolls to tomorrow if already passed', () => {
    const evening = parseReminderInput('Kunde zurückrufen 19:30', base);
    expect(evening.title).toBe('Kunde zurückrufen');
    expect(evening.dueAt).toBe(at(2026, 12, 2, 19, 30).getTime());

    const passed = parseReminderInput('Bäcker 08:15', base);
    expect(passed.dueAt).toBe(at(2026, 12, 3, 8, 15).getTime());
  });

  it('parses German phrasing like "heute abend" and "morgen früh"', () => {
    const tonight = parseReminderInput('Show-Technik testen heute abend', base);
    expect(tonight.explicitTime).toBe(true);
    expect(tonight.dueAt).toBe(at(2026, 12, 2, 19, 0).getTime());

    const tomorrowMorning = parseReminderInput('E-Mail senden morgen früh', base);
    expect(tomorrowMorning.dueAt).toBe(at(2026, 12, 3, 8, 30).getTime());
  });

  it('leaves dueAt null with explicitTime=false when no time is provided', () => {
    const p = parseReminderInput('Kabel einpacken', base);
    expect(p.explicitTime).toBe(false);
    expect(p.dueAt).toBeNull();
  });
});

describe('advanceRecurringReminder', () => {
  it('advances daily and weekly reminders and returns null for one-shot reminders', () => {
    const base = at(2026, 12, 2, 19, 0).getTime();
    expect(advanceRecurringReminder({ dueAt: base, repeat: 'none' })).toBeNull();

    const daily = advanceRecurringReminder({ dueAt: base, repeat: 'daily' }, base);
    expect(new Date(daily).getDate()).toBe(3);
    expect(new Date(daily).getHours()).toBe(19);

    const weekly = advanceRecurringReminder({ dueAt: base, repeat: 'weekly' }, base);
    expect(new Date(weekly).getDate()).toBe(9);
  });
});

describe('evaluateAlerts', () => {
  const baseState = normalizeState({
    modules: [{ id: 'm1', code: 'M294', title: 'Frontend' }],
    lessons: [{ id: 'l1', dayOfWeek: 3, start: '09:00', end: '10:30', moduleId: 'm1', room: 'C12' }],
    sessions: [{ id: 's1', title: 'React üben', date: '2026-12-02', start: '15:00', minutes: 45 }],
    exams: [{ id: 'e1', title: 'JavaScript Test', date: '2026-12-02', time: '14:00', moduleId: 'm1' }],
    homework: [{ id: 'h1', title: 'Übungsblatt 4', dueDate: '2026-12-02', done: false }],
    reminders: [
      {
        id: 'r1',
        title: 'Herr Keller anrufen',
        note: 'Wegen Show-Technik',
        dueAt: at(2026, 12, 2, 19, 30).getTime(),
        category: 'call',
        repeat: 'none',
        done: false,
      },
    ],
  });

  it('fires custom personal/call reminders when due and respects snooze and done', () => {
    expect(evaluateAlerts(baseState, { now: at(2026, 12, 2, 19, 25) }).some((a) => a.reminderId === 'r1')).toBe(false);
    const due = evaluateAlerts(baseState, { now: at(2026, 12, 2, 19, 30) });
    const callAlert = due.find((a) => a.reminderId === 'r1');
    expect(callAlert).toBeTruthy();
    expect(callAlert.icon).toBe('phone');
    expect(callAlert.title).toBe('Herr Keller anrufen');

    // Snoozed into the future hides it until snooze expires
    const snoozedState = {
      ...baseState,
      reminders: [{ ...baseState.reminders[0], snoozedUntil: at(2026, 12, 2, 19, 45).getTime() }],
    };
    expect(evaluateAlerts(snoozedState, { now: at(2026, 12, 2, 19, 35) }).some((a) => a.reminderId === 'r1')).toBe(false);
    expect(evaluateAlerts(snoozedState, { now: at(2026, 12, 2, 19, 45) }).some((a) => a.reminderId === 'r1')).toBe(true);
  });

  it('fires schedule alerts for upcoming lessons, planned sessions, and exams', () => {
    const lessonAlerts = evaluateAlerts(baseState, { now: at(2026, 12, 2, 8, 56) });
    expect(lessonAlerts.some((a) => a.source === 'lesson' && a.title.includes('Frontend'))).toBe(true);

    const examAlerts = evaluateAlerts(baseState, { now: at(2026, 12, 2, 13, 40) });
    expect(examAlerts.some((a) => a.source === 'exam' && a.body === 'JavaScript Test')).toBe(true);

    const sessionAlerts = evaluateAlerts(baseState, { now: at(2026, 12, 2, 14, 56) });
    expect(sessionAlerts.some((a) => a.source === 'session' && a.body.includes('React üben'))).toBe(true);
  });

  it('fires calm daily homework nudge from 08:30 and honors category preferences', () => {
    expect(evaluateAlerts(baseState, { now: at(2026, 12, 2, 8, 15) }).some((a) => a.source === 'homework')).toBe(false);
    const hwAlerts = evaluateAlerts(baseState, { now: at(2026, 12, 2, 9, 30) });
    expect(hwAlerts.some((a) => a.source === 'homework')).toBe(true);

    const disabled = evaluateAlerts(baseState, {
      now: at(2026, 12, 2, 9, 30),
      prefs: { notifyHomework: false },
    });
    expect(disabled.some((a) => a.source === 'homework')).toBe(false);
  });

  it('fires focus timer completion alerts', () => {
    const doneTimer = { ...createWorkTimer({ minutes: 25, now: at(2026, 12, 2, 10, 0).getTime() }), status: STATUS.workDone };
    const alerts = evaluateAlerts(baseState, { now: at(2026, 12, 2, 10, 25), timer: doneTimer });
    expect(alerts.some((a) => a.source === 'timer')).toBe(true);
  });
});

describe('formatReminderWhen & quickTimePresets', () => {
  it('formats relative labels and builds clean future presets', () => {
    const now = at(2026, 12, 2, 15, 0);
    expect(formatReminderWhen(at(2026, 12, 2, 19, 30).getTime(), now)).toBe('Heute · 19:30');
    expect(formatReminderWhen(at(2026, 12, 3, 9, 0).getTime(), now)).toBe('Morgen · 09:00');
    const presets = quickTimePresets(now);
    expect(presets.length).toBeGreaterThanOrEqual(4);
    expect(presets.every((p) => p.dueAt > now.getTime())).toBe(true);
  });
});
