/**
 * Study Hub 2.14.0: Google events show their calendar, reminders and guests
 * like Google Calendar; calendars can be hidden; "Termin" in quick add.
 * Uses events Study Hub already read (stored), so no Google account is needed.
 */
import { test, expect, type Page } from '@playwright/test';
import { useClassicCalendar } from './classicCalendar';

const BASE_URL = 'http://127.0.0.1:5173';

const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function seed(page: Page) {
  const now = new Date();
  const day = key(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 0);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 15, 0);
  const main = { id: 'me@example.com', name: 'Niklas', color: '#039be5', primary: true, writable: true, selected: true, defaultReminders: [{ method: 'popup', minutes: 30 }] };
  const hol = { id: 'holiday@group.v.calendar.google.com', name: 'Feiertage', color: '#0b8043', primary: false, writable: false, selected: true, defaultReminders: [] };
  const base = { provider: 'google', source: 'Google', colorId: '', description: '', location: '', free: false, visibility: 'default', recurring: false, organizer: '', link: '' };
  const meeting = {
    ...base,
    eventId: 'e1',
    calendarId: main.id,
    calendarName: main.name,
    calendarColor: main.color,
    color: main.color,
    title: 'Projektmeeting',
    editable: true,
    deletable: true,
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 60 }] },
    defaultReminders: main.defaultReminders,
    guests: [{ email: 'anna@example.com', name: 'Anna', status: 'tentative' }],
    start: 14 * 60,
    end: 15 * 60,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
  const holiday = { ...base, eventId: 'h1', calendarId: hol.id, calendarName: hol.name, calendarColor: hol.color, color: hol.color, title: 'Testfeiertag', allDay: true, date: day, endDate: day, editable: false, deletable: false, reminders: { useDefault: true, overrides: [] }, defaultReminders: [], guests: [] };
  const busy = { fetchedAt: Date.now(), byDate: { [day]: [meeting] }, allDay: { [day]: [holiday] }, calendars: { google: [main, hol] } };
  const links = {
    google: { connected: true, calendarId: 'sh', mapping: {}, lastPushAt: Date.now(), lastError: '', pending: false, needsConfirm: false, include: { sessions: true, exams: true, homework: true } },
    outlook: { connected: false },
  };
  const data = { schemaVersion: 1, modules: [], homework: [], exams: [], lessons: [], sessions: [], notes: [] };
  await page.addInitScript(
    ([json, l, b]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('studyhub_v1', json);
      localStorage.setItem('studyhub_calendar_links_v1', l);
      localStorage.setItem('studyhub_calendar_busy_v1', b);
    },
    [JSON.stringify(data), JSON.stringify(links), JSON.stringify(busy)],
  );
}

test.describe('Google-Termine wie in Google', () => {
  test.beforeEach(async ({ page }) => {
    await useClassicCalendar(page);
    await page.setViewportSize({ width: 1400, height: 900 });
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar?view=week`);
  });

  test('Termin zeigt Kalender, Erinnerungen und Gäste', async ({ page }) => {
    await page.getByRole('button', { name: /Projektmeeting/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
    await expect(dialog.getByText('Aus Google Kalender · Niklas')).toBeVisible();
    await expect(dialog.getByLabel('Wie viel vorher')).toHaveValue('1');
    await expect(dialog.getByLabel('Einheit')).toHaveValue('hours');
    await expect(dialog.getByText('Vielleicht')).toBeVisible();
    await dialog.getByRole('button', { name: 'Benachrichtigung hinzufügen' }).click();
    await expect(dialog.getByLabel('Wie viel vorher')).toHaveCount(2);
    await dialog.getByLabel('Gast per E-Mail hinzufügen').fill('kein-mail');
    await dialog.getByRole('button', { name: 'Hinzufügen', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('keine E-Mail-Adresse');
  });

  test('Feiertage sind nur lesbar und lassen sich ausblenden', async ({ page }) => {
    await page.getByRole('button', { name: /Testfeiertag/ }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Termin' });
    await expect(dialog.getByText('nur ansehen kannst')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Löschen' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Schliessen' }).last().click();
    await page.getByText('Feiertage', { exact: true }).click();
    await expect(page.getByRole('button', { name: /Testfeiertag/ })).toHaveCount(0);
    await page.getByText('Feiertage', { exact: true }).click();
    await expect(page.getByRole('button', { name: /Testfeiertag/ }).first()).toBeVisible();
  });

  test('«Termin» in der Schnellerfassung liest Tag und Zeit aus dem Titel', async ({ page }) => {
    const sent: any[] = [];
    await page.route('https://www.googleapis.com/**', (route) => {
      if (route.request().method() === 'POST') sent.push({ url: route.request().url(), body: route.request().postDataJSON() });
      return route.fulfill({ json: { id: 'new', items: [] } });
    });
    await page.evaluate(() => sessionStorage.setItem('studyhub_google_token_v1', JSON.stringify({ value: 'test', expiresAt: Date.now() + 3_600_000 })));
    await page.reload();
    await expect(page.locator('.planner')).toBeVisible();
    await page.keyboard.press('c');
    const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await card.getByRole('button', { name: 'Termin', exact: true }).click();
    await expect(card.getByRole('button', { name: 'Kalender: Niklas' })).toBeVisible();
    await expect(card.getByRole('button', { name: /^Erinnerung/ })).toBeVisible();
    await card.getByRole('textbox', { name: 'Titel' }).click();
    await page.keyboard.type('Zahnarzt morgen 14-15 Uhr');
    await page.keyboard.press('Enter');
    await expect(card).toHaveCount(0);
    const event = sent.find((s) => s.body?.summary === 'Zahnarzt');
    expect(event.url).toContain(encodeURIComponent('me@example.com'));
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    expect(new Date(event.body.start.dateTime).toString()).toContain(`${tomorrow.toDateString()} 14:00`);
    expect(new Date(event.body.end.dateTime).toString()).toContain('15:00');
  });
});

test.describe('Google-Termine im Arbeitsbereich', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 900 });
    await seed(page);
    await page.goto(`${BASE_URL}/#/calendar`);
    await expect(page.locator('.timeline-shell')).toBeVisible();
  });

  test('Termin öffnet denselben Dialog, Kalender lassen sich ausblenden', async ({ page }) => {
    await page.locator('.ev-block.external', { hasText: 'Projektmeeting' }).click();
    const dialog = page.getByRole('dialog', { name: 'Termin bearbeiten' });
    await expect(dialog.getByText('Aus Google Kalender · Niklas')).toBeVisible();
    await expect(dialog.getByText('Vielleicht')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('.ad-pill', { hasText: 'Testfeiertag' })).toBeVisible();
    await page.getByText('Feiertage', { exact: true }).click();
    await expect(page.locator('.ad-pill', { hasText: 'Testfeiertag' })).toHaveCount(0);
    await page.getByText('Externe Kalender', { exact: true }).click();
    await expect(page.locator('.ev-block.external')).toHaveCount(0);
  });

  test('Ziehen verschiebt den Termin bei Google, ohne Gäste anzuschreiben', async ({ page }) => {
    const sent: { url: string; body: any }[] = [];
    await page.route('https://www.googleapis.com/**', (route) => {
      // Reading fails, so the stored events stay: an empty answer would drop the all-day row mid-drag.
      if (route.request().method() === 'GET') return route.abort();
      if (route.request().method() === 'PATCH') sent.push({ url: route.request().url(), body: route.request().postDataJSON() });
      return route.fulfill({ json: { id: 'e1', items: [] } });
    });
    await page.evaluate(() => sessionStorage.setItem('studyhub_google_token_v1', JSON.stringify({ value: 'test', expiresAt: Date.now() + 3_600_000 })));
    await page.reload();
    await expect(page.locator('.timeline-shell')).toBeVisible();
    const block = page.locator('.ev-block.external', { hasText: 'Projektmeeting' });
    const box = (await block.boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 25);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 55, { steps: 4 });
    await page.waitForTimeout(100);
    // A slow device: no frame is painted between the last move and letting go.
    await page.evaluate(() => { window.requestAnimationFrame = () => 1; });
    await page.mouse.move(box.x + 30, box.y + 85, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].url).toContain('sendUpdates=none');
    expect(sent[0].body.attendees).toBeUndefined();
    expect(new Date(sent[0].body.start.dateTime).toString()).toContain('15:00');
    expect(new Date(sent[0].body.end.dateTime).toString()).toContain('16:00');
    await expect(page.getByRole('button', { name: 'Rückgängig' })).toBeVisible();
  });

  test('ein Termin kann trotz Google nur in Study Hub bleiben', async ({ page }) => {
    await page.keyboard.press('c');
    const card = page.getByRole('dialog', { name: 'Schnell erfassen' });
    await card.getByRole('button', { name: 'Termin', exact: true }).click();
    await card.getByRole('button', { name: 'Kalender: Niklas' }).click();
    await page.getByRole('option', { name: 'Study Hub' }).click();
    await expect(card.getByRole('button', { name: /^Erinnerung/ })).toHaveCount(0);
    await card.getByRole('textbox', { name: 'Titel' }).click();
    await page.keyboard.type('Training');
    await page.keyboard.press('Enter');
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').sessions))
      .toMatchObject([{ title: 'Training', external: { type: 'appointment' } }]);
  });
});
