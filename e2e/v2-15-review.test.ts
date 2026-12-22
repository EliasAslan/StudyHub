import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

/** Flows added after the audit of December 2026. */
const BASE_URL = 'http://127.0.0.1:5173';

async function seed(page: Page, extra: Record<string, unknown> = {}) {
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_v1', json);
  }, JSON.stringify({
    schemaVersion: 1,
    modules: [
      { id: 'fr', code: 'FR', title: 'Französisch', programId: 'emvs' },
      { id: 'ma', code: 'MA', title: 'Mathematik', programId: 'emvs' },
    ],
    homework: [{ id: 'h1', moduleId: 'ma', title: 'Serie 1', dueDate: '2026-01-05', done: false }],
    exams: [],
    ...extra,
  }));
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('recognised words turn into chips and can be read differently', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('button', { name: 'Hausaufgabe hinzufügen' }).click();
    const field = page.getByLabel('Titel der Hausaufgabe');
    await field.click();
    await page.keyboard.type('Blatt 4 FR 45min ');
    const chips = field.locator('.token');
    await expect(chips).toHaveText([/Freitag|Heute|Morgen/, /45 Min/]);
    await chips.first().click();
    await page.getByRole('menuitemradio', { name: /Französisch/ }).click();
    await expect(chips.first()).toContainText('Französisch');
    await expect(page.getByLabel('Modul', { exact: true })).toHaveValue('fr');
    await field.press('Enter');
    await expect.poll(async () => (await stored(page)).homework.find((h) => h.title === 'Blatt 4')?.moduleId).toBe('fr');
  });

  test('Backspace after a chip gives the typed word back', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('button', { name: 'Hausaufgabe hinzufügen' }).click();
    const field = page.getByLabel('Titel der Hausaufgabe');
    await field.click();
    await page.keyboard.type('Lesen morgen ');
    await expect(field.locator('.token')).toHaveCount(1);
    await page.keyboard.press('Backspace');
    await expect(field.locator('.token')).toHaveCount(0);
    await expect(field).toHaveText('Lesen morgen');
  });

  test('the hidden sidebar opens at the edge and closes again', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await page.locator('h1').click();
    await page.keyboard.press('s');
    const x = async () => (await page.locator('#app-sidebar').boundingBox())!.x;
    await expect.poll(x).toBeLessThan(-200);
    await page.mouse.move(4, 300);
    await expect.poll(x).toBeGreaterThanOrEqual(0);
    await page.mouse.move(700, 850);
    await expect.poll(x).toBeLessThan(-200);
  });

  test('calendar settings lead back to the same week', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await page.getByRole('button', { name: 'Nächste Woche' }).click();
    const week = await page.locator('.period').innerText();
    await page.getByRole('link', { name: 'Kalender einstellen' }).click();
    await page.getByRole('link', { name: 'Zurück zum Kalender' }).click();
    await expect(page.locator('.period')).toHaveText(week);
  });

  test('a note can be written with nothing else on screen', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/notes/new`);
    await page.getByLabel('Titel').fill('Ohm');
    await page.keyboard.press('Enter');
    await page.keyboard.type('U = R * I');
    await expect(page).toHaveURL(/#\/notes\/(?!new)/);
    await page.keyboard.press('Control+Shift+F');
    await expect(page.locator('#app-sidebar')).toBeHidden();
    await page.keyboard.type(' gilt');
    await page.keyboard.press('Escape');
    await expect(page.locator('#app-sidebar')).toBeVisible();
    await expect(page.getByLabel('Notiztext')).toContainText('U = R * I gilt');
    await expect(page).toHaveURL(/#\/notes\//);
  });
});
