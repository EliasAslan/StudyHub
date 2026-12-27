/** Messages: nothing is drawn while there are none, and a message can be closed. */
import { test, expect } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';

for (const phone of [false, true]) {
  test(`no empty message box covers the page (${phone ? 'phone' : 'desktop'})`, async ({ page }) => {
    await page.setViewportSize(phone ? { width: 390, height: 844 } : { width: 1440, height: 900 });
    if (phone) await page.addInitScript(() => localStorage.setItem('studyhub_mobile_mode', JSON.stringify({ mode: 'on' })));
    await page.goto(`${BASE_URL}/#/`);
    const region = page.getByRole('region', { name: 'Meldungen' });
    await expect(region).toHaveCount(1);
    expect(await region.evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(0);
    await page.keyboard.press('Alt+s');
    await expect(region.getByText('Gespeichert')).toBeVisible();
    await region.getByRole('button', { name: 'Meldung schliessen' }).click();
    await expect.poll(() => region.evaluate((el) => (el as HTMLElement).offsetHeight)).toBe(0);
  });
}
