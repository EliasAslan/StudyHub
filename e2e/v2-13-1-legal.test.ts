/**
 * Study Hub 2.13.1: the privacy policy and terms are reachable from the app
 * (settings overview, sign-in, calendar connections).
 */
import { test, expect } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';

test('settings overview links to Datenschutz and Nutzungsbedingungen', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings`);
  const links = page.locator('#settings-overview .legal-links');
  await expect(links.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/datenschutz.html');
  await expect(links.getByRole('link', { name: 'Nutzungsbedingungen' })).toHaveAttribute('href', '/nutzungsbedingungen.html');
  for (const path of ['/datenschutz.html', '/nutzungsbedingungen.html']) {
    const res = await page.request.get(`${BASE_URL}${path}`);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain('Study Hub');
  }
});

test('calendar connections point to the privacy policy', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/schedule`);
  const foot = page.locator('p.foot', { hasText: 'Kalender «Study Hub»' });
  await expect(foot).toContainText('übernimmt Study Hub das beim nächsten Abgleich');
  await expect(foot.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/datenschutz.html');
});

test('sign-in shows where the terms and privacy policy are', async ({ page }) => {
  await page.goto(`${BASE_URL}/#/settings/data`);
  const note = page.locator('.legal-note');
  test.skip((await page.locator('.auth-form').count()) === 0, 'Cloud is not configured in this build');
  await expect(note.getByRole('link', { name: 'Nutzungsbedingungen' })).toBeVisible();
  await page.getByRole('button', { name: 'Konto erstellen' }).first().click();
  await expect(note).toContainText('Mit dem Konto gelten die');
});
