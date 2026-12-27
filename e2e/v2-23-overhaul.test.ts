import { test, expect, type Page } from '@playwright/test';

/** 2.23.0: own colours, the reworked time grid, lesson details and the phone's week. */

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A fixed Wednesday, so nothing depends on the day the test runs. */
const NOW = new Date(2026, 10, 18, 10, 20);
const TODAY = key(NOW);

function state() {
  return {
    settings: { userName: 'Test User', theme: 'light', accent: 'blue', textSize: 'normal' },
    programs: [{ id: 'emvs', name: 'EMVs', accent: '#4f46e5' }],
    modules: [
      { id: 'mat', programId: 'emvs', code: 'MAT', title: 'Mathematik', accent: '#2563eb', links: [] },
      { id: 'deu', programId: 'emvs', code: 'DEU', title: 'Deutsch', accent: '#c2410c', links: [] },
    ],
    homework: Array.from({ length: 6 }, (_, i) => ({ id: `h${i}`, title: `Aufgabe ${i + 1}`, moduleId: 'mat', dueDate: TODAY, done: false, createdAt: i })),
    exams: [{ id: 'e1', title: 'Vektoren', moduleId: 'mat', date: '2026-11-25', time: '09:00' }],
    links: [],
    sessions: [],
    lessons: [1, 2, 3, 4, 5].map((day) => ({ id: `l${day}`, dayOfWeek: day, start: '13:00', end: '14:30', moduleId: 'mat', room: 'A010' })),
  };
}

async function seed(page: Page, extra: Record<string, unknown> = {}) {
  await page.clock.install({ time: NOW });
  await page.addInitScript(
    ([json, more]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('studyhub_v1', json as string);
      for (const [k, v] of Object.entries(more as Record<string, unknown>)) localStorage.setItem(k, JSON.stringify(v));
    },
    [JSON.stringify(state()), extra] as const,
  );
}

const accent = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase());

test.describe('Desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('Eigene Akzentfarbe und Schriftgrösse bleiben nach dem Neuladen', async ({ page }) => {
    await seed(page);
    await page.goto('#/settings/appearance');
    const before = await accent(page);
    await page.getByLabel(/Eigene Akzentfarbe|Eigene Farbe/).first().evaluate((el: HTMLInputElement) => {
      el.value = '#b4236a';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect.poll(() => accent(page)).not.toBe(before);
    const own = await accent(page);
    const size = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const normal = await size();
    await page.getByRole('button', { name: 'Gross', exact: true }).click();
    await expect.poll(size).toBeGreaterThan(normal);
    await page.reload();
    await expect.poll(() => accent(page)).toBe(own);
    expect(await size()).toBeGreaterThan(normal);
  });

  test('Ganztägige Einträge bleiben kompakt und klappen auf', async ({ page }) => {
    await seed(page);
    await page.goto('#/calendar?view=week');
    const pills = page.locator('.allday-cell .ad-pill:visible');
    await expect(pills).toHaveCount(2);
    await page.getByRole('button', { name: '+4 weitere' }).click();
    await expect(pills).toHaveCount(6);
    await page.getByRole('button', { name: 'Weniger Einträge zeigen' }).click();
    await expect(pills).toHaveCount(2);
  });

  test('Zoom geht auch mit Knöpfen und lässt sich zurücksetzen', async ({ page }) => {
    await seed(page);
    await page.goto('#/calendar?view=week');
    const height = () => page.locator('.ev-block.lesson:visible').first().evaluate((el) => el.getBoundingClientRect().height);
    const zoom = page.getByRole('group', { name: 'Stundenhöhe' });
    await expect(zoom).toContainText('100 %');
    const before = await height();
    await zoom.getByRole('button', { name: 'Vergrössern' }).click();
    await expect.poll(height).toBeGreaterThan(before * 1.15);
    await zoom.getByRole('button', { name: /zurücksetzen/ }).click();
    await expect(zoom).toContainText('100 %');
    await expect.poll(async () => Math.abs((await height()) - before)).toBeLessThan(2);
  });

  test('Lektion zeigt Aufgaben und Prüfung, neue Hausaufgabe hat Fach und Termin', async ({ page }) => {
    await seed(page);
    await page.goto('#/calendar?view=week');
    await page.locator('.ev-block.lesson:visible').nth(2).click();
    const card = page.getByRole('dialog', { name: 'Lektion Mathematik' });
    await expect(card).toContainText('A010');
    await expect(card).toContainText('Vektoren');
    await card.getByRole('button', { name: 'Aufgabe 1 erledigen' }).click();
    await expect(card.getByRole('button', { name: 'Aufgabe 1 erledigen' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Hausaufgabe', exact: true }).click();
    await expect(card).toHaveCount(0);
    const form = page.getByRole('dialog');
    await expect(form).toContainText('MAT');
    await expect(form).toContainText('Do · morgen');
  });

  test('Lektion lässt sich mit der Tastatur öffnen und mit Escape schliessen', async ({ page }) => {
    await seed(page);
    await page.goto('#/calendar?view=week');
    await page.locator('.ev-block.lesson:visible').first().focus();
    await page.keyboard.press('Enter');
    const card = page.getByRole('dialog', { name: 'Lektion Mathematik' });
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
  });

  test('Klassischer Kalender: Klick öffnet die Lektion, Ziehen legt weiter etwas darüber', async ({ page }) => {
    await seed(page, { studyhub_calendar_experience: { mode: 'classic', migrated: true } });
    await page.goto('#/calendar?view=week');
    const lesson = page.locator('.block.lesson').first();
    await lesson.click();
    const card = page.getByRole('dialog', { name: 'Lektion Mathematik' });
    await expect(card).toContainText('Vektoren');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);
    await lesson.focus();
    await page.keyboard.press('Enter');
    await expect(card).toBeVisible();
    await page.keyboard.press('Escape');

    const box = (await lesson.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 6);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 40, { steps: 5 });
    await page.mouse.up();
    await expect(card).toHaveCount(0);
    await expect(page.getByRole('dialog')).toContainText('Lernzeit');
  });

  test('Alle Hauptseiten beginnen an derselben Kante', async ({ page }) => {
    await seed(page);
    let edge: number | null = null;
    for (const [path, name] of [['/', 'Heute'], ['/homework', 'Hausaufgaben'], ['/exams', 'Prüfungen'], ['/modules', 'Module'], ['/notes', 'Notizen'], ['/links', 'Links']]) {
      await page.goto(`#${path}`);
      const title = page.locator('main h1', { hasText: name });
      await expect(title).toBeVisible();
      const x = () => title.evaluate((el) => Math.round(el.getBoundingClientRect().x));
      edge ??= await x();
      await expect.poll(x, { message: name }).toBe(edge);
    }
  });
});

test('Tablet: der Kalender steht in der unteren Leiste', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await seed(page);
  await page.goto('#/');
  await page.locator('.tabbar').getByRole('link', { name: 'Kalender' }).click();
  await expect(page).toHaveURL(/#\/calendar/);
  await expect(page.locator('.tabbar').getByRole('link', { name: 'Kalender' })).toHaveAttribute('aria-current', 'page');
});

test.describe('Handy', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('Woche als Zeitraster: Lektion, freie Stunde, Tag und Liste', async ({ page }) => {
    await seed(page);
    await page.goto('#/calendar?view=week');
    const grid = page.locator('.phone-week');
    await expect(grid.getByRole('button', { name: /^Lektion, Mathematik/ })).toHaveCount(5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    await grid.getByRole('button', { name: /^Lektion, Mathematik/ }).first().tap();
    const sheet = page.getByRole('dialog', { name: 'Lektion Mathematik' });
    await expect(sheet).toContainText('Vektoren');
    await sheet.getByRole('button', { name: 'Schliessen' }).first().tap();
    await expect(sheet).toHaveCount(0);

    // The first tap marks the hour, the second opens the form.
    await grid.locator('.col').nth(1).tap({ position: { x: 20, y: 105 } });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await grid.getByRole('button', { name: /Neuer Eintrag, Dienstag.*10:00 bis 11:00/ }).tap();
    await expect(page.getByRole('dialog')).toContainText('Di · gestern');
    await page.getByRole('dialog').getByRole('button', { name: 'Schliessen' }).tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'Als Liste anzeigen' }).tap();
    await expect(page.getByRole('button', { name: 'Als Liste anzeigen' })).toHaveAttribute('aria-pressed', 'true');
    await expect(grid.locator('.gutter + .col')).toHaveCount(0);
    await page.getByRole('button', { name: 'Als Zeitraster anzeigen' }).tap();
    await grid.getByRole('button', { name: /Mittwoch, 18.*heute.*6 Hausaufgaben/ }).tap();
    await expect(page.getByRole('button', { name: 'Tag', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
});
