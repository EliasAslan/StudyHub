/**
 * Study Hub 2.6 quality pass: one page title, the week fits a laptop, phone
 * headers and filters stay inside the screen, Focus fits 768 px, no duplicate
 * appearance presets.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

async function seed(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const dow = ((new Date().getDay() + 6) % 7) + 1;
    localStorage.setItem(
      'studyhub_v1',
      JSON.stringify({
        schemaVersion: 1,
        modules: [{ id: 'm-math', code: 'MAT', title: 'Mathematik', programId: 'program-emvs', accent: '#2563eb' }],
        lessons: [{ id: 'l-1', moduleId: 'm-math', dayOfWeek: dow, start: '08:00', end: '09:30', room: 'B204' }],
        homework: [
          { id: 'hw-1', title: 'Aufgaben S. 84', moduleId: 'm-math', topicId: null, dueDate: day(1), done: false, recurrence: null, createdAt: 1 },
          { id: 'hw-2', title: 'Formular bauen', moduleId: 'm-math', topicId: null, dueDate: day(3), done: false, recurrence: null, createdAt: 1 },
        ],
        exams: [{ id: 'ex-1', moduleId: 'm-math', title: 'Funktionen', date: day(5) }],
        sessions: [],
      }),
    );
  });
}

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Laptop 1366 × 768', () => {
  test.use({ viewport: { width: 1366, height: 768 } });

  test('every page title has the same size', async ({ page }) => {
    await seed(page);
    const sizes = new Set<string>();
    for (const hash of ['', 'calendar', 'homework', 'exams', 'focus', 'notes', 'modules']) {
      await page.goto(`${BASE_URL}/#/${hash}`);
      await page.reload(); // the last view stays up until the next one is loaded
      const h1 = page.locator('main h1').first();
      await expect(h1).toBeVisible();
      sizes.add(await h1.evaluate((e) => getComputedStyle(e).fontSize));
    }
    expect([...sizes]).toHaveLength(1);
  });

  test('the week shows the whole school day without scrolling, with rooms', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const last = page.locator('.hour').last();
    await expect(last).toHaveText('20:00');
    const box = (await last.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(768);
    await expect(page.locator('.block.lesson').first()).toContainText('B204');
  });

  test('Focus: the start button is in view without scrolling', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/focus`);
    await expect(page.getByRole('button', { name: 'Fokus starten' })).toBeInViewport({ ratio: 1 });
  });

  test('Darstellung: one set of looks, then theme, accent and layout', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/settings/appearance`);
    await expect(page.getByRole('group', { name: 'Design wählen' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Look wählen' }).getByRole('button')).toHaveCount(6);
  });
});

test.describe('Phone', () => {
  test.use({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true });

  test('homework filters and the select button stay inside the screen', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    for (const control of [page.getByLabel('Programm filtern'), page.getByLabel('Modul filtern'), page.getByRole('button', { name: 'Auswählen' })]) {
      await expect(control).toBeInViewport({ ratio: 1 });
    }
  });

  test('the add button beside a title stays on one line', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/exams`);
    const button = page.getByRole('button', { name: 'Prüfung erfassen' });
    await expect(button).toBeVisible();
    expect((await button.boundingBox())!.height).toBeLessThanOrEqual(40);
  });
});
