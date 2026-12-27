/**
 * Playwright e2e tests for Study Hub v2.
 * Covers core user flows from the Definition of Done.
 */

import { test, expect } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Study Hub v2 — Core Flows', () => {
  test('Heute answers "what now?" with one clear start action', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [
            { id: 'hw-1', moduleId: null, topicId: null, title: 'Aufgabe 3 lösen', dueDate: '2026-11-20', done: false, recurrence: null },
          ],
          exams: [],
          checklistItems: [{ id: 'studied', text: 'studiert heute', kind: 'studied', order: 0 }],
          checklist: { date: null, checked: {} },
        }),
      );
    });
    await page.goto(BASE_URL);
    await expect(page).toHaveTitle(/Study Hub/);
    await expect(page.locator('#now-title')).toBeVisible();
    await expect(page.locator('#homework-title')).toBeVisible();
  });

  test('Navigation: all primary routes render without errors', async ({ page }) => {
    await page.goto(BASE_URL);
    const routes = [
      '/homework', '/modules', '/notes', '/exams',
      '/calendar', '/links', '/focus', '/settings',
    ];
    for (const route of routes) {
      await page.goto(`${BASE_URL}/#${route}`);
      await expect(page.locator('main')).toBeVisible();
    }
  });

  test('Dev-only token gallery is not shipped', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/tokens`);
    await expect(page.getByRole('heading', { name: 'Heute', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Tokens', exact: true })).toHaveCount(0);
  });

  test('Legacy /pomodoro bookmark opens Focus', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/pomodoro`);
    await expect(page.locator('text=Fokus starten')).toBeVisible();
    await expect(page.locator('#pomodoro-stats-title')).toBeVisible();
  });

  test('Create note via Erfassen', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: 'Erfassen', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Notiz' }).click();
    await page.getByRole('tab', { name: 'Notiz' }).click();
    await page.getByPlaceholder('Kurz und klar').fill('SQL Joins');
    await page.getByPlaceholder('Was möchtest du festhalten?').fill('INNER JOIN verbindet Tabellen.');
    await page.getByRole('button', { name: 'Speichern' }).click();
    // Heute no longer repeats recent notes; the note is in Notizen.
    await page.goto(`${BASE_URL}/#/notes`);
    await expect(page.locator('text=SQL Joins').first()).toBeVisible();
  });

  test('Create homework from the homework view', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByLabel('Neue Hausaufgabe').click();
    await page.keyboard.type('Test Hausaufgabe');
    await page.getByRole('button', { name: 'Optionen' }).click();
    await page.getByLabel('Fällig am').fill('12.11.2026');
    await page.getByLabel('Fällig am').press('Tab');
    await page.locator('form.quick-bar').getByRole('button', { name: 'Erfassen' }).click();
    await expect(page.locator('text=Test Hausaufgabe')).toBeVisible();
  });

  test('Create exam with Swiss grade 1–6 in .5 steps', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/exams`);
    await page.locator('.page-head').getByRole('button', { name: 'Prüfung erfassen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Prüfung' });
    await dialog.getByLabel('Titel').fill('Prüfung M294');
    // A past date shows the result fields.
    await dialog.getByLabel('Datum').fill('12.11.2026');
    await dialog.getByLabel('Datum').press('Tab');
    await dialog.getByLabel('Note (1–6, halbe Schritte)').fill('5.5');
    await page.getByLabel('Notiz zur Note').fill('gut');
    await page.getByRole('dialog').getByRole('button', { name: 'Erfassen', exact: true }).click();
    await expect(page.locator('text=Prüfung M294')).toBeVisible();
    // The grade entered right away is kept (a past exam shows its result).
    await expect(page.locator('[data-item-id] .grade')).toContainText('5.5');
  });

  test('Heute lists the homework once and ticks it off', async ({ page }) => {
    // An empty app shows "Los geht's" on Heute; with data the homework is there.
    await page.addInitScript(() => {
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [{ id: 'hw-1', moduleId: null, topicId: null, title: 'Aufgabe 3 lösen', dueDate: '2026-11-20', done: false, recurrence: null }],
          exams: [],
          checklistItems: [{ id: 'studied', text: 'studiert heute', kind: 'studied', order: 0 }],
          checklist: { date: null, checked: {} },
        }),
      );
    });
    await page.goto(BASE_URL);
    await expect(page.locator('#homework-title')).toBeVisible();
    const item = page.locator('.today-hw .tick').first();
    await expect(item).toHaveAttribute('aria-pressed', 'false');
    await item.click();
    await expect(page.getByRole('heading', { name: /Heute erledigt/ })).toBeVisible();
    await expect(page.locator('.today-hw .tick').first()).toHaveAttribute('aria-pressed', 'true');
  });

  test('Focus timer starts and pauses', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/focus`);
    await expect(page.locator('text=Fokus starten')).toBeVisible();
    await expect(page.locator('#pomodoro-stats-title')).toBeVisible();
    await page.getByRole('button', { name: 'Fokus starten' }).click();
    await expect(page.getByRole('button', { name: 'Pausieren' })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Pausieren' }).click();
    await expect(page.getByRole('button', { name: 'Fortsetzen' })).toBeVisible();
  });

  test.describe('Focus mode', () => {
    test('entering focus mode hides sidebar and shows persistent exit', async ({ page }) => {
      await page.goto(`${BASE_URL}/#/focus`);
      const sidebar = page.locator('#app-sidebar');
      await expect(sidebar).toBeVisible();

      await page.getByRole('button', { name: 'Vollbild' }).click();

      await expect(page.getByRole('button', { name: 'Fokusmodus beenden' })).toBeVisible();
      await expect(page.locator('.focus-exit')).toBeVisible();
      await expect(sidebar).toBeHidden();
    });

    test('Esc exits focus mode', async ({ page }) => {
      await page.goto(`${BASE_URL}/#/focus`);
      await page.getByRole('button', { name: 'Vollbild' }).click();
      await expect(page.getByRole('button', { name: 'Fokusmodus beenden' })).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(page.getByRole('button', { name: 'Vollbild' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Fokusmodus beenden' })).toHaveCount(0);
    });

    test('exit button leaves focus mode', async ({ page }) => {
      await page.goto(`${BASE_URL}/#/focus`);
      await page.getByRole('button', { name: 'Vollbild' }).click();
      await expect(page.getByRole('button', { name: 'Fokusmodus beenden' })).toBeVisible();

      await page.getByRole('button', { name: 'Fokusmodus beenden' }).click();
      await expect(page.getByRole('button', { name: 'Vollbild' })).toBeVisible();
    });

    test('stop leaves focus mode', async ({ page }) => {
      await page.goto(`${BASE_URL}/#/focus`);
      await page.getByRole('button', { name: 'Vollbild' }).click();
      await page.getByRole('button', { name: 'Fokus starten' }).click();
      await expect(page.locator('.timer-card')).toBeVisible();
      // "Beenden" appears only while paused.
      await page.getByRole('button', { name: 'Pausieren', exact: true }).click();
      await page.getByRole('button', { name: 'Beenden', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Vollbild' })).toBeVisible();
    });
  });

  test('Zen: a collapsed sidebar floats in from the left edge', async ({ page }) => {
    await page.goto(BASE_URL);
    const sidebar = page.locator('#app-sidebar');

    await sidebar.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
    await expect(sidebar).toHaveClass(/hidden/);
    await expect(sidebar).not.toHaveClass(/peek/);

    // Pointer at the left edge reveals it; Settings stay one click away.
    await page.mouse.move(2, 400);
    await expect(sidebar).toHaveClass(/peek/);
    const settings = sidebar.getByRole('link', { name: 'Einstellungen' });
    await expect(settings).toBeInViewport();
    await settings.click();
    await expect(page).toHaveURL(/#\/settings$/);

    // Pinning it again restores the docked sidebar.
    await page.mouse.move(2, 400);
    await sidebar.getByRole('button', { name: 'Seitenleiste anheften' }).click();
    await expect(sidebar).not.toHaveClass(/hidden/);
  });

  test('Klassisch: collapsing keeps an icon rail with Settings', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('studyhub_layout', JSON.stringify({ mode: 'classic' })));
    await page.goto(BASE_URL);
    const sidebar = page.locator('#app-sidebar');
    await expect(sidebar.locator('.tiles')).toHaveCount(0);

    await sidebar.getByRole('button', { name: 'Seitenleiste einklappen' }).click();
    await expect(sidebar).toHaveClass(/collapsed/);
    const settings = sidebar.getByRole('link', { name: 'Einstellungen' });
    await expect(settings).toBeVisible();
    await settings.click();
    await expect(page).toHaveURL(/#\/settings$/);
  });

  test('Homework: the focus button opens Focus with that task', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [{ id: 'hw-1', moduleId: null, topicId: null, title: 'Aufgabe 3 lösen', dueDate: '2026-11-20', done: false, recurrence: null }],
          exams: [],
        }),
      );
    });
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('link', { name: 'Fokus starten: Aufgabe 3 lösen' }).click();
    await expect(page).toHaveURL(/#\/focus$/);
    await expect(page.locator('.task')).toContainText('Aufgabe 3 lösen');
    await page.locator('.task').getByRole('button', { name: 'Erledigt' }).click();
    await expect(page.locator('.task')).toHaveCount(0);
  });

  test('Calendar: an entry links to that homework', async ({ page }) => {
    await page.addInitScript(() => {
      const d = new Date();
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [{ id: 'hw-cal', moduleId: null, topicId: null, title: 'Kalender Aufgabe', dueDate: key, done: false, recurrence: null }],
          exams: [],
        }),
      );
    });
    // The week planner (default) shows it on its day; the month view in the day panel.
    await page.goto(`${BASE_URL}/#/calendar`);
    await expect(page.locator('.planner').getByRole('link', { name: /Kalender Aufgabe/ })).toBeVisible();
    await page.getByRole('button', { name: 'Monat', exact: true }).click();
    // A click opens the quick view; from there the homework page is one step away.
    await page.locator('.day-panel').getByRole('link', { name: /Kalender Aufgabe/ }).click();
    const peek = page.getByRole('dialog', { name: /Kalender Aufgabe/ });
    await peek.getByRole('button', { name: 'Mehr' }).click();
    await peek.getByRole('button', { name: 'In den Hausaufgaben zeigen' }).click();
    await expect(page).toHaveURL(/#\/homework$/);
    await expect(page.locator('[data-item-id="hw-cal"]')).toBeVisible();
  });

  test('Week planner: plan a study session from homework and see it in the week', async ({ page }) => {
    await page.addInitScript(() => {
      const d = new Date();
      d.setDate(d.getDate() + 2);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [{ id: 'hw-plan', moduleId: null, topicId: null, title: 'Planbare Aufgabe', dueDate: key, done: false, recurrence: null, estimateMinutes: 30 }],
          exams: [],
        }),
      );
    });
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('button', { name: 'Aktionen für Planbare Aufgabe' }).click();
    await page.getByRole('menuitem', { name: 'Lernzeit planen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Lernzeit planen' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Planen', exact: true }).click();
    await expect(page.locator('[data-item-id="hw-plan"]')).toContainText('geplant');
    await page.goto(`${BASE_URL}/#/calendar?view=agenda`);
    await expect(page.locator('.agenda')).toContainText('Planbare Aufgabe');
    // Saving is debounced; wait for the write.
    await expect
      .poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('studyhub_v1') || '{}').sessions || []).length))
      .toBe(1);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').sessions || []);
    expect(saved[0]).toMatchObject({ homeworkId: 'hw-plan', minutes: 30, status: 'planned' });
  });

  test('Quick capture: words in the title become date and module', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({ schemaVersion: 1, modules: [{ id: 'm-x', programId: 'program-emvs', code: 'M294', title: 'Frontend' }], homework: [], exams: [] }),
      );
    });
    await page.goto(`${BASE_URL}/#/`);
    await page.keyboard.press('h');
    const dialog = page.getByRole('dialog', { name: 'Neue Hausaufgabe' });
    const title = dialog.getByLabel('Titel');
    await title.fill('M294 Blatt 5 morgen 45min');
    await expect(dialog).toContainText('M294');
    await title.press('Enter');
    await expect
      .poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('studyhub_v1') || '{}').homework || []).length))
      .toBe(1);
    const hw = await page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').homework || []);
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const tomorrow = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(hw[0]).toMatchObject({ title: 'Blatt 5', moduleId: 'm-x', dueDate: tomorrow, estimateMinutes: 45 });
  });

  test('Schedule: quick-add a lesson on a day and undo its deletion', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/settings/schedule`);
    const section = page.locator('#settings-schedule');

    await page.getByRole('button', { name: 'Lektion am Montag erfassen' }).click();
    const form = page.locator('.lesson-form');
    await form.getByLabel('Bezeichnung').fill('Mathe');
    await form.getByLabel('Start').fill('08:00');
    await form.getByLabel('Ende').fill('09:00');
    await form.getByRole('button', { name: 'Erfassen', exact: true }).click();
    await expect(section).toContainText('Mathe');

    await page.getByRole('button', { name: 'Mathe löschen' }).click();
    await expect(section).not.toContainText('Mathe');

    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(section).toContainText('Mathe');
  });

  test('Desktop widget: guide, preview and copied data', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(`${BASE_URL}/#/settings/widget`);
    await expect(page.getByRole('heading', { name: 'Desktop-Widget', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Website von Seelen UI' })).toHaveAttribute('href', 'https://seelen.io');

    const preview = page.frameLocator('iframe[title="Vorschau des Study-Hub-Widgets"]');
    await expect(preview.locator('#peek')).toBeVisible();
    await expect(preview.locator('#panel')).toBeHidden();

    const previewBox = page.getByRole('complementary', { name: 'Vorschau des Widgets' });
    await previewBox.getByRole('button', { name: 'Offen' }).click();
    await expect(preview.locator('#panel')).toBeVisible();
    await previewBox.getByRole('button', { name: 'Kompakt' }).click();
    await expect(preview.locator('#peek')).toBeHidden();
    await expect(preview.locator('#pill')).toBeVisible();

    // Other edges: the side tab shows a short value instead of the text.
    await previewBox.getByRole('button', { name: 'Links' }).click();
    await expect(preview.locator('#sh')).toHaveAttribute('data-edge', 'left');
    await expect(preview.locator('#pill-short')).toBeVisible();
    await previewBox.getByRole('button', { name: 'Balken' }).click();
    await expect(preview.locator('#sh')).toHaveAttribute('data-state', 'docked');
    await previewBox.getByRole('button', { name: 'Oben' }).click();

    await page.getByRole('radio', { name: /^Nächste Prüfung/ }).check();
    // Hover behaviour moved to the Seelen settings; Study Hub explains where.
    await expect(page.getByRole('heading', { name: 'In Seelen eingestellt' })).toBeVisible();
    await page.getByRole('button', { name: 'Daten kopieren' }).click();
    const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
    expect(copied.version).toBe(1);
    expect(copied.display.accent).toBe('#3987f6');
    expect(copied.display.pillPin).toBe('exam');
    expect(Array.isArray(copied.checklist.items)).toBe(true);
    expect(copied.display.autoPeek).toBe(true);
  });

  test('Desktop widget: ticks sent back from the widget are applied once', async ({ page }) => {
    const today = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const key = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    await page.addInitScript((dueDate) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'studyhub_v1',
        JSON.stringify({
          schemaVersion: 1,
          homework: [{ id: 'hw-w', moduleId: null, topicId: null, title: 'Aus dem Widget', dueDate, done: false, recurrence: null }],
          exams: [],
          checklistItems: [{ id: 'studied', text: 'studiert heute', kind: 'studied', order: 0 }],
          checklist: { date: null, checked: {} },
        }),
      );
    }, key);
    const value = encodeURIComponent(`${encodeURIComponent('hw:hw-w')}~1,studied~1`);
    await page.goto(`${BASE_URL}/#/?widget-check=${value}`);
    await expect(page.getByText('2 Häkchen aus dem Widget übernommen.')).toBeVisible();
    await expect(page).toHaveURL(/#\/$/);
    await page.reload();
    await expect(page.getByText('aus dem Widget übernommen')).toHaveCount(0);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));
    expect(stored.homework.find((h: { id: string }) => h.id === 'hw-w').done).toBe(true);
  });

  test('Settings: design reset restores defaults and can be undone', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/settings/appearance`);
    await page.getByRole('button', { name: 'Dunkel', exact: true }).click();
    await page.locator('.reset-row').getByRole('button', { name: 'Zurücksetzen' }).click();
    await expect(page.getByRole('button', { name: 'Hell', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(page.getByRole('button', { name: 'Dunkel', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('Settings: cloud section renders', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'studyhub_ai_v1',
        JSON.stringify({ enabled: true, baseUrl: 'https://ai.example.com', model: 'qwen3:8b', numCtx: 8192 }),
      );
    });
    await page.goto(`${BASE_URL}/#/settings/data`);
    await expect(page.locator('#sync-title')).toHaveText('Cloud');
    await page.goto(`${BASE_URL}/#/settings/ai`);
    await expect(page.locator('text=nötigen Study-Hub-Daten an Ollama')).toBeVisible();
  });

  test('Settings: one page per category, overview links and old links still land', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/settings`);
    await expect(page.getByRole('heading', { name: 'Übersicht', level: 1 })).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'Einstellungsbereiche' });
    await nav.getByRole('link', { name: 'Lernen' }).click();
    await expect(page).toHaveURL(/#\/settings\/study$/);
    await page.getByRole('button', { name: '45 Minuten', exact: true }).click();
    await expect(page.getByRole('button', { name: '45 Minuten', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await nav.getByRole('link', { name: 'Übersicht' }).click();
    await expect(page.getByText('45 Min pro Runde')).toBeVisible();
    // Old search links still find their card.
    await page.goto(`${BASE_URL}/#/settings?section=settings-schedule`);
    await expect(page).toHaveURL(/#\/settings\/schedule$/);
    await expect(page.locator('#settings-schedule')).toBeVisible();
  });

  test('Fullscreen toggle is not part of the shell', async ({ page }) => {
    await page.goto(BASE_URL);
    await expect(page.getByRole('button', { name: 'Vollbild', exact: true })).toHaveCount(0);
  });
});

test.describe('Study Hub v2 — mobile shell', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('drawer opens from the header, closes on Escape and route change', async ({ page }) => {
    await page.goto(BASE_URL);
    const aside = page.locator('#app-sidebar');
    await expect(aside).not.toHaveClass(/\bopen\b/);

    await page.getByRole('button', { name: 'Navigation öffnen' }).click();
    await expect(aside).toHaveClass(/\bopen\b/);
    await expect(aside.getByRole('link', { name: 'Prüfungen' })).toBeVisible();

    // The drawer slides in from the left on mobile.
    await expect
      .poll(async () => {
        const box = await aside.boundingBox();
        return box ? box.x : -1;
      })
      .toBeCloseTo(0, 0);

    await page.keyboard.press('Escape');
    await expect(aside).not.toHaveClass(/\bopen\b/);

    await page.getByRole('button', { name: 'Navigation öffnen' }).click();
    await aside.getByRole('link', { name: 'Kalender' }).click();
    await expect(page).toHaveURL(/#\/calendar$/);
    await expect(aside).not.toHaveClass(/\bopen\b/);
  });

  test('bottom "Mehr" tab opens the same drawer', async ({ page }) => {
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: 'Mehr' }).click();
    await expect(page.locator('#app-sidebar')).toHaveClass(/\bopen\b/);
    await expect(page.getByRole('button', { name: 'Mehr' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('help modal opens from settings and Escape closes it', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/settings`);

    await page.getByRole('button', { name: 'Kürzel anzeigen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Tastaturkürzel' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Suche öffnen');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
