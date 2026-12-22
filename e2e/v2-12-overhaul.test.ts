/**
 * Study Hub 2.12: calendar in the main navigation, a resizable calendar
 * side panel, explicit date suggestions from the timetable, test conflicts
 * on the save path, sentence-style entry and favourite notes.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

const dayKey = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const isoDow = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.getDay() === 0 ? 7 : d.getDay();
};

async function seed(page: Page) {
  const data = {
    schemaVersion: 1,
    modules: [{ id: 'm-fr', code: 'FR', title: 'Französisch', programId: 'program-emvs', accent: '#2563eb' }],
    homework: [{ id: 'hw-1', title: 'Vokabeln', moduleId: 'm-fr', dueDate: dayKey(1), done: false, createdAt: 1 }],
    exams: [
      { id: 'ex-1', moduleId: 'm-fr', title: 'Passé composé', date: dayKey(5) },
      { id: 'ex-2', moduleId: null, title: 'Geschichte', date: dayKey(6) },
    ],
    // FR is taught three days from now, and on no other day.
    lessons: [{ id: 'l-1', dayOfWeek: isoDow(3), start: '08:15', end: '09:00', moduleId: 'm-fr' }],
    sessions: [],
    notes: [
      { id: 'n-1', title: 'Grammatik', body: 'Regeln', type: 'note', createdAt: 1, updatedAt: 2 },
      { id: 'n-2', title: 'Wortschatz', body: 'Liste', type: 'note', createdAt: 1, updatedAt: 3 },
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
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test('Kalender is one of the main places; Notizen sits with the tools', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/`);
    const nav = page.locator('.sidebar');
    await expect(nav.locator('.tiles a, .nav-scroll > a.nav-link').first()).toBeAttached();
    const names = await nav.locator('.tiles a, .nav-scroll > a.nav-link').allTextContents();
    const order = names.map((t) => t.replace(/\d+/g, '').trim());
    expect(order.indexOf('Kalender')).toBeGreaterThan(-1);
    expect(order.indexOf('Kalender')).toBeLessThan(order.indexOf('Notizen'));
    await expect(nav.locator('a[href="#/calendar"]')).toHaveCount(1);
  });

  test('the calendar side panel can be made wider and keeps its width', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const side = page.getByRole('complementary', { name: 'Kalender-Seitenleiste' });
    const before = (await side.boundingBox())!.width;
    const handle = page.getByRole('separator', { name: 'Breite der Seitenleiste' });
    await handle.focus();
    const heading = await page.locator('.cal-page h1, .cal-page h2').first().textContent();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => (await side.boundingBox())!.width).toBeGreaterThan(before + 60);
    // Arrow keys on the handle do not also move the week.
    await expect(page.locator('.cal-page h1, .cal-page h2').first()).toHaveText(heading!);
    const b = (await handle.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 100);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 500, b.y + 100, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Math.round((await side.boundingBox())!.width)).toBe(220);
    await page.reload();
    await expect.poll(async () => Math.round((await side.boundingBox())!.width)).toBe(220);
  });

  test('homework: the next lesson is offered as a date, never set on its own', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await page.getByRole('button', { name: 'Eintrag erfassen' }).click();
    await page.getByRole('menuitem', { name: 'Hausaufgabe' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Hausaufgabe' });
    await dialog.getByLabel('Titel').fill('Übungen S. 12');
    await expect(dialog.getByRole('button', { name: /Nächste FR-Lektion/ })).toHaveCount(0);
    await dialog.getByLabel('Modul').selectOption('m-fr');
    const chip = dialog.getByRole('button', { name: /Nächste FR-Lektion/ });
    await expect(chip).toBeVisible();
    await expect(chip).toHaveAttribute('aria-pressed', 'false');
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await dialog.getByRole('button', { name: 'Erfassen', exact: true }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h: any) => h.title === 'Übungen S. 12')?.dueDate).toBe(dayKey(3));
  });

  test('homework: a sentence is read into fields that can be checked before saving', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await page.getByRole('button', { name: 'Eintrag erfassen' }).click();
    await page.getByRole('menuitem', { name: 'Hausaufgabe' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Hausaufgabe' });
    await dialog.getByLabel('Titel').fill('FR Übungen bis Freitag ca. 30 min');
    await expect(dialog).toContainText('30 Min');
    await dialog.getByRole('button', { name: 'Erfassen', exact: true }).click();
    await expect.poll(async () => (await stored(page)).homework.map((h: any) => h.title)).toContain('Übungen');
    expect((await stored(page)).homework.find((h: any) => h.title === 'Übungen')).toMatchObject({ moduleId: 'm-fr', estimateMinutes: 30 });
  });

  test('test: another test on the same day is pointed out in the dialog', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/exams`);
    await page.locator('.page-head').getByRole('button', { name: 'Prüfung erfassen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Prüfung' });
    await dialog.getByLabel('Titel').fill('Mathe');
    const d = new Date();
    d.setDate(d.getDate() + 6);
    await dialog.getByLabel('Datum', { exact: true }).fill(`${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`);
    await dialog.getByLabel('Datum', { exact: true }).press('Tab');
    await expect(dialog.getByRole('status')).toContainText('Am selben Tag: Geschichte');
  });

  test('month: moving a test onto a day with another test says so, and undo works', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=month`);
    const entry = page.locator('.cal-page .grid .entry', { hasText: 'Passé composé' });
    const target = page.locator(`.cal-page .grid .day[data-key="${dayKey(6)}"]`);
    test.skip((await entry.count()) === 0 || (await target.count()) === 0, 'both days must be in this month');
    const a = (await entry.boundingBox())!;
    const b = (await target.boundingBox())!;
    await page.mouse.move(a.x + 10, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'Am selben Tag: Geschichte' }).first()).toBeVisible();
    await expect.poll(async () => (await stored(page)).exams.find((e: any) => e.id === 'ex-1').date).toBe(dayKey(6));
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await stored(page)).exams.find((e: any) => e.id === 'ex-1').date).toBe(dayKey(5));
  });

  test('notes: a favourite comes first and has its own filter', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/notes/n-1`);
    await page.getByRole('button', { name: 'Zu Favoriten' }).click();
    await expect(page.getByRole('button', { name: 'Aus Favoriten entfernen' })).toHaveAttribute('aria-pressed', 'true');
    await page.goto(`${BASE_URL}/#/notes`);
    const rows = page.locator('.rows a');
    await expect(rows.first()).toContainText('Grammatik');
    await page.getByRole('button', { name: /Favoriten/ }).click();
    await expect(rows).toHaveCount(1);
  });
});
