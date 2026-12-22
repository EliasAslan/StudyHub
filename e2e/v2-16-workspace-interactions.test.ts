/**
 * Workspace calendar, driven with a real pointer: move, resize, create, zoom,
 * scroll and page. Both calendars work on the same entries.
 */
import { test, expect, type Page, type Locator } from '@playwright/test';

const HOUR = 60;

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-22T10:00:00')); // Tuesday
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: 'workspace', migrated: true }));
    localStorage.setItem('studyhub_calendar_prefs', JSON.stringify({ fullDay: true }));
    localStorage.setItem('studyhub_v1', JSON.stringify({
      schemaVersion: 1,
      modules: [{ id: 'ma', code: 'MA', title: 'Mathematik' }],
      homework: [{ id: 'h1', title: 'Blatt 4', dueDate: '2026-12-23', done: false }],
      exams: [
        { id: 'e1', title: 'Prüfung SQL', date: '2026-12-23', time: '13:00', durationMinutes: 60 },
        { id: 'e2', title: 'Mündliche ohne Zeit', date: '2026-12-24', time: '' },
      ],
      lessons: [{ id: 'l1', moduleId: 'ma', dayOfWeek: 1, start: '08:15', end: '09:45', room: 'B204' }],
      sessions: [
        { id: 's1', title: 'Analysis', date: '2026-12-22', start: '10:00', minutes: 60, status: 'planned' },
        { id: 's2', title: 'Ohne Zeit', date: '2026-12-22', start: '', minutes: 45, status: 'planned' },
      ],
      notes: [],
    }));
  });
  await page.goto('http://127.0.0.1:5173/#/calendar');
  await expect(page.locator('.timeline-shell')).toBeVisible();
});

const saved = (page: Page, key: string, id: string) =>
  page.evaluate(([k, i]) => (JSON.parse(localStorage.getItem('studyhub_v1') || '{}')[k] || []).find((x: { id: string }) => x.id === i), [key, id]);
const all = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem('studyhub_v1') || '{}')[k] || [], key);
const day = (page: Page, key: string) => page.locator(`.day-col[data-day-key="${key}"]`);
const block = (page: Page, title: string) => page.locator('.ev-block').filter({ hasText: title });

async function drag(page: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
}
async function centre(target: Locator) {
  const b = (await target.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
}
async function colWidth(page: Page) {
  return (await day(page, '2026-12-22').boundingBox())!.width;
}

test('moving a study block changes day and time, undo puts it back', async ({ page }) => {
  const c = await centre(block(page, 'Analysis'));
  await drag(page, c, await colWidth(page), 1.5 * HOUR);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ date: '2026-12-23', start: '11:30', minutes: 60 });
  // The drag must not count as a click.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ date: '2026-12-22', start: '10:00', minutes: 60 });
});

test('both edges resize a study block, and an exam too', async ({ page }) => {
  let { b } = await centre(block(page, 'Analysis'));
  await drag(page, { x: b.x + b.width / 2, y: b.y + b.height - 2 }, 0, HOUR / 2);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '10:00', minutes: 90 });
  ({ b } = await centre(block(page, 'Analysis')));
  await drag(page, { x: b.x + b.width / 2, y: b.y + 2 }, 0, -HOUR / 4);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '09:45', minutes: 105 });
  ({ b } = await centre(block(page, 'Prüfung SQL')));
  await drag(page, { x: b.x + b.width / 2, y: b.y + b.height - 2 }, 0, HOUR);
  await expect.poll(() => saved(page, 'exams', 'e1')).toMatchObject({ time: '13:00', durationMinutes: 120 });
});

test('Escape cancels a drag', async ({ page }) => {
  const c = await centre(block(page, 'Analysis'));
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(c.x + 40, c.y + 120, { steps: 4 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await page.waitForTimeout(500);
  expect(await saved(page, 'sessions', 's1')).toMatchObject({ date: '2026-12-22', start: '10:00' });
});

test('click, double click, drag down and drag up create a block', async ({ page }) => {
  const col = (await day(page, '2026-12-25').boundingBox())!;
  const nine = await page.evaluate(() => document.querySelector('.day-col[data-day-key="2026-12-25"]')!.getBoundingClientRect().top + 12 + 9 * 60);
  const at = { x: col.x + col.width / 2, y: nine + 2 };
  const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
  const begin = card.getByRole('button', { name: /^Beginn/ });
  const end = card.getByRole('button', { name: /^Ende/ });

  await page.mouse.click(at.x, at.y);
  await expect(begin).toContainText('09:00');
  await expect(end).toContainText('10:00');
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);

  await drag(page, at, 0, 2 * HOUR - 4);
  await expect(begin).toContainText('09:00');
  await expect(end).toContainText('11:00');
  await page.keyboard.press('Escape');

  await drag(page, { x: at.x, y: at.y + 2 * HOUR - 6 }, 0, -HOUR + 8);
  await expect(begin).toContainText('10:00');
  await page.keyboard.type('Aufgezogen');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await all(page, 'sessions')).find((s: { title: string }) => s.title === 'Aufgezogen')).toMatchObject({ date: '2026-12-25', start: '10:00' });

  await page.mouse.dblclick(at.x, at.y - HOUR);
  await expect(page.getByRole('dialog', { name: /Lernzeit/ })).toBeVisible();
});

test('entries without a time show in the all-day row and can be given one', async ({ page }) => {
  await expect(page.locator('.ad-pill').filter({ hasText: 'Mündliche ohne Zeit' })).toBeVisible();
  const hw = await centre(page.locator('.ad-pill').filter({ hasText: 'Blatt 4' }));
  await drag(page, hw, await colWidth(page), 0);
  await expect.poll(() => saved(page, 'homework', 'h1')).toMatchObject({ dueDate: '2026-12-24' });

  const pill = await centre(page.locator('.ad-pill').filter({ hasText: 'Ohne Zeit' }).first());
  await drag(page, pill, 0, 300);
  await expect.poll(async () => (await saved(page, 'sessions', 's2')).start).toMatch(/^\d\d:(00|15|30|45)$/);
  expect(await saved(page, 'sessions', 's2')).toMatchObject({ date: '2026-12-22', minutes: 45 });
});

test('Ctrl + wheel zooms the hours around the pointer, the plain wheel scrolls', async ({ page }) => {
  const scroller = page.locator('.tl-scroll').first();
  const top = () => scroller.evaluate((el) => el.scrollTop);
  const c = await centre(block(page, 'Analysis'));
  const before = await top();
  await page.mouse.move(c.x, c.y);
  await page.mouse.wheel(0, 120);
  await expect.poll(top).toBeGreaterThan(before + 60);
  await page.mouse.wheel(0, -120);
  await expect.poll(top).toBe(before);

  await page.keyboard.down('Control');
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect.poll(async () => Math.round((await centre(block(page, 'Analysis'))).b.height)).toBeGreaterThan(85);
  const after = await centre(block(page, 'Analysis'));
  expect(Math.abs(after.y - c.y)).toBeLessThan(4);
  await expect(page.getByRole('button', { name: 'Woche', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Dragging counts in the zoomed grid, and the zoom survives a reload.
  await drag(page, after, 0, after.b.height + 2);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '11:00', minutes: 60 });
  await page.waitForTimeout(400);
  await page.reload();
  await expect.poll(async () => Math.round((await centre(block(page, 'Analysis'))).b.height)).toBe(Math.round(after.b.height));
});

test('one long zoom stops at the limit, the next one changes the view', async ({ page }) => {
  const c = await centre(block(page, 'Analysis'));
  await page.mouse.move(c.x, c.y);
  await page.keyboard.down('Control');
  for (let i = 0; i < 9; i++) await page.mouse.wheel(0, 100);
  const pressed = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(pressed('Woche')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  await page.mouse.wheel(0, 100);
  await expect(pressed('Monat')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.up('Control');
});

test('paging keeps the time of day on screen', async ({ page }) => {
  const scroller = page.locator('.tl-scroll');
  await scroller.first().evaluate((el) => (el.scrollTop = 520));
  await page.getByRole('button', { name: 'Weiter', exact: true }).click();
  await page.waitForTimeout(700);
  await expect(scroller).toHaveCount(1);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(520);
  await expect(page.locator('.day-col[data-day-key="2026-12-29"]')).toBeVisible();
});

test('cursors say what the pointer can do', async ({ page }) => {
  const cursor = (l: Locator) => l.evaluate((el) => getComputedStyle(el).cursor);
  expect(await cursor(day(page, '2026-12-25'))).toBe('cell');
  expect(await cursor(block(page, 'Analysis'))).toBe('grab');
  expect(await cursor(block(page, 'Analysis').locator('.resize-handle.bottom'))).toBe('ns-resize');
  expect(await cursor(page.locator('.ev-block.lesson').first())).toBe('default');
});

test('the keyboard moves, resizes and deletes a focused block', async ({ page }) => {
  await block(page, 'Analysis').focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '10:15' });
  await block(page, 'Analysis').focus();
  await page.keyboard.press('Alt+Shift+ArrowDown');
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ minutes: 75 });
  await block(page, 'Analysis').focus();
  await page.keyboard.press('Delete');
  await expect.poll(() => saved(page, 'sessions', 's1')).toBeUndefined();
  await page.getByRole('button', { name: 'Rückgängig' }).last().click();
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '10:15', minutes: 75 });
});

test('a click opens the details, and Entf deletes from there', async ({ page }) => {
  await block(page, 'Analysis').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Delete');
  await expect.poll(() => saved(page, 'sessions', 's1')).toBeUndefined();
});

test('the month shows its first week and moves entries', async ({ page }) => {
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  await page.waitForTimeout(700);
  const grid = (await page.locator('.sp-month-grid').last().boundingBox())!;
  const first = (await page.locator('.sp-month-grid .day[data-key="2026-11-30"]').boundingBox())!;
  const last = (await page.locator('.sp-month-grid .day[data-key="2027-01-10"]').boundingBox())!;
  expect(first.height).toBeGreaterThan(60);
  expect(last.height).toBeCloseTo(first.height, 0);
  expect(grid.width).toBeGreaterThan(600);
  const number = page.locator('.sp-month-grid .day[data-key="2026-12-01"]');
  await expect(number).toBeInViewport({ ratio: 0.95 });

  const entry = await centre(page.locator('.sp-month-grid .entry').filter({ hasText: 'Analysis' }));
  const target = await centre(page.locator('.sp-month-grid .day[data-key="2026-12-31"]'));
  await drag(page, entry, target.x - entry.x, target.y - entry.y);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ date: '2026-12-31', start: '10:00' });
});

test('switching calendars keeps every entry exactly once', async ({ page }) => {
  const entries = async () => (await all(page, 'sessions')).map((s: Record<string, unknown>) => [s.id, s.date, s.start, s.minutes]);
  const before = await entries();
  await page.evaluate(() => localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: 'classic', migrated: true })));
  await page.reload();
  await expect(page.locator('.planner')).toBeVisible();
  await expect(page.locator('.planner').getByText('Analysis')).toHaveCount(1);
  await page.evaluate(() => localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: 'workspace', migrated: true })));
  await page.reload();
  await expect(block(page, 'Analysis')).toHaveCount(1);
  expect(await entries()).toEqual(before);
});

test('«24 h» switches between the whole day and the study day, in week and day', async ({ page }) => {
  const labels = page.locator('.hour-label');
  const scroller = page.locator('.tl-scroll');
  const button = page.getByRole('button', { name: /^24 h/ });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(labels).toHaveCount(25);

  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(labels.first()).toHaveText('08:00');
  await expect(labels.last()).toHaveText('20:00');
  // Moving still lands on the right time, and an early entry widens the hours.
  const c = await centre(block(page, 'Analysis'));
  await drag(page, c, 0, c.b.height + 2);
  await expect.poll(() => saved(page, 'sessions', 's1')).toMatchObject({ start: '11:00', minutes: 60 });
  // Before the app starts again: on leaving it saves its own state once more.
  await page.addInitScript(() => {
    const s = JSON.parse(localStorage.getItem('studyhub_v1')!);
    s.sessions[0].start = '05:30';
    localStorage.setItem('studyhub_v1', JSON.stringify(s));
  });
  await page.reload();
  await expect(labels.first()).toHaveText('05:00');
  await expect(block(page, 'Analysis')).toBeInViewport();

  await page.getByRole('button', { name: 'Tag', exact: true }).click();
  await expect(page.locator('.stage-layer')).toHaveCount(1);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await button.click();
  await expect(labels).toHaveCount(25);
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
  await page.getByRole('button', { name: 'Monat', exact: true }).click();
  await expect(button).toHaveCount(0);
});

test('on a tall window the study day fills the height', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await page.getByRole('button', { name: /^24 h/ }).click();
  await expect.poll(() => page.locator('.tl-scroll').evaluate((el) => {
    const last = [...el.querySelectorAll('.hour-label')].at(-1)!.getBoundingClientRect();
    return Math.round(el.getBoundingClientRect().bottom - last.bottom);
  })).toBeLessThan(30);
});

test('entries stay on their hour when «24 h» changes the hours but not their height', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 640 }); // too low for the study day: 60 px per hour either way
  const button = page.getByRole('button', { name: /^24 h/ });
  const offset = () => page.evaluate(() => {
    const label = [...document.querySelectorAll('.hour-label')].find((l) => l.textContent?.trim() === '10:00')!.getBoundingClientRect();
    const entry = [...document.querySelectorAll('.ev-block')].find((b) => b.textContent?.includes('Analysis'))!.getBoundingClientRect();
    return Math.round(entry.top - (label.top + label.height / 2));
  });
  const before = await offset();
  await button.click();
  await expect(page.locator('.hour-label').first()).toHaveText('08:00');
  await expect.poll(offset).toBe(before);
  await button.click();
  await expect(page.locator('.hour-label').first()).toHaveText('00:00');
  await expect.poll(offset).toBe(before);
});

test('a narrow window shows the calendar, the sidebar opens as a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 820 });
  await expect(block(page, 'Analysis')).toBeInViewport();
  const sidebar = page.locator('#app-sidebar');
  await expect(sidebar).toBeHidden();
  const [grid, tabs] = await Promise.all([page.locator('.tl-scroll').boundingBox(), page.locator('.tabbar').boundingBox()]);
  expect(grid!.height).toBeGreaterThan(400);
  expect(grid!.y + grid!.height).toBeLessThanOrEqual(tabs!.y + 1);

  await page.getByRole('button', { name: 'Navigation öffnen' }).click();
  await expect(sidebar).toBeVisible();
  // A real click: nothing may lie on top of the drawer.
  await sidebar.getByRole('button', { name: 'Navigation schliessen' }).click();
  await expect(sidebar).toBeHidden();
  await page.getByRole('button', { name: 'Navigation öffnen' }).click();
  await page.keyboard.press('Escape');
  await expect(sidebar).toBeHidden();

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(sidebar).toBeVisible();
});
