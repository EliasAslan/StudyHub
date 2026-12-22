/**
 * Study Hub 2.13.6: Entf (or Rücktaste) deletes the calendar entry that was
 * just clicked, with an undo, and the shortcut help lists it.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => key(new Date());
// Another day of this week (Monday to Saturday: tomorrow, Sunday: yesterday).
const otherDay = () => {
  const d = new Date();
  d.setDate(d.getDate() + (d.getDay() === 0 ? -1 : 1));
  return key(d);
};

async function seed(page: Page) {
  const data = {
    schemaVersion: 1,
    modules: [{ id: 'm-fr', code: 'FR', title: 'Französisch', programId: 'program-emvs', accent: '#2563eb' }],
    homework: [{ id: 'hw-1', title: 'Vokabeln', moduleId: 'm-fr', dueDate: otherDay(), createdAt: 1 }],
    exams: [],
    lessons: [],
    sessions: [
      { id: 'se-1', title: 'Grammatik üben', moduleId: 'm-fr', date: today(), start: '10:00', minutes: 60, status: 'planned', focusedMinutes: 0, external: {} },
    ],
    notes: [],
  };
  await page.addInitScript((json) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_v1', json);
  }, JSON.stringify(data));
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Entf löscht Termine', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
  });

  test('a clicked study session is deleted with Entf and can be restored', async ({ page }) => {
    await page.locator('.planner .block.session', { hasText: 'Grammatik üben' }).click();
    await expect(page.getByRole('dialog', { name: /Grammatik üben/ })).toBeVisible();
    await page.keyboard.press('Delete');
    await expect(page.getByRole('dialog', { name: /Grammatik üben/ })).toHaveCount(0);
    await expect.poll(async () => (await stored(page)).sessions.some((s) => s.id === 'se-1')).toBe(false);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await stored(page)).sessions.some((s) => s.id === 'se-1')).toBe(true);
  });

  test('Rücktaste in the title field still edits text', async ({ page }) => {
    await page.locator('.planner .block.session', { hasText: 'Grammatik üben' }).click();
    await page.getByRole('dialog', { name: /Grammatik üben/ }).getByRole('button', { name: 'Bearbeiten' }).click();
    const field = page.getByRole('dialog', { name: 'Lernzeit bearbeiten' }).getByPlaceholder('z. B. Vokabeln wiederholen');
    await field.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace');
    await expect(field).toHaveValue('Grammatik übe');
    expect((await stored(page)).sessions.some((s) => s.id === 'se-1')).toBe(true);
  });

  test('a clicked homework is deleted with Entf', async ({ page }) => {
    await page.locator('.planner .tag.due', { hasText: 'Vokabeln' }).click();
    await expect(page.getByRole('dialog', { name: /Vokabeln/ })).toBeVisible();
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await stored(page)).homework.some((h) => h.id === 'hw-1')).toBe(false);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await stored(page)).homework.some((h) => h.id === 'hw-1')).toBe(true);
  });

  test('the shortcut help lists Entf', async ({ page }) => {
    await page.keyboard.press('?');
    const help = page.getByRole('dialog', { name: 'Tastaturkürzel' });
    await expect(help).toContainText('Angeklickten Termin löschen');
  });
});
