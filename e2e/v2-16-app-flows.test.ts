/** Flows across pages: focus round, settings that show up elsewhere, links between lists. */
import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';

async function seed(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_v1', JSON.stringify({
      schemaVersion: 1,
      modules: [{ id: 'ma', code: 'MA', title: 'Mathematik' }],
      homework: [{ id: 'h1', title: 'Blatt 4', dueDate: '2030-12-23', done: false }],
      exams: [{ id: 'e1', title: 'Prüfung SQL', date: '2030-12-23', time: '13:00' }],
      lessons: [], sessions: [], notes: [],
    }));
  });
}

test('focus: start, pause, reload, resume, finish, break, end', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-22T10:00:00') });
  await seed(page);
  await page.goto(`${BASE_URL}/#/settings/study`);
  await page.locator('#settings-focus').getByRole('button', { name: '50', exact: true }).click();
  await page.goto(`${BASE_URL}/#/focus`);
  const clock = page.getByRole('timer');
  await expect(clock).toHaveText('50:00');
  await expect(page.getByLabel('Eigene Dauer in Minuten')).toHaveValue('50');

  await page.getByRole('button', { name: 'Fokus starten' }).click();
  await page.clock.runFor(10 * 60_000);
  await expect(clock).toHaveText('40:00');
  await page.getByRole('button', { name: 'Pausieren' }).click();
  await page.clock.runFor(5 * 60_000);
  await page.reload();
  await expect(clock).toHaveText('40:00');
  await page.getByRole('button', { name: 'Fortsetzen' }).click();
  await page.clock.runFor(40 * 60_000 + 1000);
  await page.getByRole('button', { name: /^Kurze Pause/ }).click();
  await expect(clock).toHaveText('05:00');
  await page.clock.runFor(5 * 60_000 + 1000);
  await expect(page.getByRole('button', { name: 'Nächste Runde' })).toBeVisible();
  await page.getByRole('button', { name: 'Beenden', exact: true }).click();
  await expect(clock).toHaveText('50:00');
  await expect(page.getByRole('button', { name: 'Fokus starten' })).toBeVisible();
});

test('a link from one list to another is not caught by the page being left', async ({ page }) => {
  await seed(page);
  // The next view loads slowly, so the old one is still up when the address changes.
  await page.route(/\/assets\/Homework-.*\.js/, async (route) => {
    await new Promise((r) => setTimeout(r, 500));
    await route.continue();
  });
  await page.goto(`${BASE_URL}/#/exams`);
  await expect(page.getByRole('heading', { level: 1, name: 'Prüfungen' })).toBeVisible();
  await page.evaluate(() => (location.hash = '#/homework?id=h1'));
  await expect(page.getByRole('heading', { level: 1, name: 'Hausaufgaben' })).toBeVisible();
  await expect(page.getByText('Blatt 4').first()).toBeVisible();
});

test('the sidebar takes the chosen colour and keeps it; the design reset leaves the calendar alone', async ({ page }) => {
  await seed(page);
  await page.goto(`${BASE_URL}/#/settings/schedule`);
  await page.locator('#settings-calendar-experience').getByRole('button', { name: /Klassisch/ }).click();
  await page.goto(`${BASE_URL}/#/settings/appearance`);
  const colour = () => page.evaluate(() => {
    const el = document.createElement('i');
    el.style.color = 'var(--chrome)';
    document.body.append(el);
    const c = getComputedStyle(el).color;
    el.remove();
    return c;
  });
  const grey = await colour();
  const sage = page.getByRole('button', { name: 'Salbei' });
  await sage.click();
  const chosen = await colour();
  expect(chosen).not.toBe(grey);
  expect(await sage.locator('.tone-preview').evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(chosen);
  await page.reload();
  expect(await colour()).toBe(chosen);
  await page.locator('#settings-design-reset').getByRole('button', { name: 'Zurücksetzen' }).click();
  expect(await colour()).toBe(grey);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_calendar_experience')!).mode)).toBe('classic');
});

for (const phone of [false, true]) {
  test(`every page opens without errors or sideways scrolling (${phone ? 'phone' : 'desktop'})`, async ({ page }) => {
    await seed(page);
    if (phone) {
      await page.addInitScript(() => localStorage.setItem('studyhub_mobile_mode', JSON.stringify({ mode: 'on' })));
      await page.setViewportSize({ width: 375, height: 667 });
    }
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const routes = ['', 'homework', 'exams', 'notes', 'modules', 'module/ma', 'links', 'focus', 'assistant', 'desktop', 'calendar',
      'calendar?view=month', 'calendar?view=day', 'settings', 'settings/appearance', 'settings/study', 'settings/schedule',
      'settings/notifications', 'settings/ai', 'settings/data', 'settings/changelog', 'settings/widget'];
    for (const route of routes) {
      await page.goto(`${BASE_URL}/#/${route}`);
      await expect(page.locator('main').getByRole('heading').first(), route).toBeAttached();
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${route} scrolls sideways`).toBeLessThanOrEqual(0);
      await expect(page.getByText(/nicht gefunden|nicht geladen/), route).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
}
