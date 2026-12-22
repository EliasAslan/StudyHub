import { describe, expect, it } from 'vitest';
import { parseCapture, parseDatePhrase, parseClockTime } from '../src/lib/data/naturalDate.js';

// Monday 2026-12-07, 10:00
const NOW = new Date(2026, 11, 7, 10, 0);
const state = {
  modules: [
    { id: 'm1', code: 'M294', title: 'Frontend' },
    { id: 'm2', code: 'DE', title: 'Deutsch' },
    { id: 'm3', code: 'MA', title: 'Mathematik' },
    { id: 'm4', code: 'FR', title: 'Französisch' },
  ],
};

describe('quick capture words & smart writing', () => {
  it('reads relative days, weekdays, and German/English phrases', () => {
    expect(parseCapture('Blatt 3 morgen', state, NOW)).toMatchObject({ title: 'Blatt 3', dueDate: '2026-12-08' });
    expect(parseCapture('Vokabeln bis fr', state, NOW)).toMatchObject({ title: 'Vokabeln', dueDate: '2026-12-11' });
    expect(parseCapture('Lesen Montag', state, NOW).dueDate).toBe('2026-12-14');
    expect(parseCapture('Projekt nächste Woche', state, NOW)).toMatchObject({ title: 'Projekt', dueDate: '2026-12-14' });
    expect(parseCapture('Aufsatz in 3 Tagen', state, NOW)).toMatchObject({ title: 'Aufsatz', dueDate: '2026-12-10' });
    expect(parseCapture('Vortrag in 2 Wochen', state, NOW)).toMatchObject({ title: 'Vortrag', dueDate: '2026-12-21' });
    expect(parseCapture('Quiz tomorrow', state, NOW)).toMatchObject({ title: 'Quiz', dueDate: '2026-12-08' });
    expect(parseCapture('Prüfung nächsten Freitag', state, NOW)).toMatchObject({ title: 'Prüfung', dueDate: '2026-12-18' });
  });

  it('reads dates, month names, and rolls past dates to next year', () => {
    expect(parseCapture('Test am 12.12.', state, NOW)).toMatchObject({ title: 'Test', dueDate: '2026-12-12' });
    expect(parseCapture('Test 12.12', state, NOW)).toMatchObject({ title: 'Test', dueDate: '2026-12-12' });
    expect(parseCapture('Abgabe 3.1.', state, NOW).dueDate).toBe('2027-01-03');
    expect(parseCapture('Abgabe 31.2.', state, NOW).dueDate).toBeNull();
    expect(parseCapture('Prüfung 15. Dez', state, NOW)).toMatchObject({ title: 'Prüfung', dueDate: '2026-12-15' });
    expect(parseCapture('Abgabe 5. Januar', state, NOW)).toMatchObject({ title: 'Abgabe', dueDate: '2027-01-05' });
  });

  it('combines weekday, clock time, and school subject abbreviations', () => {
    const r1 = parseCapture('FR Mathe', state, NOW);
    expect(r1).toMatchObject({ dueDate: '2026-12-11', moduleId: 'm3', title: '' });

    const r2 = parseCapture('FR 08:15 Mathe', state, NOW);
    expect(r2).toMatchObject({ dueDate: '2026-12-11', time: '08:15', moduleId: 'm3', title: '' });

    const r3 = parseCapture('Prüfung FR um 14 Uhr Deutsch', state, NOW);
    expect(r3).toMatchObject({ title: 'Prüfung', dueDate: '2026-12-11', time: '14:00', moduleId: 'm2' });

    const r4 = parseCapture('M294 Auftrag 4 morgen 45min !', state, NOW);
    expect(r4).toMatchObject({ title: 'Auftrag 4', moduleId: 'm1', dueDate: '2026-12-08', estimateMinutes: 45, important: true });

    const r5 = parseCapture('#de Gedicht 1.5h', state, NOW);
    expect(r5).toMatchObject({ title: 'Gedicht', moduleId: 'm2', estimateMinutes: 90 });

    const r6 = parseCapture('Lernen 30 min wichtig', state, NOW);
    expect(r6).toMatchObject({ title: 'Lernen', estimateMinutes: 30, important: true });
  });

  it('handles FR weekday vs module collision cleanly and supports overrides', () => {
    // When another date is present, FR resolves cleanly as the module!
    const withDate = parseCapture('FR Vokabeln morgen', state, NOW);
    expect(withDate).toMatchObject({ title: 'Vokabeln', dueDate: '2026-12-08', moduleId: 'm4' });

    // Without another date, FR defaults to Freitag AND flags ambiguity with module alternative
    const ambig = parseCapture('FR Vokabeln', state, NOW);
    expect(ambig.dueDate).toBe('2026-12-11');
    const frTok = ambig.tokens.find((t) => t.raw === 'FR');
    expect(frTok?.ambiguous).toBe(true);
    expect(frTok?.alternatives.some((a) => a.kind === 'module' && a.value === 'm4')).toBe(true);

    // Switching override to module resolves FR as Französisch instead of Friday
    const asMod = parseCapture('FR Vokabeln', state, NOW, { overrides: { [frTok.id]: 'module' } });
    expect(asMod).toMatchObject({ title: 'Vokabeln', dueDate: null, moduleId: 'm4' });

    // Switching override to literal keeps FR in the title
    const asLiteral = parseCapture('FR Vokabeln', state, NOW, { overrides: { [frTok.id]: 'literal' } });
    expect(asLiteral).toMatchObject({ title: 'FR Vokabeln', dueDate: null, moduleId: null });
  });

  it('respects allow flags so exam mode does not strip estimate or importance', () => {
    const exam = parseCapture('Mathe Prüfung! 45min FR 08:15', state, NOW, {
      allow: { date: true, time: true, module: true, estimate: false, important: false },
    });
    expect(exam).toMatchObject({
      title: 'Prüfung! 45min',
      dueDate: '2026-12-11',
      time: '08:15',
      moduleId: 'm3',
      estimateMinutes: null,
      important: false,
    });
  });

  it('leaves ordinary lowercase words alone', () => {
    const r = parseCapture('Mo und Di Notizen vergleichen', state, NOW);
    expect(r.dueDate).toBe('2026-12-14');
    expect(r.title).toBe('und Di Notizen vergleichen');
    expect(parseCapture('de Text lesen', state, NOW).moduleId).toBeNull();
  });

  it('parses standalone date phrases for DatePicker and clock times', () => {
    expect(parseDatePhrase('morgen', NOW)).toBe('2026-12-08');
    expect(parseDatePhrase('FR', NOW)).toBe('2026-12-11');
    expect(parseDatePhrase('nächste Woche', NOW)).toBe('2026-12-14');
    expect(parseDatePhrase('12.12', NOW)).toBe('2026-12-12');
    expect(parseDatePhrase('3.1.', NOW)).toBe('2027-01-03');
    expect(parseDatePhrase('not a date', NOW)).toBeNull();
    expect(parseDatePhrase('', NOW)).toBe('');

    expect(parseClockTime('08:15')).toMatchObject({ time: '08:15', hours: 8, minutes: 15 });
    expect(parseClockTime('14.30', 'um', '')).toMatchObject({ time: '14:30', consumePrev: true });
    expect(parseClockTime('14.30', '', '')).toBeNull();
  });
});

describe('sentence-style quick entry', () => {
  const st = { modules: [{ id: 'm1', code: 'FR', title: 'Französisch' }] };
  const now = new Date('2026-12-14T10:00:00');

  it('keeps softeners like "ca." or "ungefähr" out of the title', () => {
    const a = parseCapture('Französisch Übungen für Freitag, ungefähr 30 Minuten', st, now);
    expect(a).toMatchObject({ title: 'Übungen', dueDate: '2026-12-18', moduleId: 'm1', estimateMinutes: 30 });
    expect(parseCapture('Vokabeln etwa 1 Stunde', st, now)).toMatchObject({ title: 'Vokabeln', estimateMinutes: 60 });
    expect(parseCapture('Lesen ca. 45min', st, now)).toMatchObject({ title: 'Lesen', estimateMinutes: 45 });
  });

  it('reads FR as the module when another word already names the weekday, and still offers the date', () => {
    const r = parseCapture('FR Übungen bis Freitag', st, now);
    expect(r).toMatchObject({ title: 'Übungen', dueDate: '2026-12-18', moduleId: 'm1' });
    const fr = r.tokens.find((t) => t.raw === 'FR');
    expect(fr.ambiguous).toBe(true);
    expect(fr.alternatives.map((o) => o.kind)).toContain('date');
  });

  it('still reads a lone FR as Friday, with the module one tap away', () => {
    const r = parseCapture('FR Übungen', st, now);
    expect(r.dueDate).toBe('2026-12-18');
    expect(r.tokens[0].alternatives.some((o) => o.kind === 'module')).toBe(true);
  });
});

describe('token positions', () => {
  it('point at the typed characters, also with extra spaces and phrases', () => {
    const state = { modules: [{ id: 'ma', code: 'MA', title: 'Mathematik' }] };
    for (const text of ['Blatt  4 bis FR  MA 45 min', 'MA nächsten Freitag Serie 3!']) {
      const { tokens } = parseCapture(text, state, new Date('2026-12-22T10:00:00'));
      expect(tokens.length).toBeGreaterThan(2);
      for (const t of tokens) expect(text.slice(t.from, t.to).replace(/\s+/g, ' ')).toBe(t.raw);
    }
  });
});

describe('clock ranges', () => {
  const allow = { range: true };
  const read = (text, opts = { allow }) => parseCapture(text, state, NOW, opts);

  it('reads begin and end in the usual spellings', () => {
    for (const text of ['Mathe üben 14-16 Uhr', 'Mathe üben 14:00–16:00', 'Mathe üben von 14 bis 16 Uhr', 'Mathe üben um 14:00 - 16 Uhr', 'Mathe üben 14 Uhr bis 16 Uhr', 'Mathe üben 14:00-16']) {
      expect(read(text), text).toMatchObject({ title: 'üben', moduleId: 'm3', time: '14:00', rangeMinutes: 120, dueDate: null });
    }
    expect(read('Zahnarzt FR 8.15-9.00 Uhr')).toMatchObject({ title: 'Zahnarzt', time: '08:15', rangeMinutes: 45, dueDate: '2026-12-11' });
  });

  it('leaves page and verse numbers alone', () => {
    for (const text of ['Buch S. 84-86', 'Aufgaben 3 bis 5', 'Joh 3:16-18', 'Lesen 16-14 Uhr']) {
      expect(read(text).rangeMinutes, text).toBe(null);
    }
  });

  it('is only read where a length can be stored, and can stay text', () => {
    expect(read('Lernen 14:00-16:00', {})).toMatchObject({ time: null, rangeMinutes: null });
    expect(read('Lernen 14-16 Uhr', { allow, overrides: { '14-16 uhr': 'literal' } })).toMatchObject({ title: 'Lernen 14-16 Uhr', time: null });
  });
});
