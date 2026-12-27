import { test, expect, type Page, type Locator } from '@playwright/test';

/** On a phone, a finger sets how long a new entry lasts, in the week and the day grid. */

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const NOW = new Date(2026, 10, 18, 10, 20);

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: NOW });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_v1', JSON.stringify({
      settings: { theme: 'light' },
      modules: [{ id: 'mat', code: 'MAT', title: 'Mathematik', links: [] }],
      lessons: [1, 2, 3, 4, 5].map((d) => ({ id: `l${d}`, dayOfWeek: d, start: '08:00', end: '09:00', moduleId: 'mat' })),
      homework: [], exams: [], links: [], sessions: [], notes: [],
    }));
  });
});

/** A real finger: the browser decides about scrolling just as on a phone. */
async function finger(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, hold = 0) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await send('touchStart', from);
  if (hold) {
    await page.clock.runFor(hold);
    await page.waitForTimeout(50);
  }
  for (let i = 1; i <= 10; i += 1) {
    await send('touchMove', { x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 });
    await page.waitForTimeout(15);
  }
  await send('touchEnd');
}

const middle = async (l: Locator) => {
  const b = (await l.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
};
const hour = (page: Page, label: string) =>
  page.locator('.gutter span', { hasText: new RegExp(`^${label}$`) }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top + r.height / 2;
  });
const slot = (page: Page) => page.getByRole('button', { name: /^Neuer Eintrag/ });
const form = (page: Page) => page.getByRole('dialog');

for (const view of ['week', 'day'] as const) {
  test.describe(view === 'week' ? 'Woche' : 'Tag', () => {
    const label = (h: number) => (view === 'week' ? String(h) : `${String(h).padStart(2, '0')}:00`);
    let column: Locator;
    test.beforeEach(async ({ page }) => {
      await page.goto(`#/calendar?view=${view}`);
      if (view === 'day') await page.getByRole('button', { name: 'Als Zeitraster anzeigen' }).tap();
      column = page.locator(view === 'week' ? '.phone-week .col[data-key="2026-11-18"]' : '.col[data-day="2026-11-18"]');
      await expect(column).toBeVisible();
      await page.waitForTimeout(300);
    });

    test('antippen und nach unten ziehen setzt die Dauer', async ({ page }) => {
      const { x } = await middle(column);
      const [ten, eleven] = [await hour(page, label(10)), await hour(page, label(11))];
      await page.touchscreen.tap(x, ten + 4);
      await expect(slot(page)).toHaveAccessibleName(/10:00 bis 11:00/);
      const top = await page.evaluate(() => document.scrollingElement!.scrollTop);
      const from = await middle(slot(page));
      await finger(page, from, { x: from.x, y: from.y + (eleven - ten) });
      await expect(form(page)).toBeVisible();
      await expect(form(page)).toContainText('10:00');
      await expect(form(page)).toContainText('12:00');
      expect(await page.evaluate(() => document.scrollingElement!.scrollTop)).toBe(top);
    });

    test('halten und ziehen zeichnet den Eintrag direkt', async ({ page }) => {
      const { x } = await middle(column);
      const ten = await hour(page, label(10));
      const twelve = await hour(page, label(12));
      await finger(page, { x, y: ten + 3 }, { x, y: twelve - 3 }, 400);
      await expect(form(page)).toContainText('10:00');
      await expect(form(page)).toContainText('12:00');
    });

    test('ein schnelles Wischen legt nichts an', async ({ page }) => {
      const { x } = await middle(column);
      const twelve = await hour(page, label(12));
      await finger(page, { x, y: twelve }, { x, y: twelve - 180 });
      await page.waitForTimeout(300);
      await expect(slot(page)).toHaveCount(0);
      await expect(form(page)).toHaveCount(0);
    });
  });
}
