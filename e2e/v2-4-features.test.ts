/**
 * Study Hub 2.4: Heute (Jetzt / Tagesablauf / Demnächst), phone mode and the
 * desktop companion's browser preview.
 */
import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';
const COMPANION_URL = 'http://127.0.0.1:5174';

/** A realistic state relative to the real "today" (built inside the page). */
async function seed(page: Page, extra: Record<string, unknown> = {}, storageKey = 'studyhub_v1') {
  await page.addInitScript(
    ({ extra, storageKey }) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const day = (offset: number) => {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      const hw = (id: string, title: string, due: string, more = {}) => ({ id, title, moduleId: 'm-math', topicId: null, dueDate: due, done: false, recurrence: null, createdAt: 1, ...more });
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          schemaVersion: 1,
          modules: [{ id: 'm-math', code: 'MAT', title: 'Mathematik', programId: 'program-emvs', accent: '#2563eb' }],
          homework: [
            hw('hw-late', 'Erörterung Entwurf', day(-1), { estimateMinutes: 60 }),
            hw('hw-soon', 'Aufgaben S. 84', day(1), { estimateMinutes: 45 }),
            hw('hw-big', 'Formular bauen', day(4), { estimateMinutes: 90 }),
          ],
          exams: [{ id: 'ex-1', moduleId: 'm-math', title: 'Funktionen', date: day(5) }],
          lessons: [],
          sessions: [],
          checklistItems: [{ id: 'studied', text: 'studiert heute', kind: 'studied', order: 0 }],
          checklist: { date: null, checked: {} },
          ...extra,
        }),
      );
    },
    { extra, storageKey },
  );
}

test.describe('Heute', () => {
  test('suggests one next action with its reasons, and lets you skip or choose', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    const now = page.locator('section.now');
    await expect(now.getByRole('heading', { name: 'Erörterung Entwurf' })).toBeVisible();
    await expect(now).toContainText('Warum jetzt');
    await expect(now).toContainText('Seit gestern überfällig');

    await now.getByRole('button', { name: 'Nicht jetzt' }).click();
    await expect(now.getByRole('heading', { name: 'Aufgaben S. 84' })).toBeVisible();
    await expect(page.getByText('Für heute ausgeblendet')).toBeVisible();

    await now.getByRole('button', { name: 'Andere wählen' }).click();
    await now.getByRole('button', { name: /Formular bauen/ }).click();
    await expect(now.getByRole('heading', { name: 'Formular bauen' })).toBeVisible();
    await expect(now).toContainText('Von dir gewählt');
  });

  test('starting focus from the suggestion links the round to the task', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    await page.locator('section.now').getByRole('button', { name: 'Fokus starten' }).click();
    await expect(page).toHaveURL(/#\/focus/);
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_timer_v1') || 'null')?.link))
      .toEqual({ kind: 'homework', id: 'hw-late' });
  });

  test('shows the day line and what needs a decision in the next days', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    await expect(page.getByRole('heading', { name: 'Tagesablauf' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Demnächst' })).toBeVisible();
    const ahead = page.locator('.ahead');
    await expect(ahead.locator('.day')).toHaveCount(7);
    await expect(ahead).toContainText('Funktionen');
    await expect(ahead).toContainText('Noch keine Lernzeit geplant');
    // Homework stands in its own list, once, with a way to plan it.
    await expect(ahead).not.toContainText('Formular bauen');
    const row = page.locator('.today-hw li', { hasText: 'Formular bauen' });
    await row.hover();
    await row.getByRole('button', { name: /planen/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});

test.describe('Phone mode', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('turns on by itself on a phone: dock, command centre, back closes it', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    const dock = page.getByRole('navigation', { name: 'Hauptnavigation' });
    await expect(dock).toBeVisible();
    await expect(page.locator('.tabbar')).toHaveCount(0);
    await expect(page.locator('.fab')).toHaveCount(0);

    await dock.getByRole('button', { name: 'Schnellaktionen' }).click();
    const sheet = page.getByRole('dialog', { name: 'Schnellaktionen' });
    await expect(sheet).toBeVisible();
    for (const label of ['Hausaufgabe', 'Notiz', 'Lernzeit', 'Prüfung', 'Foto', 'Fokus']) {
      await expect(sheet.getByRole('button', { name: label, exact: true })).toBeVisible();
    }
    // The system back button closes the sheet instead of leaving the page.
    await page.goBack();
    await expect(sheet).toHaveCount(0);
    await expect(page).toHaveURL(/#\/$/);
  });

  test('command centre adds homework', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    await page.getByRole('button', { name: 'Schnellaktionen' }).click();
    await page.getByRole('dialog', { name: 'Schnellaktionen' }).getByRole('button', { name: 'Hausaufgabe', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Neue Hausaufgabe' }).getByLabel('Titel')).toBeVisible();
  });

  test('Aufgaben switches between homework and exams; Mehr reaches the rest', async ({ page }) => {
    await seed(page);
    await page.goto(BASE_URL);
    const dock = page.getByRole('navigation', { name: 'Hauptnavigation' });
    await dock.getByRole('link', { name: 'Aufgaben' }).click();
    await expect(page).toHaveURL(/#\/homework/);
    const tasks = page.getByRole('navigation', { name: 'Aufgaben' });
    await tasks.getByRole('link', { name: 'Prüfungen' }).click();
    await expect(page).toHaveURL(/#\/exams/);
    await expect(dock.getByRole('link', { name: 'Aufgaben' })).toHaveAttribute('aria-current', 'page');

    await dock.getByRole('button', { name: 'Mehr' }).click();
    await page.getByRole('dialog', { name: 'Mehr' }).getByRole('link', { name: 'Notizen' }).click();
    await expect(page).toHaveURL(/#\/notes/);
    await expect(page.getByRole('dialog', { name: 'Mehr' })).toHaveCount(0);
  });

  test('swiping a homework row right ticks it off; the ⋯ menu offers the same', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/homework`);
    const row = page.locator('[data-item-id="hw-soon"]');
    await expect(row).toBeVisible();
    await expect(row.getByRole('button', { name: 'Aktionen für Aufgaben S. 84' })).toBeVisible();
    await row.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const y = r.top + r.height / 2;
      const x0 = r.left + 60;
      const fire = (type: string, x: number) =>
        el.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: x, clientY: y, bubbles: true }));
      fire('pointerdown', x0);
      for (let i = 1; i <= 10; i++) fire('pointermove', x0 + i * 22);
      fire('pointerup', x0 + 220);
    });
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').homework.find((h: { id: string }) => h.id === 'hw-soon').done))
      .toBe(true);
  });

  test('can be turned off for this device', async ({ page }) => {
    await seed(page);
    await page.goto(`${BASE_URL}/#/settings/appearance`);
    await page.getByRole('group', { name: /Handy-Modus/ }).getByRole('button', { name: 'Aus' }).click();
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(0);
    await expect(page.locator('.tabbar')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('studyhub_mobile_mode'))).toBe('{"mode":"off"}');
  });
});

test.describe('Phone mode on a desktop', () => {
  test('stays off in a narrow desktop window unless switched on', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto(BASE_URL);
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toHaveCount(0);
    await page.evaluate(() => localStorage.setItem('studyhub_mobile_mode', JSON.stringify({ mode: 'on' })));
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' })).toBeVisible();
  });
});

test.describe('Desktop download page', () => {
  test('explains the app and offers a download or the release list', async ({ page }) => {
    await page.route('https://api.github.com/**', (route) =>
      route.fulfill({
        json: [
          {
            tag_name: 'companion-v1.0.0',
            published_at: '2026-12-02T10:00:00Z',
            html_url: 'https://github.com/EliasAslan/StudyHub/releases/tag/companion-v1.0.0',
            assets: [{ name: 'Study Hub_1.0.0_x64-setup.exe', size: 4_500_000, browser_download_url: 'https://github.com/EliasAslan/StudyHub/releases/download/companion-v1.0.0/Study.Hub_1.0.0_x64-setup.exe' }],
          },
        ],
      }),
    );
    await page.goto(`${BASE_URL}/#/desktop`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Bildschirmrand');
    const download = page.getByRole('link', { name: 'Für Windows herunterladen' });
    await expect(download).toHaveAttribute('href', /x64-setup\.exe$/);
    await expect(page.getByText('Version 1.0.0')).toBeVisible();
  });
});

test.describe('Desktop companion (browser preview)', () => {
  test('notch, pill, expanded and panel share the account data', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('studyhub_cloud_uid_v1', 'preview-user'));
    await seed(page, {}, 'companion-preview:studyhub_v1');
    await page.goto(COMPANION_URL);

    // Idle: only the notch; one fixed window for notch, pill and expanded.
    const notch = page.locator('.notch');
    await expect(notch).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__companionPreview.geometry.at(-1)?.width)).toBe(488);
    const box = (await page.locator('#app').boundingBox())!;
    const lastHit = () => page.evaluate(() => (window as any).__companionPreview.hit.at(-1));
    expect((await lastHit()).height).toBeLessThan(30);

    // Hover over the notch: the pill.
    await page.mouse.move(box.x + box.width / 2, box.y + 6);
    const pill = page.locator('.pill');
    await expect(pill).toContainText('Erörterung Entwurf');

    // Click: expanded, without resizing the window.
    await pill.getByRole('button', { name: /Öffnen/ }).click();
    await expect(page.getByText('Fällig in drei Tagen')).toBeVisible();
    expect(await page.evaluate(() => (window as any).__companionPreview.geometry.length)).toBe(1);
    // The mouse area hugs the shape: nothing invisible beside it catches clicks.
    const hit = await lastHit();
    expect(hit.height).toBeLessThan(box.height);
    expect(hit.width).toBeLessThan(box.width);
    expect(hit.width).toBeGreaterThanOrEqual(440);

    // Capture with the same words as Study Hub.
    const input = page.getByRole('textbox', { name: 'Hausaufgabe erfassen' });
    await input.fill('Vokabeln lernen morgen 20min');
    await expect(page.locator('.chips')).toContainText('20 Min');
    await input.press('Enter');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('companion-preview:studyhub_v1') || '{}').homework?.some((h: { title: string; estimateMinutes: number }) => h.title === 'Vokabeln lernen' && h.estimateMinutes === 20)))
      .toBe(true);
    // The website's own storage on this address stays untouched.
    expect(await page.evaluate(() => localStorage.getItem('studyhub_v1'))).toBeNull();

    // A click beside the expanded view goes to the app below: back to the pill. Buttons inside do not fold it.
    await page.getByRole('button', { name: 'Andere wählen' }).click();
    await expect(page.getByText('Fällig in drei Tagen')).toBeVisible();
    await page.mouse.click(box.x + 6, box.y + 300);
    await expect(pill).toBeVisible();

    // Three seconds without the pointer: the notch again.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 20);
    await expect(notch).toBeVisible({ timeout: 5000 });

    // A click outside (here: the stand-in desktop) also folds the expanded view.
    await page.mouse.move(box.x + box.width / 2, box.y + 6);
    await pill.getByRole('button', { name: /Öffnen/ }).click();
    await page.mouse.click(Math.max(2, box.x - 20), box.y + box.height + 20);
    await expect(pill).toBeVisible();

    // The header is the designated collapse area (after the short settle guard).
    await page.mouse.move(box.x + box.width / 2, box.y + 6);
    await pill.getByRole('button', { name: /Öffnen/ }).click();
    await expect(page.getByText('Fällig in drei Tagen')).toBeVisible();
    await page.waitForTimeout(300);
    await page.locator('header.head').first().click({ position: { x: 200, y: 8 } });
    await expect(pill).toBeVisible();

    // The large view keeps its own button.
    await pill.getByRole('button', { name: /Öffnen/ }).click();
    await page.getByRole('button', { name: 'Panel öffnen' }).click();
    await expect(page.getByRole('heading', { name: 'Aufgaben' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => (window as any).__companionPreview.geometry.at(-1)?.width)).toBe(1060);
    await page.getByRole('button', { name: 'Einstellungen' }).click();
    await expect(page.getByText('Mit Windows starten')).toBeVisible();
    await page.getByRole('button', { name: 'Verkleinern' }).click();
    await expect(pill).toBeVisible();
  });

  test('asks to sign in when the app is not linked to an account', async ({ page }) => {
    await page.goto(COMPANION_URL);
    const box = (await page.locator('#app').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + 6);
    await expect(page.locator('.pill')).toContainText('Study Hub verbinden');
    await page.locator('.pill').getByRole('button', { name: /Öffnen/ }).click();
    await expect(page.getByRole('heading', { name: 'Mit Study Hub verbinden' })).toBeVisible();
  });
});
