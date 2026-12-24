/**
 * Plain appointments («Termin») from every create menu, in both calendars and
 * on the phone, without a connected Google account.
 */
import { test, expect, type Page } from '@playwright/test';

const DAY = '2026-12-22'; // Tuesday

async function start(page: Page, mode: 'workspace' | 'classic', size = { width: 1440, height: 900 }) {
  await page.clock.setFixedTime(new Date(`${DAY}T10:00:00`));
  await page.setViewportSize(size);
  await page.addInitScript((m) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('studyhub_calendar_experience', JSON.stringify({ mode: m, migrated: true }));
    localStorage.setItem('studyhub_v1', JSON.stringify({ schemaVersion: 1, modules: [{ id: 'ma', code: 'MA', title: 'Mathematik' }], homework: [], exams: [], lessons: [], notes: [],
      sessions: [{ id: 's1', title: 'Analysis', date: '2026-12-23', start: '10:00', minutes: 60, status: 'planned' }] }));
  }, mode);
  await page.goto('http://127.0.0.1:5173/#/calendar?view=week');
}
const saved = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('studyhub_v1') || '{}').sessions || []).filter((s: { id: string }) => s.id !== 's1'));
const quick = (page: Page) => page.getByRole('dialog', { name: 'Schnell erfassen' });

for (const mode of ['workspace', 'classic'] as const) {
  test(`${mode}: menu, quick card, details, edit, delete and undo`, async ({ page }) => {
    await start(page, mode);
    if (mode === 'classic') {
      await page.keyboard.press('c');
      await quick(page).getByRole('button', { name: 'Termin' }).click();
    } else {
      await page.getByRole('button', { name: 'Neuer Eintrag' }).click();
      await page.getByRole('menuitem', { name: 'Termin' }).click();
      await expect(quick(page).getByRole('button', { name: 'Termin' })).toHaveAttribute('aria-pressed', 'true');
    }
    // Nothing of school in it, and nothing that needs Google.
    await expect(quick(page).getByRole('button', { name: /^(Fach|Kalender(?! öffnen)|Erinnerung)/ })).toHaveCount(0);
    await expect(quick(page).getByRole('button', { name: 'Gäste' })).toHaveCount(0);
    await quick(page).getByRole('textbox', { name: 'Titel' }).click();
    await page.keyboard.type('Zahnarzt 14:00-15:30');
    await quick(page).getByRole('button', { name: 'Ort' }).click();
    await page.keyboard.type('Bahnhofstrasse 1');
    await quick(page).getByRole('button', { name: 'Speichern' }).click();
    await expect.poll(() => saved(page)).toMatchObject([{ title: 'Zahnarzt', date: DAY, start: '14:00', minutes: 90, external: { type: 'appointment', location: 'Bahnhofstrasse 1' } }]);

    const block = page.locator(mode === 'workspace' ? '.ev-block' : '.block.session').filter({ hasText: 'Zahnarzt' });
    await expect(block).toBeVisible();
    await block.click({ position: { x: 12, y: 14 } });
    const peek = page.getByRole('dialog', { name: 'Zahnarzt' });
    await expect(peek).toContainText('Bahnhofstrasse 1');
    await expect(peek.getByRole('button', { name: 'Erledigt' })).toHaveCount(0);
    await expect(peek.getByRole('button', { name: 'Fokus' })).toHaveCount(0);
    await peek.getByRole('button', { name: 'Bearbeiten' }).click();

    const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
    await dialog.getByLabel('Titel').fill('Zahnarzt Kontrolle');
    await dialog.getByLabel('Ganztägig').check();
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect.poll(() => saved(page)).toMatchObject([{ title: 'Zahnarzt Kontrolle', start: '', external: { location: 'Bahnhofstrasse 1' } }]);

    const tag = page.locator(mode === 'workspace' ? '.ad-pill.appointment' : '.tag.appointment');
    await tag.click();
    await page.getByRole('dialog', { name: 'Zahnarzt Kontrolle' }).getByRole('button', { name: 'Löschen' }).click();
    await expect(page.getByText('Termin gelöscht')).toBeVisible();
    await expect.poll(() => saved(page)).toEqual([]);
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect.poll(() => saved(page)).toHaveLength(1);
  });
}

test('workspace: right click, «Mehr Optionen» and the filter', async ({ page }) => {
  await start(page, 'workspace');
  await page.locator(`.day-col[data-day-key="${DAY}"]`).click({ button: 'right', position: { x: 40, y: 300 } });
  await page.getByRole('menuitem', { name: /^Termin ab/ }).click();
  await expect(quick(page).getByRole('textbox', { name: 'Titel' })).toBeFocused();
  await page.keyboard.type('Training 18:00-19:00');
  await quick(page).getByRole('button', { name: 'Mehr Optionen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Neuer Termin' });
  await expect(dialog.getByLabel('Titel')).toHaveValue('Training');
  await expect(dialog.getByRole('textbox', { name: 'Ende', exact: true })).toHaveValue('19:00');
  await dialog.getByRole('textbox', { name: 'Beginn', exact: true }).fill('19:30');
  await dialog.getByRole('textbox', { name: 'Beginn', exact: true }).press('Tab');
  await expect(dialog.getByRole('textbox', { name: 'Ende', exact: true })).toHaveValue('20:30');
  await dialog.getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(() => saved(page)).toMatchObject([{ title: 'Training', date: DAY, start: '19:30', minutes: 60 }]);
  const block = page.locator('.ev-block').filter({ hasText: 'Training' });
  await expect(block).toHaveCount(1);
  await page.getByRole('switch', { name: 'Lernzeiten' }).click();
  await expect(block).toHaveCount(1);
  await page.getByRole('switch', { name: 'Termine' }).click();
  await expect(block).toHaveCount(0);
});

test('phone: the menu adds a Termin', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('studyhub_mobile_mode', JSON.stringify('on')));
  await start(page, 'classic', { width: 390, height: 844 });
  await page.getByRole('button', { name: 'Eintrag erfassen' }).click();
  await page.getByRole('menuitem', { name: 'Termin' }).click();
  await quick(page).getByRole('textbox', { name: 'Titel' }).click();
  await page.keyboard.type('Coiffeur 16:00');
  const box = (await quick(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await quick(page).getByRole('button', { name: 'Speichern' }).click();
  await expect.poll(() => saved(page)).toMatchObject([{ title: 'Coiffeur', start: '16:00', external: { type: 'appointment' } }]);
});
