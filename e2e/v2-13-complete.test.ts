/**
 * Study Hub 2.13: the rest of the overhaul prompt. Calendar quick view,
 * dragging homework in the week, zoom, the phone agenda, the live Markdown
 * editor for notes, inline homework steps and grades per module.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

const dayKey = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function seed(page: Page) {
  const data = {
    schemaVersion: 1,
    modules: [
      { id: 'm-fr', code: 'FR', title: 'Französisch', programId: 'program-emvs', accent: '#2563eb' },
      { id: 'm-ma', code: 'MA', title: 'Mathematik', programId: 'program-emvs', accent: '#c05300' },
    ],
    homework: [
      {
        id: 'hw-1',
        title: 'Vokabeln',
        moduleId: 'm-fr',
        dueDate: dayKey(1),
        createdAt: 1,
        subtasks: [
          { id: 's1', text: 'Lernen', done: true },
          { id: 's2', text: 'Abfragen', done: false },
        ],
      },
      { id: 'hw-2', title: 'Serie 7', moduleId: 'm-ma', dueDate: dayKey(-2), createdAt: 1 },
    ],
    exams: [
      { id: 'ex-1', moduleId: 'm-ma', title: 'Funktionen', date: dayKey(4) },
      { id: 'ex-2', moduleId: 'm-fr', title: 'Passé composé', date: dayKey(-10), grade: 5 },
      { id: 'ex-3', moduleId: 'm-fr', title: 'Vocabulaire', date: dayKey(-20), grade: 5.5 },
      { id: 'ex-4', moduleId: 'm-ma', title: 'Brüche', date: dayKey(-30), grade: 4 },
      { id: 'ex-5', moduleId: 'm-ma', title: 'Terme', date: dayKey(-3) },
    ],
    lessons: [],
    sessions: [],
    notes: [
      { id: 'n-1', title: 'Liste', body: '# Titel\n\n- [ ] offen\n- [x] fertig', type: 'note', createdAt: 1, updatedAt: 2 },
    ],
  };
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_v1', json);
  }, JSON.stringify(data));
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Desktop', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  test('a calendar entry opens a quick view with actions', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week&date=${dayKey(1)}`);
    await page.locator('.planner .tag.due', { hasText: 'Vokabeln' }).click();
    const peek = page.getByRole('dialog', { name: /Vokabeln/ });
    await expect(peek).toBeVisible();
    await expect(peek).toContainText('Abfragen');
    await peek.getByRole('button', { name: 'Erledigt' }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h) => h.id === 'hw-1').done).toBe(true);
    await page.keyboard.press('Escape');
    await expect(peek).toHaveCount(0);
  });

  test('homework can be dragged to another day in the week', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week&date=${dayKey(1)}`);
    const tag = page.locator('.planner .tag.due', { hasText: 'Vokabeln' });
    const from = await tag.boundingBox();
    const keys = await page.locator('.planner .col[data-day]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.day));
    const target = keys.find((k) => k && k !== dayKey(1))!;
    const box = await page.locator(`.planner .col[data-day="${target}"]`).boundingBox();
    await page.mouse.move(from!.x + 10, from!.y + 5);
    await page.mouse.down();
    await page.mouse.move(box!.x + 30, box!.y + 200, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await stored(page)).homework.find((h) => h.id === 'hw-1').dueDate).toBe(target);
    await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  });

  test('a new entry can be dragged upwards as well as downwards', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const col = page.locator('.planner .col[data-day]').nth(2);
    const body = (await page.locator('.planner .body').boundingBox())!;
    const x = (await col.boundingBox())!.x + 20;
    const y = body.y + body.height * 0.6;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 160, { steps: 8 });
    const ghost = col.locator('.block.ghost');
    await expect(ghost).toBeVisible();
    const up = (await ghost.boundingBox())!;
    expect(up.y).toBeLessThan(y - 120);
    expect(up.y + up.height).toBeGreaterThan(y - 4);
    await page.mouse.move(x, y + 160, { steps: 8 });
    const down = (await ghost.boundingBox())!;
    expect(down.y).toBeLessThan(y);
    expect(down.y).toBeGreaterThan(y - 40);
    expect(down.y + down.height).toBeGreaterThan(y + 120);
    await page.mouse.up();
  });

  test('the week can show the whole day and back', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const hours = page.locator('.planner .gutter .hour');
    await expect(hours.first()).toHaveText('08:00');
    await page.getByRole('button', { name: 'Ganzen Tag zeigen' }).click();
    await expect(hours.first()).toHaveText('00:00');
    await expect(hours.last()).toHaveText('24:00');
    await expect.poll(() => page.locator('.planner .body').evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    await page.screenshot({ path: '/tmp/ganzer-tag.png' });
    await page.getByRole('button', { name: 'Nur meine Zeiten zeigen' }).click();
    await expect(hours.first()).toHaveText('08:00');
  });

  test('the week view zooms in and remembers it', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const grid = page.locator('.planner .col[data-day]').first();
    const before = (await grid.boundingBox())!.height;
    await page.getByRole('button', { name: 'Vergrössern' }).click();
    await expect.poll(async () => (await grid.boundingBox())!.height).toBeGreaterThan(before);
    await page.reload();
    await expect.poll(async () => (await page.locator('.planner .col[data-day]').first().boundingBox())!.height).toBeGreaterThan(before);
  });

  test('notes format Markdown while writing; checkboxes tick in the text', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/notes/n-1`);
    await page.getByRole('button', { name: 'Schreiben' }).click();
    const editor = page.getByLabel('Notiztext');
    await expect(editor).toContainText('offen');
    await expect(page.locator('.cm-md-h1')).toHaveCount(1);
    await page.locator('.cm-content input[type="checkbox"]').first().click();
    await expect.poll(async () => (await stored(page)).notes.find((n) => n.id === 'n-1').body).toContain('- [x] offen');
    await page.getByLabel('Notiz-Details & Optionen').click();
    await page.getByRole('button', { name: 'Quelltext' }).click();
    await expect(page.getByLabel('Notiztext')).toHaveValue(/# Titel/);
    await page.getByRole('button', { name: 'Lesen' }).click();
    await expect(page.locator('.reading')).toContainText('Titel');
  });

  test('a step can be added inline; the last step offers to finish the homework', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('button', { name: /Teilaufgaben: 1 von 2/ }).click();
    const input = page.getByLabel('Schritt zu Vokabeln hinzufügen');
    await input.fill('Wiederholen');
    await input.press('Enter');
    await expect(page.getByRole('button', { name: /Teilaufgaben: 1 von 3/ })).toBeVisible();
    await page.getByLabel('Abfragen').check();
    await page.getByLabel('Wiederholen').check();
    await page.getByRole('button', { name: 'Aufgabe abhaken' }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h) => h.id === 'hw-1').done).toBe(true);
  });

  test('past tests show an average per module and the ones without a grade', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/exams`);
    const summary = page.getByLabel('Noten nach Modul');
    await expect(summary).toContainText('FR');
    await expect(summary).toContainText('5.25');
    await expect(summary).toContainText('MA');
    await expect(page.locator('.past-sub', { hasText: 'Note fehlt' })).toContainText('1');
  });
});

test.describe('Phone', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test('the calendar opens on the agenda with overdue work and one-tap done', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar`);
    await expect(page.getByRole('button', { name: 'Agenda' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText('Überfällig · 1')).toBeVisible();
    await page.getByRole('button', { name: 'Serie 7 erledigt' }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h) => h.id === 'hw-2').done).toBe(true);
  });

  test('Fokus starten stays above the dock on a small phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`${BASE_URL}/#/focus`);
    const start = await page.getByRole('button', { name: 'Fokus starten' }).boundingBox();
    const dock = await page.locator('nav.dock').boundingBox();
    expect(start!.y + start!.height).toBeLessThanOrEqual(dock!.y);
  });
});
