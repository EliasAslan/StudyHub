/**
 * Calendar quick add understands day, time, length and subject typed with the
 * title, and everything it offered before still works beside it.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const URL = 'http://127.0.0.1:5173/#/calendar?view=week';

test.beforeEach(({ page }) => useClassicCalendar(page));

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T10:00:00'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    const modules = [{ id: 'ma', code: 'MA', title: 'Mathematik' }, { id: 'de', code: 'DE', title: 'Deutsch' }];
    localStorage.setItem('studyhub_v1', JSON.stringify({ schemaVersion: 1, modules, homework: [], exams: [], lessons: [], sessions: [], notes: [] }));
  });
  await page.goto(URL);
  await expect(page.locator('.planner')).toBeVisible();
});

async function open(page: Page) {
  const box = (await page.locator('.planner .col').nth(2).boundingBox())!;
  await page.mouse.click(box.x + 40, box.y + 200);
  const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
  await expect(card.getByRole('textbox', { name: 'Titel' })).toBeFocused();
  return card;
}
const saved = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem('studyhub_v1') || '{}')[k] || [], key);

test('one line fills subject, day, begin and end; Enter saves', async ({ page }) => {
  const card = await open(page);
  await page.keyboard.type('Mathe lernen FR 14:00-15:30');
  await expect(card.getByRole('button', { name: /^Beginn/ })).toContainText('14:00');
  await expect(card.getByRole('button', { name: /^Ende/ })).toContainText('15:30');
  await expect(card.getByRole('button', { name: /^Fach/ })).toContainText('Mathematik');
  await page.keyboard.press('Enter');
  await expect(card).toHaveCount(0);
  await expect(page.getByText(/^Lernzeit geplant ·.*25/)).toBeVisible();
  await expect.poll(async () => (await saved(page, 'sessions'))[0]).toMatchObject({ title: 'Mathe lernen', date: '2026-12-25', start: '14:00', minutes: 90, moduleId: 'ma' });
});

test('a pick by hand wins, and a deleted word gives the old value back', async ({ page }) => {
  const card = await open(page);
  const begin = card.getByRole('button', { name: /^Beginn/ });
  const clicked = (await begin.textContent())!.trim();
  await page.keyboard.type('Lesen 16 Uhr');
  await expect(begin).toContainText('16:00');
  for (let i = 0; i < ' 16 Uhr'.length; i++) await page.keyboard.press('Backspace');
  await expect(begin).toContainText(clicked);
  await page.keyboard.type(' 16 Uhr');
  await begin.click();
  await page.getByRole('option', { name: '17:00' }).click();
  await card.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(async () => (await saved(page, 'sessions'))[0]).toMatchObject({ title: 'Lesen', start: '17:00', minutes: 60 });
});

test('homework takes day and subject; a title without such words is saved as typed', async ({ page }) => {
  let card = await open(page);
  await card.getByRole('button', { name: 'Hausaufgabe' }).click();
  await card.getByRole('textbox', { name: 'Titel' }).click();
  await page.keyboard.type('Deutsch Aufsatz morgen');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await saved(page, 'homework'))[0]).toMatchObject({ title: 'Aufsatz', dueDate: '2026-12-23', moduleId: 'de' });
  card = await open(page);
  await page.keyboard.type('Buch S. 84-86');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await saved(page, 'sessions'))[0]).toMatchObject({ title: 'Buch S. 84-86', date: '2026-12-23', moduleId: null });
});
