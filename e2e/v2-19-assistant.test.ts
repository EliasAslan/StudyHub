/**
 * Study Hub 2.19.0: the assistant keeps its conversations, goes on working
 * while another page is open, and reads and changes the events of a connected
 * Google calendar. The provider and Google are mocked.
 */

import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';
const API = 'http://localhost:3001/v1';

const call = (id: string, name: string, args: object) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });
const calls = (...tool_calls: object[]) => ({ choices: [{ finish_reason: 'tool_calls', message: { role: 'assistant', content: null, tool_calls } }] });
const says = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });

function dayKey(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function setup(page: Page, { google = false } = {}) {
  await page.addInitScript(
    ([withGoogle]) => {
      if (localStorage.getItem('seeded')) return;
      localStorage.setItem('seeded', '1');
      localStorage.setItem('studyhub_ai_v1', JSON.stringify({ enabled: true, provider: 'custom', providers: { custom: { baseUrl: 'http://localhost:3001/v1', model: 'test' } } }));
      if (!withGoogle) return;
      const link = { connected: true, calendarId: 'sh', mapping: {}, include: { sessions: true, exams: true, homework: true } };
      localStorage.setItem('studyhub_calendar_links_v1', JSON.stringify({ google: link }));
      sessionStorage.setItem('studyhub_google_token_v1', JSON.stringify({ value: 'token', expiresAt: Date.now() + 3600_000 }));
    },
    [google],
  );
  await page.route(`${API}/models`, (route) => route.fulfill({ json: { data: [{ id: 'test' }] } }));
}

/** Answer the chat requests one after the other; returns what was sent. */
async function script(page: Page, replies: (object | (() => Promise<object>))[]) {
  const bodies: any[] = [];
  await page.route(`${API}/chat/completions`, async (route) => {
    bodies.push(route.request().postDataJSON());
    const next = replies.shift() || says('Ende.');
    await route.fulfill({ json: typeof next === 'function' ? await next() : next });
  });
  return bodies;
}

async function send(page: Page, text: string) {
  await page.getByLabel('Frage an den Assistenten').fill(text);
  await page.getByLabel('Frage an den Assistenten').press('Enter');
}

async function mockGoogle(page: Page) {
  const events: any[] = [
    { id: 'g1', status: 'confirmed', summary: 'Zahnarzt', location: 'Bern', start: { dateTime: new Date(`${dayKey(1)}T14:00:00`).toISOString() }, end: { dateTime: new Date(`${dayKey(1)}T15:00:00`).toISOString() } },
  ];
  const writes: any[] = [];
  await page.route('https://www.googleapis.com/calendar/v3/**', (route) => {
    const request = route.request();
    const url = request.url();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.includes('/users/me/calendarList')) {
      return route.fulfill({ headers: cors, json: { items: [{ id: 'ich@example.com', summary: 'Privat', primary: true, accessRole: 'owner', selected: true }] } });
    }
    const own = decodeURIComponent(url).includes('/ich@example.com/');
    if (request.method() === 'GET') return route.fulfill({ headers: cors, json: { items: own ? events : [] } });
    const body = request.postDataJSON?.() ?? null;
    writes.push({ method: request.method(), url, body });
    if (request.method() === 'POST' && own) events.push({ id: 'g2', status: 'confirmed', ...body });
    if (request.method() === 'DELETE') events.splice(events.findIndex((e) => url.includes(e.id)), 1);
    if (request.method() === 'PATCH') Object.assign(events.find((e) => url.includes(e.id)) || {}, body);
    return route.fulfill({ headers: cors, json: { id: 'g2' } });
  });
  return writes;
}

test.describe('assistant 2.19.0', () => {
  test('the chat stays after leaving the page and after a reload', async ({ page }) => {
    await setup(page);
    const bodies = await script(page, [says('Hier sind **drei** Tipps:\n\n- Eins\n- Zwei'), says('Gern.')]);
    await page.goto(`${BASE_URL}/#/assistant`);
    await send(page, 'Gib mir Lerntipps');
    await expect(page.locator('.bubble.assistant strong')).toHaveText('drei');
    await expect(page.locator('.bubble.assistant li')).toHaveCount(2);

    await page.getByLabel('Frage an den Assistenten').fill('halb getippt');
    await page.goto(`${BASE_URL}/#/homework`);
    await expect(page.getByLabel('Frage an den Assistenten')).toHaveCount(0);
    await page.goto(`${BASE_URL}/#/assistant`);
    await expect(page.getByText('Gib mir Lerntipps')).toBeVisible();
    await expect(page.getByLabel('Frage an den Assistenten')).toHaveValue('halb getippt');

    await page.reload();
    await expect(page.getByText('Gib mir Lerntipps')).toBeVisible();
    await send(page, 'Danke');
    await expect(page.getByText('Gern.')).toBeVisible();
    expect(bodies[1].messages.map((m: any) => m.content)).toContain('Gib mir Lerntipps');
  });

  test('earlier chats can be opened again and deleted', async ({ page }) => {
    await setup(page);
    await script(page, [says('Antwort A'), says('Antwort B')]);
    await page.goto(`${BASE_URL}/#/assistant`);
    await send(page, 'Erste Frage');
    await expect(page.getByText('Antwort A')).toBeVisible();
    await page.getByRole('button', { name: 'Neu', exact: true }).click();
    await expect(page.getByText('Antwort A')).toHaveCount(0);
    await send(page, 'Zweite Frage');
    await expect(page.getByText('Antwort B')).toBeVisible();

    await page.getByRole('button', { name: 'Verlauf' }).click();
    await page.getByRole('button', { name: /^Erste Frage/ }).click();
    await expect(page.getByText('Antwort A')).toBeVisible();
    await page.getByRole('button', { name: 'Verlauf' }).click();
    await page.getByRole('button', { name: 'Chat «Erste Frage» löschen' }).click();
    await expect(page.getByText('Antwort A')).toHaveCount(0);
    await page.getByRole('button', { name: 'Alle löschen' }).click();
    await page.getByRole('button', { name: 'Wirklich alle löschen?' }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('studyhub_ai_chats_v1'))).toBeNull();
  });

  test('works on while another page is open and says when it is done', async ({ page }) => {
    await setup(page);
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await script(page, [
      async () => {
        await gate;
        return calls(call('a', 'create_item', { type: 'homework', fields: { title: 'Vokabeln lernen' } }));
      },
      says('Ist eingetragen.'),
    ]);
    await page.goto(`${BASE_URL}/#/assistant`);
    await send(page, 'Trag Vokabeln ein');
    await expect(page.getByText('arbeitet…')).toBeVisible();
    await page.goto(`${BASE_URL}/#/homework`);
    release();
    await expect(page.getByText('Der Assistent hat geantwortet.')).toBeVisible();
    await expect(page.getByText('Vokabeln lernen').first()).toBeVisible();
    await page.getByRole('button', { name: 'Ansehen' }).click();
    await expect(page.getByText('Ist eingetragen.')).toBeVisible();
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(page.getByText('Rückgängig gemacht.')).toBeVisible();
  });

  test('reads, adds, changes and deletes Google events', async ({ page }) => {
    await setup(page, { google: true });
    const writes = await mockGoogle(page);
    const id = 'google:ich@example.com:g1';
    const bodies = await script(page, [
      calls(call('a', 'get_agenda', {})),
      says('Morgen um 14 Uhr ist der Zahnarzt.'),
      calls(call('b', 'create_item', { type: 'event', fields: { title: 'Kino', date: dayKey(2), start: '20:00', end: '22:00' } })),
      says('Kino steht.'),
      calls(call('c', 'update_item', { type: 'event', id, fields: { start: '16:00' } })),
      says('Verschoben.'),
      calls(call('d', 'delete_item', { type: 'event', id })),
      says('Gelöscht.'),
    ]);
    await page.goto(`${BASE_URL}/#/assistant`);
    await send(page, 'Welche Termine aus Google habe ich?');
    await expect(page.getByText('Morgen um 14 Uhr ist der Zahnarzt.')).toBeVisible();
    expect(bodies[0].messages[0].content).toContain('Verbunden: Google Kalender');
    const agenda = JSON.parse(bodies[1].messages.at(-1).content);
    expect(agenda.days[1].events[0]).toMatchObject({ id, title: 'Zahnarzt', start: '14:00', end: '15:00', calendar: 'Privat', location: 'Bern' });

    await send(page, 'Trag Kino ein');
    await expect(page.getByText('Kino steht.')).toBeVisible();
    const own = () => writes.filter((w) => decodeURIComponent(w.url).includes('/ich@example.com/'));
    expect(own()[0]).toMatchObject({ method: 'POST', body: { summary: 'Kino', start: { dateTime: new Date(`${dayKey(2)}T20:00:00`).toISOString() } } });

    await send(page, 'Zahnarzt auf 16 Uhr');
    await expect(page.getByText('Diese Änderung ausführen?')).toBeVisible();
    expect(own()).toHaveLength(1);
    // The question is still there after a look at the calendar.
    await page.goto(`${BASE_URL}/#/calendar`);
    await page.goto(`${BASE_URL}/#/assistant`);
    await page.getByRole('button', { name: 'Ausführen' }).click();
    await expect(page.getByText('Verschoben.')).toBeVisible();
    expect(own()[1]).toMatchObject({ method: 'PATCH', body: { summary: 'Zahnarzt', end: { dateTime: new Date(`${dayKey(1)}T17:00:00`).toISOString() } } });

    await send(page, 'Lösch den Zahnarzt');
    await page.getByRole('button', { name: 'Ausführen' }).click();
    await expect(page.getByText('Gelöscht.')).toBeVisible();
    expect(own()[2].method).toBe('DELETE');
  });

  test('reads a PDF attached to a module and controls the app', async ({ page, browser }) => {
    await setup(page);
    const printer = await browser.newPage();
    await printer.setContent('<h1>Kettenregel und Produktregel</h1>');
    const pdf = await printer.pdf();
    await printer.close();
    await page.addInitScript(() => {
      if (localStorage.getItem('studyhub_v1')) return;
      const module = { id: 'm1', programId: 'program-emvs', code: 'MATH', title: 'Mathematik', accent: '#4f46e5', order: 0, attachments: [], createdAt: 1, updatedAt: 1 };
      localStorage.setItem('studyhub_v1', JSON.stringify({ schemaVersion: 1, modules: [module] }));
    });
    await page.goto(`${BASE_URL}/#/module/m1/files`);
    await page.locator('input[type=file]').first().setInputFiles({ name: 'Skript.pdf', mimeType: 'application/pdf', buffer: pdf });
    await expect(page.getByText('Skript.pdf').first()).toBeVisible();

    const bodies = await script(page, [
      calls(call('a', 'read_file', { type: 'module', id: 'm1' }), call('b', 'control_focus', { action: 'start', minutes: 30 }), call('c', 'update_item', { type: 'settings', id: 'settings', fields: { theme: 'dark' } })),
      says('Es geht um die Kettenregel.'),
    ]);
    await page.goto(`${BASE_URL}/#/assistant`);
    await send(page, 'Worum geht es im Skript?');
    await expect(page.getByText('Es geht um die Kettenregel.')).toBeVisible();
    const results = bodies[1].messages.filter((m: any) => m.role === 'tool').map((m: any) => JSON.parse(m.content));
    expect(results[0].text).toContain('Kettenregel und Produktregel');
    expect(results[1]).toMatchObject({ ok: true, status: 'running' });
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });
});
