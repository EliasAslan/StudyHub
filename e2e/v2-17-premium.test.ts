/**
 * Study Hub 2.17.0: timetable per quarter, looks, focus scenes, blank notes
 * that belong to an exam, months side by side, event details in quick add.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE_URL = 'http://127.0.0.1:5173';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T10:00:00')); // Tuesday
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: 'workspace', migrated: true }));
    localStorage.setItem('studyhub_v1', JSON.stringify({
      schemaVersion: 1,
      modules: [{ id: 'ma', code: 'MA', title: 'Mathematik' }],
      homework: [{ id: 'h1', title: 'Blatt 4', dueDate: '2026-12-23', done: false, important: true }],
      exams: [{ id: 'e1', title: 'Lineare Funktionen', moduleId: 'ma', date: '2026-12-29', time: '08:00' }],
      lessons: [{ id: 'l1', moduleId: 'ma', dayOfWeek: 1, start: '08:15', end: '09:45', room: 'B204' }],
      sessions: [], notes: [],
    }));
  });
});

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));

test('timetable: four quarters, each with its own week', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/schedule`);
  const section = page.locator('#settings-schedule');
  await section.getByRole('button', { name: 'Quartale einrichten' }).click();
  await expect(section.locator('.period')).toHaveCount(4);
  await expect.poll(async () => (await stored(page)).settings?.timetables?.length).toBe(4);
  const periods = (await stored(page)).settings.timetables;
  // They touch, so no school day falls between two quarters.
  for (let i = 1; i < 4; i += 1) expect(periods[i].from > periods[i - 1].to).toBe(true);
  // The third quarter starts empty and can take over the week from before.
  await section.locator('.period').nth(2).click();
  await section.getByRole('button', { name: 'Übernehmen' }).click();
  await expect.poll(async () => (await stored(page)).lessons.length).toBeGreaterThan(1);
});

test('looks: one click changes surfaces and accent, and stays after a reload', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/appearance`);
  const looks = page.getByRole('group', { name: 'Look wählen' });
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const before = await background();
  await looks.getByRole('button', { name: /^Wald/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-look', 'wald');
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'green');
  await expect.poll(background).not.toBe(before);
  // Already there before the app has started (index.html).
  await page.waitForTimeout(500);
  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-look', 'wald');
  await expect(looks.getByRole('button', { name: /^Wald/ })).toHaveAttribute('aria-pressed', 'true');
});

test('dark: the sidebar is a raised panel, lighter than the page behind it', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/appearance`);
  await page.getByRole('group', { name: 'Design wählen' }).getByRole('button', { name: 'Dunkel' }).click();
  for (const [path, selector] of [['/', '#app-sidebar'], ['/calendar', '.cal-ws-sidebar']]) {
    await page.goto(`${BASE_URL}/#${path}`);
    const light = await page.locator(selector).evaluate((side) => {
      const level = (el: Element) => (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || []).slice(0, 3).reduce((a, n) => a + Number(n) * (getComputedStyle(el).backgroundColor.startsWith('color(') ? 255 : 1), 0);
      return { side: level(side), page: level(document.querySelector('.main-wrap')!), shadow: getComputedStyle(side).boxShadow };
    });
    expect(light.side).toBeGreaterThan(light.page + 20);
    expect(light.shadow).not.toBe('none');
  }
});

test('focus: surroundings and timer are chosen apart, the digits stay inside the ring', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/focus`);
  await page.getByRole('button', { name: 'Vollbild' }).click();
  const fits = async () => {
    const clock = (await page.locator('.clock').boundingBox())!;
    const face = (await page.locator('.face').boundingBox())!;
    expect(clock.width).toBeLessThan(face.width * 0.8);
  };
  await fits();
  await page.getByRole('button', { name: 'Ansicht' }).click();
  const panel = page.locator('.look-panel');
  await panel.getByRole('button', { name: 'Wasser' }).click();
  await expect(page.locator('.scene-box canvas')).toBeVisible();
  await panel.getByRole('button', { name: 'Quadrat' }).click();
  await expect(page.locator('.face-square')).toBeVisible();
  await expect(page.locator('.scene-box canvas')).toBeVisible();
  await fits();
  await panel.getByRole('button', { name: 'Ohne' }).click();
  await expect(page.locator('.scene-box canvas')).toHaveCount(0);
  await expect(page.locator('.face-square')).toBeVisible();
});

test('focus: with reduced motion the scene is one still picture', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${BASE_URL}/#/focus`);
  await page.getByRole('button', { name: 'Vollbild' }).click();
  await page.getByRole('button', { name: 'Ansicht' }).click();
  await page.locator('.look-panel').getByRole('button', { name: 'Blätter' }).click();
  const picture = () => page.locator('.scene-box canvas').evaluate((c: HTMLCanvasElement) => c.toDataURL());
  await expect(page.locator('.scene-box canvas')).toBeVisible();
  await page.waitForTimeout(200);
  const first = await picture();
  await page.waitForTimeout(400);
  expect(await picture()).toBe(first);
});

test('notes: write at once, the title follows, the exam knows the note', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/exams`);
  await page.locator('.next-actions').getByRole('link', { name: 'Notiz', exact: true }).click();
  await expect(page.getByLabel('Notiztext')).toBeFocused();
  await page.keyboard.type('Steigung');
  await expect(page).toHaveURL(/#\/notes\/(?!new)/);
  await page.keyboard.type(' berechnen');
  await expect.poll(async () => (await stored(page)).notes[0]?.title).toBe('Steigung berechnen');
  const [note] = (await stored(page)).notes;
  expect(note.body).toContain('[[exam:e1|Lineare Funktionen]]');
  expect(note.moduleId).toBe('ma');
  await expect(page.getByLabel('Notiztext')).not.toContainText('exam:e1');

  // A title of one's own stays, whatever the first line says later.
  await page.getByLabel('Titel').fill('Mein Titel');
  await page.getByLabel('Notiztext').click();
  await page.keyboard.type('Neu ');
  await expect.poll(async () => (await stored(page)).notes[0].body).toContain('Neu');
  expect((await stored(page)).notes[0].title).toBe('Mein Titel');

  await page.goto(`${BASE_URL}/#/exams`);
  await page.locator('.next-actions').getByRole('link', { name: 'Mein Titel' }).click();
  await expect(page.locator('.read-title')).toHaveText('Mein Titel');
});

test('calendar: months turn sideways by dragging, flicking, wheel and keys', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/calendar`);
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  const title = page.locator('.period-title');
  await expect(title).toContainText('Dezember 2026');
  await expect(page.locator('.stage-layer')).toHaveCount(1);

  await page.mouse.move(1100, 820);
  await page.mouse.down();
  await page.mouse.move(900, 822, { steps: 5 });
  await expect(page.locator('.pager .page')).toHaveCount(3);
  await page.mouse.move(560, 822, { steps: 5 });
  await page.mouse.up();
  await expect(title).toContainText('Januar 2027');
  await expect(page.locator('.pager .page')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // A short push springs back.
  await page.mouse.move(900, 500);
  await page.mouse.wheel(20, 0);
  await page.waitForTimeout(500);
  await expect(title).toContainText('Januar 2027');

  await page.mouse.wheel(0, -120);
  await expect(title).toContainText('Dezember 2026');
  await page.keyboard.press('ArrowRight');
  await expect(title).toContainText('Januar 2027');
  await page.getByRole('button', { name: 'Heute', exact: true }).click();
  await expect(title).toContainText('Dezember 2026');
});

test('calendar: zooming out ends at the month, the year has its own button', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/calendar`);
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  await page.mouse.move(900, 500);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(500);
  await page.keyboard.up('Control');
  await expect(page.getByRole('button', { name: 'Monat', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Jahr', exact: true }).click();
  await expect(page.locator('.stage-layer.active .month-card')).toHaveCount(12);
  await page.getByRole('button', { name: 'Jahr', exact: true }).click();
  await expect(page.locator('.stage-layer.active .sp-month-grid')).toBeVisible();
});

test('calendar: the weeks can still run up and down', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/calendar`);
  await page.locator('#settings-calendar-experience').getByRole('button', { name: 'Senkrecht', exact: true }).click();
  await page.goto(`${BASE_URL}/#/calendar`);
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  await expect(page.locator('.pager')).toHaveCount(0);
  await expect(page.locator('.stage-layer')).toHaveCount(1);
  await page.mouse.move(900, 500);
  await page.mouse.wheel(0, 120);
  await expect(page.locator('.week-row:not(.buffer-row) .day').first()).toHaveAttribute('data-key', '2026-12-07');
});

test('a link to a date opens that week', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/calendar`);
  await expect(page.locator('.timeline-shell')).toBeVisible();
  await page.goto(`${BASE_URL}/#/calendar?view=week&date=2027-02-10`);
  await expect(page.locator('.day-col[data-day-key="2027-02-10"]')).toBeVisible();
  await expect(page.locator('.period-title')).toContainText('Februar 2027');
});

test('quick add: place, guests and repeat go to Google with the event', async ({ page }) => {
  const sent: any[] = [];
  await page.route('https://www.googleapis.com/**', (route) => {
    if (route.request().method() === 'POST') sent.push({ url: route.request().url(), body: route.request().postDataJSON() });
    return route.fulfill({ json: { id: 'new', items: [] } });
  });
  await page.addInitScript(() => {
    const cal = { id: 'me@example.com', name: 'Privat', color: '#039be5', primary: true, writable: true, selected: true, defaultReminders: [] };
    localStorage.setItem('studyhub_calendar_links_v1', JSON.stringify({ google: { connected: true, calendarId: 'sh', mapping: {}, lastPushAt: Date.now(), include: {} }, outlook: { connected: false } }));
    localStorage.setItem('studyhub_calendar_busy_v1', JSON.stringify({ fetchedAt: Date.now(), byDate: {}, allDay: {}, calendars: { google: [cal] } }));
    sessionStorage.setItem('studyhub_google_token_v1', JSON.stringify({ value: 'test', expiresAt: Date.now() + 3_600_000 }));
  });
  await page.goto(`${BASE_URL}/#/calendar`);
  await expect(page.locator('.timeline-shell')).toBeVisible();
  await page.keyboard.press('c');
  const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
  await card.getByRole('textbox', { name: 'Titel' }).click();
  await page.keyboard.type('Lerngruppe morgen 14-15 Uhr');
  await card.getByRole('button', { name: 'Termin', exact: true }).click();
  await card.getByRole('button', { name: 'Ort' }).click();
  await page.keyboard.type('Bibliothek');
  await card.getByRole('button', { name: 'Gäste' }).click();
  await page.keyboard.type('anna@example');
  await card.getByRole('button', { name: 'Speichern' }).click();
  await expect(card.getByRole('alert')).toContainText('keine E-Mail-Adresse');
  await card.getByLabel('Gäste (E-Mail)').fill('anna@example.com, ben@example.com');
  await card.getByRole('button', { name: 'Wiederholen' }).click();
  await card.getByRole('button', { name: /^Wiederholen/ }).click();
  await page.getByRole('option', { name: 'Jede Woche' }).click();
  await card.getByRole('button', { name: 'Speichern' }).click();
  await expect(card).toHaveCount(0);
  const event = sent.find((s) => s.body?.summary === 'Lerngruppe');
  expect(event.body.location).toBe('Bibliothek');
  expect(event.body.attendees.map((a: { email: string }) => a.email)).toEqual(['anna@example.com', 'ben@example.com']);
  expect(event.body.recurrence).toEqual(['RRULE:FREQ=WEEKLY']);
  expect(event.url).toContain('sendUpdates=all');
});

test('files can be attached to a module', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE_URL}/#/module/ma/files`);
  await page.locator('input[type="file"]').first().setInputFiles({ name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') });
  await expect.poll(async () => (await stored(page)).modules[0].attachments?.length).toBe(1);
  expect(errors).toEqual([]);
});

/** Serious axe findings on the page, as readable lines. */
async function serious(page: Page, where: string) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return result.violations
    .filter((v) => ['serious', 'critical'].includes(v.impact || ''))
    .map((v) => `${where}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target} ${n.any[0]?.message || ''}`).join(' | ')}`);
}

for (const theme of ['Hell', 'Dunkel']) {
  test.describe(`accessibility, ${theme}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto(`${BASE_URL}/#/settings/appearance`);
      await page.getByRole('group', { name: 'Design wählen' }).getByRole('button', { name: theme }).click();
    });

    test('every look is readable', async ({ page }) => {
      const findings: string[] = [];
      for (const look of ['Stein', 'Papier', 'Nebel', 'Wald', 'Pflaume', 'Tinte']) {
        await page.goto(`${BASE_URL}/#/settings/appearance`);
        await page.getByRole('group', { name: 'Look wählen' }).getByRole('button', { name: new RegExp(`^${look}`) }).click();
        await page.goto(`${BASE_URL}/#/`);
        await expect(page.getByRole('heading', { name: 'Heute', level: 1 })).toBeVisible();
        await page.waitForTimeout(250);
        findings.push(...(await serious(page, look)));
      }
      expect(findings).toEqual([]);
    });

    test('the changed pages have no serious findings', async ({ page }) => {
      const findings: string[] = [];
      for (const path of ['settings/appearance', 'settings/schedule', 'exams', 'notes/new', 'calendar?view=month']) {
        await page.goto(`${BASE_URL}/#/${path}`);
        await page.waitForTimeout(500);
        findings.push(...(await serious(page, path)));
      }
      await page.goto(`${BASE_URL}/#/focus`);
      await page.getByRole('button', { name: 'Vollbild' }).click();
      await page.getByRole('button', { name: 'Ansicht' }).click();
      await page.locator('.look-panel').getByRole('button', { name: 'Wellen' }).click();
      await page.waitForTimeout(500);
      findings.push(...(await serious(page, 'focus')));
      expect(findings).toEqual([]);
    });
  });
}
