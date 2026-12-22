/**
 * Study Hub 2.5: phone mode fixes (settings, search, back button), the
 * calendar's day view and one look per kind of entry, homework rows with one
 * visible action, groups and bulk actions.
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
    const hw = (id: string, title: string, due: string, more = {}) => ({ id, title, moduleId: 'm-math', topicId: null, dueDate: due, done: false, recurrence: null, createdAt: 1, ...more });
    localStorage.setItem(
      'studyhub_v1',
      JSON.stringify({
        schemaVersion: 1,
        modules: [{ id: 'm-math', code: 'MAT', title: 'Mathematik', programId: 'program-emvs', accent: '#2563eb' }],
        homework: [
          hw('hw-late', 'Erörterung Entwurf', day(-1), { estimateMinutes: 60 }),
          hw('hw-soon', 'Aufgaben S. 84', day(1), { estimateMinutes: 45 }),
          hw('hw-big', 'Formular bauen', day(4), { estimateMinutes: 90 }),
        ],
        exams: [{ id: 'ex-1', moduleId: 'm-math', title: 'Funktionen', date: day(1) }],
        lessons: [],
        sessions: [],
      }),
    );
  });
}

const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}'));

test.beforeEach(({ page }) => useClassicCalendar(page));

test.describe('Phone mode', () => {
  test.use({ viewport: { width: 360, height: 760 }, hasTouch: true, isMobile: true });

  test('settings: the overview is the menu, every area a page with a way back', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/settings`);
    await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
    // No clipped row of category chips on the phone.
    await expect(page.getByRole('navigation', { name: 'Einstellungsbereiche' })).toHaveCount(0);
    await page.locator('.status-text', { hasText: 'Darstellung' }).click();
    await expect(page).toHaveURL(/#\/settings\/appearance/);
    await expect(page.getByRole('heading', { level: 1, name: 'Darstellung' })).toBeVisible();
    await page.getByRole('link', { name: 'Einstellungen' }).click();
    await expect(page).toHaveURL(/#\/settings$/);
    // The old widget entry points to the desktop app now.
    await expect(page.locator('.status-text', { hasText: 'Desktop-App' })).toBeVisible();
    await expect(page.getByText('Seelen-Widget')).toHaveCount(0);
  });

  test('search: one tap from every page, at the top, back closes it', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/settings`);
    await page.getByRole('button', { name: 'Suchen' }).click();
    const search = page.getByRole('dialog', { name: 'Befehlspalette' });
    await expect(search).toBeVisible();
    const box = (await search.boundingBox())!;
    expect(box.y).toBeLessThan(40);
    await page.keyboard.type('Mathe');
    await expect(search.getByRole('option', { name: /Mathematik/ }).first()).toBeVisible();
    await page.goBack();
    await expect(search).toHaveCount(0);
    await expect(page).toHaveURL(/#\/settings$/);
    // "Abbrechen" closes it too.
    await page.getByRole('button', { name: 'Suchen' }).click();
    await page.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(page.getByRole('dialog', { name: 'Befehlspalette' })).toHaveCount(0);
  });

  test('calendar opens on the agenda; the day view has the week as a strip', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar`);
    // Phone: what comes up first (2.13).
    await expect(page.getByRole('button', { name: 'Agenda', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const strip = page.getByRole('group', { name: 'Tag der Woche wählen' });
    await expect(strip.getByRole('button')).toHaveCount(7);
    // The arrows move the strip by a week; the label names the chosen day.
    const title = page.locator('.phone-day-label');
    await expect(title).toContainText('heute');
    const before = await title.textContent();
    await page.getByRole('button', { name: 'Nächste Woche' }).click();
    await expect(title).not.toHaveText(before || '');
    await expect(title).not.toContainText('heute');
    await page.getByRole('button', { name: 'Heute', exact: true }).click();
    await expect(title).toContainText('heute');
  });
});

test.describe('Dialogs', () => {
  test('the browser back button closes a dialog instead of leaving the page', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await page.getByRole('button', { name: 'Eintrag erfassen' }).click();
    await page.getByRole('menuitem', { name: 'Hausaufgabe' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Hausaufgabe' });
    await expect(dialog).toBeVisible();
    await page.goBack();
    await expect(dialog).toHaveCount(0);
    await expect(page).toHaveURL(/#\/calendar/);
  });
});

test.describe('Calendar', () => {
  test('day view, and every kind of entry has its own look and label', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await page.getByRole('button', { name: 'Tag', exact: true }).click();
    await expect(page.getByRole('group', { name: 'Tag der Woche wählen' })).toBeVisible();
    await page.getByRole('button', { name: 'Nächster Tag' }).click();
    // Tomorrow: the homework due and the exam, each marked as what it is.
    await expect(page.locator('.tag.due')).toContainText('Aufgaben S. 84');
    await expect(page.locator('.tag.due')).toContainText('fällig');
    await expect(page.locator('.tag.exam')).toContainText('Funktionen');
  });

  test('month: a day opens in the day view', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=month`);
    await page.getByRole('button', { name: 'Tag öffnen' }).click();
    await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });

  test('the side panel: mini month, the chosen day and deadlines; it can be hidden', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE_URL}/#/calendar?view=month`);
    const side = page.getByRole('complementary', { name: 'Kalender-Seitenleiste' });
    await expect(side).toBeVisible();
    await expect(side.getByRole('heading', { name: 'Nächste Fristen' })).toBeVisible();
    await expect(side).toContainText('Aufgaben S. 84');
    // A day in the mini month becomes the chosen day.
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const label = new Intl.DateTimeFormat('de-CH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(tomorrow);
    await side.getByRole('group', { name: 'Datum wählen' }).getByRole('button', { name: new RegExp(`^${label}`) }).click();
    await expect(side.locator('.day-panel')).toContainText('Funktionen');
    // The page itself does not scroll: the calendar fills the window.
    const scrolls = await page.evaluate(() => {
      const el = document.querySelector('.main-wrap');
      return el ? el.scrollHeight > el.clientHeight + 1 : false;
    });
    expect(scrolls).toBe(false);
    await page.getByRole('button', { name: 'Seitenleiste zeigen' }).click();
    await expect(side).toHaveCount(0);
  });

  test('quick add: drag in the week opens a card beside the pointer; Enter saves', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    const col = page.locator('.planner .col').nth(2);
    const box = (await col.boundingBox())!;
    const y = box.y + box.height * 0.3;
    await page.mouse.move(box.x + 30, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, y + 60, { steps: 6 });
    await page.mouse.up();
    const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await expect(card).toBeVisible();
    await expect(card.getByRole('textbox', { name: 'Titel' })).toBeFocused();
    await page.keyboard.type('Serie 8 rechnen');
    await page.keyboard.press('Enter');
    await expect(card).toHaveCount(0);
    await expect(page.locator('.planner')).toContainText('Serie 8 rechnen');
    // Saving is debounced; wait for the write.
    await expect.poll(async () => ((await stored(page)).sessions || []).length).toBe(1);
    const s = (await stored(page)).sessions;
    expect(s[0].start).toMatch(/^\d{2}:\d{2}$/);
    expect(s[0].minutes).toBeGreaterThan(15);
  });

  test('quick add: a click on a month day, then "Mehr Optionen" keeps the title', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE_URL}/#/calendar?view=month`);
    await page.locator('.cal-page .grid .day').nth(15).click();
    const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await expect(card).toBeVisible();
    await page.keyboard.type('Vokabeln Unit 5');
    await card.getByRole('button', { name: 'Mehr Optionen' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neue Hausaufgabe' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Titel')).toHaveText('Vokabeln Unit 5');
  });

  test('month: drag an entry onto another day moves it; undo puts it back', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE_URL}/#/calendar?view=month`);
    const entry = page.locator('.cal-page .grid .entry', { hasText: 'Aufgaben S. 84' });
    const from = await entry.evaluate((el) => el.closest('.day')!.getAttribute('data-key'));
    const days = page.locator('.cal-page .grid .day[data-key]');
    const keys = await days.evaluateAll((els) => els.map((el) => el.getAttribute('data-key')!));
    const to = keys[keys.indexOf(from!) + (keys.indexOf(from!) > 3 ? -2 : 2)];
    const a = (await entry.boundingBox())!;
    const b = (await page.locator(`.cal-page .grid .day[data-key="${to}"]`).boundingBox())!;
    await page.mouse.move(a.x + 10, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    // The drop is not also a click: no quick add card.
    await expect(page.getByRole('dialog', { name: 'Schnell erfassen' })).toHaveCount(0);
    await expect(page.locator(`.cal-page .grid .day[data-key="${to}"]`)).toContainText('Aufgaben S. 84');
    await expect.poll(async () => (await stored(page)).homework.find((h: any) => h.id === 'hw-soon').dueDate).toBe(to);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h: any) => h.id === 'hw-soon').dueDate).toBe(from);
  });

  test('keyboard: D/W/M/A switch views, T goes to today, C opens quick add; typing is left alone', async ({ page }) => {
    await seed(page);
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
    await expect(page.locator('.planner')).toBeVisible();
    await page.keyboard.press('m');
    await expect(page.locator('.cal-page .grid .day').first()).toBeVisible();
    await page.keyboard.press('d');
    await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('k');
    await page.keyboard.press('t');
    await page.keyboard.press('w');
    await expect(page.locator('.planner')).toBeVisible();
    await page.keyboard.press('c');
    const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await expect(card).toBeVisible();
    // Letters typed into the title stay in the title.
    await page.keyboard.type('dwm');
    await expect(card.getByRole('textbox', { name: 'Titel' })).toHaveText('dwm');
    await expect(page.locator('.planner')).toBeVisible();
    // The subject is chosen from its own list.
    await card.getByRole('button', { name: /^Fach:/ }).click();
    const list = page.getByRole('listbox');
    await expect(list).toBeVisible();
    await list.getByRole('option').nth(1).click();
    await expect(card.getByRole('button', { name: /^Fach:/ })).not.toHaveText(/Kein Fach/);
  });
});

test.describe('Homework', () => {
  test('one visible action per row, the rest in the ⋯ menu', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    const row = page.locator('[data-item-id="hw-soon"]');
    await expect(row.getByRole('link', { name: 'Fokus starten: Aufgaben S. 84' })).toBeVisible();
    await expect(row.getByRole('button')).toHaveCount(3); // box, title, ⋯
    await row.getByRole('button', { name: 'Aktionen für Aufgaben S. 84' }).click();
    const menu = page.getByRole('menu', { name: 'Aktionen für Aufgaben S. 84' });
    for (const item of ['Lernzeit einplanen', 'Auf morgen', 'Verschieben…', 'Als wichtig markieren', 'Bearbeiten', 'Löschen']) {
      await expect(menu.getByRole('menuitem', { name: item })).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await row.getByRole('button', { name: 'Aktionen für Aufgaben S. 84' }).click();
    await page.getByRole('menuitem', { name: 'Als wichtig markieren' }).click();
    await expect.poll(async () => (await stored(page)).homework.find((h: { id: string }) => h.id === 'hw-soon').important).toBe(true);
  });

  test('groups by day with the time they need, and moves overdue work to today', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await expect(page.getByRole('heading', { name: 'Morgen' })).toBeVisible();
    await expect(page.locator('.group', { hasText: 'Überfällig' })).toContainText('≈ 1 h');
    await page.getByRole('button', { name: 'Auf heute legen' }).click();
    await expect(page.getByRole('heading', { name: 'Heute', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(page.getByRole('heading', { name: 'Überfällig' })).toBeVisible();
  });

  test('select several, tick them off together, undo', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    await page.getByRole('button', { name: 'Auswählen' }).click();
    const bar = page.getByRole('toolbar', { name: 'Auswahl' });
    await expect(bar).toContainText('Nichts ausgewählt');
    await page.getByRole('button', { name: 'Auswählen: Erörterung Entwurf' }).click();
    await page.getByRole('button', { name: 'Auswählen: Formular bauen' }).click();
    await expect(bar).toContainText('2 ausgewählt');
    await bar.getByRole('button', { name: 'Erledigt' }).click();
    await expect(bar).toHaveCount(0);
    await expect.poll(async () => (await stored(page)).homework.filter((h: { done: boolean }) => h.done).length).toBe(2);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(async () => (await stored(page)).homework.filter((h: { done: boolean }) => h.done).length).toBe(0);
  });
});

test.describe('Mouse', () => {
  test('right-click opens the actions of homework and exams', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    const row = page.locator('[data-item-id="hw-soon"]');
    await row.hover();
    await expect(row.getByRole('button', { name: 'Aufgaben S. 84 als wichtig markieren' })).toBeVisible();
    await row.getByText('Aufgaben S. 84').click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Aktionen für Aufgaben S. 84' });
    await expect(menu.getByRole('menuitem', { name: 'Erledigt' })).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Erledigt' }).click();
    await expect(menu).toHaveCount(0);
    await expect.poll(async () => (await stored(page)).homework.find((h: { id: string }) => h.id === 'hw-soon').done).toBe(true);

    await page.goto(`${BASE_URL}/#/exams`);
    await page.locator('[data-item-id="ex-1"]').first().click({ button: 'right' });
    await expect(page.getByRole('menu', { name: 'Aktionen für Funktionen' }).getByRole('menuitem', { name: 'Lernzeit einplanen' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // Shift+right-click keeps the browser's own menu.
    await page.locator('[data-item-id="ex-1"]').first().click({ button: 'right', modifiers: ['Shift'] });
    await expect(page.getByRole('menu')).toHaveCount(0);
  });
});
