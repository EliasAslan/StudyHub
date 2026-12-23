import { describe, it, expect, vi } from 'vitest';
import { normalizeState } from '../src/lib/data/entities.js';
import {
  MODES,
  SHAPES,
  CAPTION_CLEAR,
  IDLE_SIZE,
  shapesFor,
  placeWindow,
  windowPlacement,
  stageLayout,
  normalizePrefs,
  islandContent,
  dueReminders,
  isNewerVersion,
  updateProgress,
  formatBytes as formatUpdateBytes,
  formatTimeLeft,
  describeUpdateError,
  pickUpdateAsset,
} from '../desktop/companion/src/logic.js';
import { createFileAdapter } from '../desktop/companion/src/fileStorage.js';
import { pickCompanionRelease, formatBytes } from '../src/lib/services/companionRelease.js';
import { createWorkTimer, pauseTimerState, STATUS } from '../src/lib/services/pomodoro.js';

const work = { x: 0, y: 0, width: 1920, height: 1040 };
const at = (h, m = 0) => new Date(2026, 11, 2, h, m);
const inside = (outer, inner) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height;
const ALL = [];
for (const style of ['notch', 'island']) for (const position of ['center', 'left', 'right']) ALL.push(normalizePrefs({ style, position }));

describe('placeWindow', () => {
  it('puts the stage flush on the top edge, centred, by default', () => {
    const p = placeWindow(normalizePrefs({}), 'stage', work);
    expect(p).toMatchObject({ x: (1920 - MODES.stage.width) / 2, y: 0, width: MODES.stage.width });
  });

  it('pins left and right to their side of the top edge; the panel keeps a margin', () => {
    const right = placeWindow(normalizePrefs({ position: 'right' }), 'stage', work);
    expect(right.x + right.width).toBe(1920);
    expect(right.y).toBe(0);
    expect(placeWindow(normalizePrefs({ position: 'left' }), 'stage', work)).toMatchObject({ x: 0, y: 0 });
    const panel = placeWindow(normalizePrefs({ position: 'right' }), 'panel', work);
    expect(panel.x + panel.width).toBe(1920 - 8);
    expect(panel.y).toBe(8);
  });

  it('moves sideways by the offset but never leaves the work area', () => {
    const base = placeWindow(normalizePrefs({}), 'stage', work);
    expect(placeWindow(normalizePrefs({ offset: 120 }), 'stage', work).x).toBe(base.x + 120);
    expect(placeWindow(normalizePrefs({ position: 'left', offset: -300 }), 'stage', work).x).toBe(0);
    expect(placeWindow(normalizePrefs({ position: 'right', offset: 300 }), 'stage', work).x + MODES.stage.width + CAPTION_CLEAR).toBe(1920);
  });

  it('never leaves a small work area and works on a second screen with an offset', () => {
    const p = placeWindow(normalizePrefs({}), 'panel', { x: 0, y: 0, width: 800, height: 500 });
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(placeWindow(normalizePrefs({}), 'stage', { x: 1920, y: 0, width: 1280, height: 680 }).x).toBe(1920 + (1280 - MODES.stage.width) / 2);
  });

  it('tells the shell the side, offset and display, not pixels (it scales per monitor)', () => {
    expect(windowPlacement(normalizePrefs({ offset: 40, monitor: 'DISPLAY2' }), 'stage')).toMatchObject({ align: 'center', offset: 40, margin: 0, monitor: 'DISPLAY2' });
    expect(windowPlacement(normalizePrefs({ position: 'right', offset: 40 }), 'panel')).toMatchObject({ align: 'right', offset: 0, margin: 8 });
  });
});

describe('stageLayout', () => {
  it('keeps every shape inside the stage window, for both looks and every side', () => {
    for (const prefs of ALL) {
      for (const state of ['notch', 'pill', 'expanded']) {
        const { rect, hit, stage } = stageLayout(prefs, state);
        const box = { x: 0, y: 0, width: stage.width, height: stage.height };
        expect(inside(box, rect)).toBe(true);
        expect(inside(box, hit)).toBe(true);
      }
    }
  });

  it('the notch look touches the edge; the island floats a few pixels below it', () => {
    expect(stageLayout(normalizePrefs({}), 'notch').rect.y).toBe(0);
    expect(stageLayout(normalizePrefs({}), 'expanded').rect.y).toBe(0);
    const island = stageLayout(normalizePrefs({ style: 'island' }), 'notch');
    expect(island.rect.y).toBeGreaterThan(0);
    expect(island.rect.y).toBeLessThan(12);
    // Its mouse area still reaches the screen edge, where the pointer stops.
    expect(island.hit.y).toBe(0);
  });

  it('centres the notch and grows downwards from the same middle', () => {
    const prefs = normalizePrefs({});
    for (const state of ['notch', 'pill', 'expanded']) {
      const { rect, stage } = stageLayout(prefs, state);
      expect(rect.x + rect.width / 2).toBe(stage.width / 2);
    }
  });

  it('uses the idle size from the settings, clamped to sensible limits', () => {
    expect(SHAPES.notch).toMatchObject({ width: IDLE_SIZE.notch.width, height: IDLE_SIZE.notch.height });
    expect(shapesFor(normalizePrefs({ size: { width: 240, height: 14 } })).notch).toMatchObject({ width: 240, height: 14 });
    expect(shapesFor(normalizePrefs({ size: { width: 9999, height: -4 } })).notch).toMatchObject({ width: 320, height: 4 });
    expect(shapesFor(normalizePrefs({ style: 'island', size: { width: 10, height: 100 } })).notch).toMatchObject({ width: 80, height: 36 });
  });

  it('the mouse areas hug the visible shape: nothing invisible catches clicks beside it', () => {
    for (const prefs of ALL) {
      const exp = stageLayout(prefs, 'expanded');
      expect(exp.hit.width).toBeLessThanOrEqual(exp.rect.width + 8);
      expect(exp.hit.height).toBeLessThanOrEqual(exp.rect.y + exp.rect.height + 6);
      const notch = stageLayout(prefs, 'notch');
      expect(inside(notch.hit, notch.rect)).toBe(true);
    }
  });

  it('the pill covers the notch area, so the pointer that opened it is still over it', () => {
    for (const prefs of ALL) {
      expect(inside(stageLayout(prefs, 'pill').hit, stageLayout(prefs, 'notch').hit)).toBe(true);
    }
  });

  it('keeps the default notch mouse band thin, so title bars below stay usable', () => {
    expect(stageLayout(normalizePrefs({}), 'notch').hit.height).toBeLessThanOrEqual(11);
  });

  it('right: nothing takes the mouse over the caption buttons of a maximised window', () => {
    for (const style of ['notch', 'island']) {
      const prefs = normalizePrefs({ style, position: 'right' });
      for (const state of ['notch', 'pill', 'expanded']) {
        const { hit, stage } = stageLayout(prefs, state);
        expect(hit.x + hit.width).toBeLessThanOrEqual(stage.width - CAPTION_CLEAR);
      }
    }
  });
});

describe('normalizePrefs', () => {
  it('falls back to defaults for junk', () => {
    expect(
      normalizePrefs({ position: 'nowhere', style: 'blob', theme: 'pink', accent: 'x', animation: 'wild', idleSeconds: 7, hoverDelay: 'x', outlineWidth: 9, background: 'red', onTop: 'no' }),
    ).toMatchObject({ position: 'center', style: 'notch', theme: 'dark', accent: 'app', animation: 'sleek', idleSeconds: 3, hoverDelay: 'normal', outlineWidth: 3, background: null, onTop: true });
    expect(normalizePrefs(null).reminded).toEqual({ date: null, keys: [] });
  });

  it('maps older positions onto the top edge and keeps the notch on top', () => {
    expect(normalizePrefs({ position: 'free', anchor: { x: 10, y: 10 } }).position).toBe('center');
    expect(normalizePrefs({ position: 'top-center' }).position).toBe('center');
    expect(normalizePrefs({ position: 'top-right' }).position).toBe('right');
    expect(normalizePrefs({ position: 'bottom-right', onTop: false })).toMatchObject({ position: 'right', onTop: true });
  });

  it('keeps colours, content switches and the offset within their limits', () => {
    const p = normalizePrefs({ background: '#0A0A0A', outlineColor: '#FFFFFF', offset: 9999, content: { pillLesson: false, bogus: 1 } });
    expect(p).toMatchObject({ background: '#0a0a0a', outlineColor: '#ffffff', offset: 400 });
    expect(p.content.pillLesson).toBe(false);
    expect(p.content.pillTimer).toBe(true);
    expect(p.content.bogus).toBeUndefined();
  });

  it('survives a round trip unchanged', () => {
    const p = normalizePrefs({ style: 'island', size: { width: 140, height: 26 }, position: 'left', offset: -20, theme: 'oled', accent: 'green', outline: true, animation: 'expressive', idleSeconds: 5 });
    expect(normalizePrefs(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
});

describe('islandContent', () => {
  const state = normalizeState({
    modules: [{ id: 'm', code: 'MAT', title: 'Mathematik' }],
    lessons: [{ id: 'l', dayOfWeek: 3, start: '08:00', end: '09:30', moduleId: 'm', room: 'B2' }],
    homework: [{ id: 'hw', title: 'Aufgaben S. 84', dueDate: '2026-12-03' }],
    sessions: [{ id: 's', title: 'Üben', date: '2026-12-02', start: '15:00', minutes: 45 }],
  });

  it('asks to connect when not linked', () => {
    expect(islandContent({ state, timer: null, now: at(10), linked: false }).kind).toBe('setup');
  });

  it('shows a running round first, with the linked title and the time left', () => {
    const timer = createWorkTimer({ minutes: 25, now: at(10).getTime(), link: { kind: 'homework', id: 'hw' } });
    const c = islandContent({ state, timer, now: new Date(at(10).getTime() + 60_000) });
    expect(c).toMatchObject({ kind: 'timer', title: 'Aufgaben S. 84', value: '24:00' });
    const paused = islandContent({ state, timer: pauseTimerState(timer, at(10).getTime() + 1000), now: at(10, 5) });
    expect(paused).toMatchObject({ kind: 'timer', detail: 'Pausiert', paused: true });
  });

  it('then a session now or within 15 minutes, then the lesson now', () => {
    expect(islandContent({ state, timer: null, now: at(14, 50) })).toMatchObject({ kind: 'session', detail: 'Lernzeit in 10 Min' });
    expect(islandContent({ state, timer: null, now: at(15, 10) })).toMatchObject({ kind: 'session', detail: 'Lernzeit bis 15:45' });
    expect(islandContent({ state, timer: null, now: at(8, 30) })).toMatchObject({ kind: 'lesson', title: 'Mathematik', detail: 'bis 09:30 · B2' });
  });

  it('shows only the lessons of the quarter that counts today', () => {
    const quarters = normalizeState({
      settings: {
        timetables: [
          { id: 'q2', name: 'Quartal 2', from: '2026-11-02', to: '2027-01-31' },
          { id: 'q3', name: 'Quartal 3', from: '2027-02-01', to: '2027-04-18' },
        ],
      },
      modules: [{ id: 'm', title: 'Mathematik' }, { id: 'g', title: 'Geschichte' }],
      lessons: [
        { id: 'new', dayOfWeek: 3, start: '08:00', end: '09:30', moduleId: 'g', timetableId: 'q3' },
        { id: 'old', dayOfWeek: 3, start: '08:00', end: '09:30', moduleId: 'm', timetableId: 'q2' },
      ],
    });
    expect(islandContent({ state: quarters, timer: null, now: at(8, 30) })).toMatchObject({ kind: 'lesson', title: 'Mathematik' });
    expect(islandContent({ state: quarters, timer: null, now: new Date(2027, 1, 3, 8, 30) })).toMatchObject({ kind: 'lesson', title: 'Geschichte' });
  });

  it('otherwise the next action, or a quiet line', () => {
    const primary = { title: 'Aufgaben S. 84', reasons: ['Morgen fällig'] };
    expect(islandContent({ state, timer: null, now: at(12), primary })).toMatchObject({ kind: 'next', detail: 'Morgen fällig' });
    expect(islandContent({ state, timer: null, now: at(12) }).kind).toBe('idle');
  });

  it('marks a finished round', () => {
    const timer = { ...createWorkTimer({ minutes: 25, now: at(10).getTime() }), status: STATUS.workDone };
    expect(islandContent({ state, timer, now: at(11) }).kind).toBe('timer-done');
  });
});

describe('dueReminders', () => {
  const state = normalizeState({
    sessions: [{ id: 's', title: 'Üben', date: '2026-12-02', start: '15:00', minutes: 45 }],
    exams: [{ id: 'e', title: 'Funktionen', date: '2026-12-03', time: '08:00' }],
  });

  it('reminds five minutes before a session, once', () => {
    expect(dueReminders(state, at(14, 50))).toHaveLength(0);
    const due = dueReminders(state, at(14, 56));
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ title: 'Lernzeit in 4 Min', body: 'Üben' });
    expect(dueReminders(state, at(14, 57), [due[0].key])).toHaveLength(0);
  });

  it('reminds of tomorrow\'s exam from 18:00', () => {
    expect(dueReminders(state, at(17, 59)).some((r) => r.title === 'Prüfung morgen')).toBe(false);
    expect(dueReminders(state, at(18, 0)).find((r) => r.title === 'Prüfung morgen')?.body).toBe('Funktionen um 08:00');
  });
});

describe('isNewerVersion', () => {
  it('compares tags and plain versions', () => {
    expect(isNewerVersion('companion-v1.2.0', '1.1.9')).toBe(true);
    expect(isNewerVersion('1.0.0', '1.0.0')).toBe(false);
    expect(isNewerVersion('v1.0.10', '1.0.9')).toBe(true);
    expect(isNewerVersion('0.9', '1.0.0')).toBe(false);
  });
});

describe('createFileAdapter', () => {
  function fakeShell(files = {}, backups = {}) {
    const disk = { ...files };
    const writes = [];
    const invoke = vi.fn(async (cmd, args) => {
      if (cmd === 'store_read_all') return { ...disk };
      if (cmd === 'store_read_backup') return backups[args.key] ?? null;
      if (cmd === 'store_write') {
        writes.push(args);
        if (args.value === null) delete disk[args.key];
        else disk[args.key] = args.value;
        return null;
      }
      throw new Error(cmd);
    });
    return { invoke, disk, writes };
  }

  it('reads documents and writes changes to disk shortly after', async () => {
    const shell = fakeShell({ studyhub_v1: JSON.stringify({ a: 1 }) });
    const adapter = await createFileAdapter(shell.invoke);
    expect(adapter.getItem('studyhub_v1')).toEqual({ a: 1 });
    expect(adapter.setItem('studyhub_v1', { a: 2 })).toBe(true);
    adapter.setItem('studyhub_v1', { a: 3 });
    // Read-your-writes before the file is written.
    expect(adapter.getItem('studyhub_v1')).toEqual({ a: 3 });
    await adapter.flush();
    expect(JSON.parse(shell.disk.studyhub_v1)).toEqual({ a: 3 });
    expect(shell.writes).toHaveLength(1);
  });

  it('falls back to the backup when a document is broken', async () => {
    const shell = fakeShell({ studyhub_v1: '{"a":' }, { studyhub_v1: '{"a":0}' });
    const adapter = await createFileAdapter(shell.invoke);
    expect(adapter.recovered).toEqual(['studyhub_v1']);
    expect(adapter.getItem('studyhub_v1')).toEqual({ a: 0 });
  });

  it('reports an unreadable document as a storage error', async () => {
    const shell = fakeShell({ studyhub_v1: 'nope' });
    const adapter = await createFileAdapter(shell.invoke);
    expect(() => adapter.getItem('studyhub_v1')).toThrow(/PARSE_FAILED/);
  });

  it('removes documents and reports write failures', async () => {
    const shell = fakeShell({ studyhub_timer_v1: '{}' });
    const adapter = await createFileAdapter(shell.invoke);
    adapter.removeItem('studyhub_timer_v1');
    await adapter.flush();
    expect(shell.disk.studyhub_timer_v1).toBeUndefined();

    const errors = [];
    adapter.onError((e) => errors.push(e));
    shell.invoke.mockImplementationOnce(async () => {
      throw new Error('disk full');
    });
    adapter.setItem('studyhub_v1', { b: 1 });
    await adapter.flush();
    expect(errors).toEqual(['disk full']);
    expect(adapter.lastError).toBe('disk full');
  });
});

describe('pickCompanionRelease', () => {
  const asset = (name, size = 4_200_000) => ({ name, size, browser_download_url: `https://example.test/${name}` });

  it('takes the newest published companion release with an installer', () => {
    const picked = pickCompanionRelease([
      { tag_name: 'v2.3.0', published_at: '2026-12-01', assets: [asset('web.zip')] },
      { tag_name: 'companion-v1.1.0', draft: true, published_at: '2026-12-03', assets: [asset('Study Hub_1.1.0_x64-setup.exe')] },
      { tag_name: 'companion-v1.0.0', published_at: '2026-12-02', html_url: 'https://example.test/r', assets: [asset('Study Hub_1.0.0_x64-setup.exe')] },
    ]);
    expect(picked).toMatchObject({ version: '1.0.0', name: 'Study Hub_1.0.0_x64-setup.exe', size: 4_200_000 });
  });

  it('returns null without a usable release', () => {
    expect(pickCompanionRelease([])).toBeNull();
    expect(pickCompanionRelease([{ tag_name: 'companion-v1.0.0', assets: [] }])).toBeNull();
    expect(pickCompanionRelease('junk')).toBeNull();
  });

  it('formats sizes', () => {
    expect(formatBytes(4_200_000)).toBe('4,0 MB');
    expect(formatBytes(900)).toBe('1 KB');
  });
});

describe('in-app update progress', () => {
  it('works out speed over the last seconds and the time left', () => {
    let p = updateProgress(null, { downloaded: 0, total: 10_000_000, elapsedMs: 0 });
    expect(p).toMatchObject({ downloaded: 0, total: 10_000_000, fraction: 0, speed: 0, secondsLeft: null });
    p = updateProgress(p, { downloaded: 1_000_000, total: 10_000_000, elapsedMs: 500 });
    p = updateProgress(p, { downloaded: 2_000_000, total: 10_000_000, elapsedMs: 1000 });
    expect(p.speed).toBeCloseTo(2_000_000);
    expect(p.fraction).toBeCloseTo(0.2);
    expect(p.secondsLeft).toBeCloseTo(4);
    // Old samples drop out: the speed follows a slower line quickly.
    for (let t = 1500; t <= 6000; t += 500) p = updateProgress(p, { downloaded: 2_000_000 + (t - 1000) * 500, total: 10_000_000, elapsedMs: t });
    expect(p.speed).toBeCloseTo(500_000, -3);
    expect(p.samples.length).toBeLessThanOrEqual(8);
  });

  it('picks the Windows installer with size and checksum from a GitHub release', () => {
    const release = {
      assets: [
        { name: 'latest.json', browser_download_url: 'https://x/latest.json' },
        { name: 'Study.Hub_1.3.0_x64-setup.exe', size: 2196068, digest: 'sha256:abc123', browser_download_url: 'https://github.com/EliasAslan/StudyHub/releases/download/companion-v1.3.0/Study.Hub_1.3.0_x64-setup.exe' },
      ],
    };
    expect(pickUpdateAsset(release)).toEqual({
      url: 'https://github.com/EliasAslan/StudyHub/releases/download/companion-v1.3.0/Study.Hub_1.3.0_x64-setup.exe',
      size: 2196068,
      sha256: 'abc123',
    });
    expect(pickUpdateAsset({ assets: [{ name: 'notes.txt', browser_download_url: 'x' }] })).toBeNull();
    expect(pickUpdateAsset({ assets: [{ name: 'a_x64-setup.exe', browser_download_url: 'u' }] }).sha256).toBeNull();
  });

  it('keeps what is on disk next to what was downloaded', () => {
    const p = updateProgress(null, { downloaded: 1000, written: 900, total: 2000, elapsedMs: 100 });
    expect(p.written).toBe(900);
    expect(updateProgress(p, { downloaded: 2000, total: 2000, elapsedMs: 200 }).written).toBe(2000);
  });

  it('copes with an unknown size', () => {
    const p = updateProgress(updateProgress(null, { downloaded: 0, elapsedMs: 0 }), { downloaded: 300_000, total: null, elapsedMs: 1000 });
    expect(p).toMatchObject({ total: null, fraction: null, secondsLeft: null });
    expect(p.speed).toBeCloseTo(300_000);
  });

  it('formats sizes, speeds and time left in German', () => {
    expect(formatUpdateBytes(512)).toBe('512 B');
    expect(formatUpdateBytes(2_400_000)).toBe('2,4 MB');
    expect(formatUpdateBytes(24_000_000)).toBe('24 MB');
    expect(formatUpdateBytes(1_500_000_000)).toBe('1,5 GB');
    expect(formatTimeLeft(0.4)).toBe('gleich fertig');
    expect(formatTimeLeft(12.2)).toBe('noch 13 s');
    expect(formatTimeLeft(150)).toBe('noch 3 min');
    expect(formatTimeLeft(null)).toBe('');
  });

  it('explains failures and keeps auto-check on by default', () => {
    expect(describeUpdateError('checksum missing')).toMatch(/fehlt die Prüfsumme/);
    expect(describeUpdateError('checksum mismatch')).toMatch(/Prüfsumme/);
    expect(describeUpdateError('incomplete: 10 of 20 bytes')).toMatch(/unvollständig/);
    expect(describeUpdateError('network: error sending request')).toMatch(/Verbindung/);
    expect(describeUpdateError('disk: Zugriff verweigert')).toMatch(/Speicherplatz/);
    expect(describeUpdateError('something else')).toMatch(/bisherige Version/);
    expect(normalizePrefs({}).autoUpdate).toBe(true);
    expect(normalizePrefs({ autoUpdate: false }).autoUpdate).toBe(false);
  });
});
