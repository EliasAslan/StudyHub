/**
 * The AI assistant with tools: provider setup with an encrypted key, real
 * changes to Study Hub data, confirmation before deletes, undo, and the
 * fallback for models without tool calling. The provider is mocked.
 */

import { test, expect, type Page, type Route } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';
const API = 'http://localhost:3001/v1';
const KEY = 'freellmapi-test-key-1234';

const SEED = {
  schemaVersion: 1,
  programs: [{ id: 'program-emvs', name: 'EMVs', code: 'EMVs', accent: '#4f46e5', order: 0, createdAt: 1, updatedAt: 1 }],
  modules: [{ id: 'mod-math', programId: 'program-emvs', code: 'MATH', title: 'Mathematik', accent: '#4f46e5', order: 0, createdAt: 1, updatedAt: 1 }],
  topics: [],
  notes: [],
  homework: [],
  exams: [{ id: 'exam-old', moduleId: 'mod-math', title: 'Alte Probe', date: '2030-01-15', notes: '', topicIds: [], createdAt: 1, updatedAt: 1 }],
  links: [],
  lessons: [],
  sessions: [],
  checklistItems: [{ id: 'studied', text: 'studiert heute', kind: 'studied', order: 0, createdAt: 1, updatedAt: 1 }],
  checklist: { date: null, checked: {} },
  tombstones: [],
  settings: { theme: 'light', accent: 'blue', currentProgramId: 'program-emvs', changeCount: 0, freeDays: [], updatedAt: 0 },
};

function toolCall(id: string, name: string, args: object) {
  return { id, type: 'function', function: { name, arguments: JSON.stringify(args) } };
}

function reply(message: object) {
  return { choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: null, ...message } }] };
}

async function setup(page: Page, models = [{ id: 'auto', supported_parameters: ['tools'], execution_status: 'ready' }]) {
  await page.addInitScript((state) => {
    localStorage.setItem('studyhub_v1', JSON.stringify(state));
    if (!localStorage.getItem('studyhub_ai_v1')) {
      localStorage.setItem('studyhub_ai_v1', JSON.stringify({ enabled: true, provider: 'freellmapi' }));
    }
  }, SEED);
  const auth: string[] = [];
  await page.route(`${API}/models`, (route: Route) => {
    auth.push(route.request().headers().authorization || '');
    return route.fulfill({ json: { object: 'list', data: models } });
  });
  return auth;
}

async function saveKey(page: Page) {
  await page.goto(`${BASE_URL}/#/settings/ai`);
  await page.getByLabel('API-Schlüssel').fill(KEY);
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText('Gespeichert …1234')).toBeVisible();
  await expect(page.getByText(/Verbunden · 1 Modelle/)).toBeVisible();
}

test.describe('AI assistant with tools', () => {
  test('stays off by default; turning it off keeps the provider setup', async ({ page }) => {
    await page.goto(`${BASE_URL}/#/settings/ai`);
    await expect(page.getByRole('heading', { name: 'KI-Assistent', level: 2 })).toBeVisible();
    const toggle = page.getByLabel('KI-Assistent verwenden');
    await expect(toggle).not.toBeChecked();
    await expect(page.getByRole('link', { name: 'Assistent', exact: true })).toHaveCount(0);

    await toggle.check();
    await page.getByLabel('Anbieter').selectOption('openrouter');
    await page.getByRole('button', { name: 'Zugang hinzufügen' }).click();
    const connection = page.getByRole('list', { name: 'KI-Zugänge' }).getByRole('button', { name: /OpenRouter/ });
    await expect(connection).toBeVisible();
    await toggle.uncheck();
    await expect(connection).toHaveCount(0);
    await toggle.check();
    await expect(connection).toBeVisible();
  });

  test('keeps the key out of localStorage and sends it only to the provider', async ({ page }) => {
    const auth = await setup(page);
    await saveKey(page);
    expect(auth.at(-1)).toBe(`Bearer ${KEY}`);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(stored).not.toContain(KEY);
    expect(stored).not.toContain('1234');
  });

  test('works with Claude and its own message format', async ({ page }) => {
    await setup(page);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    const headers: Record<string, string>[] = [];
    const bodies: any[] = [];
    await page.route('https://api.anthropic.com/v1/**', (route) => {
      const request = route.request();
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      headers.push(request.headers());
      if (request.url().includes('/models')) {
        return route.fulfill({ headers: cors, json: { data: [{ id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }] } });
      }
      bodies.push(request.postDataJSON());
      return route.fulfill({
        headers: cors,
        json:
          bodies.length === 1
            ? {
                stop_reason: 'tool_use',
                content: [
                  { type: 'thinking', thinking: '', signature: 'sig' },
                  { type: 'tool_use', id: 't1', name: 'create_item', input: { type: 'exam', fields: { title: 'Claude-Prüfung', date: '2030-02-08', moduleId: 'MATH' } } },
                ],
              }
            : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ist eingetragen.' }] },
      });
    });
    await page.goto(`${BASE_URL}/#/settings/ai`);
    await page.getByLabel('Anbieter').selectOption('anthropic');
    await page.getByRole('button', { name: 'Zugang hinzufügen' }).click();
    await page.getByLabel('API-Schlüssel').fill('sk-ant-test-1234');
    await page.getByRole('button', { name: 'Speichern', exact: true }).click();
    await expect(page.getByText(/Verbunden · 1 Modelle/)).toBeVisible();
    expect(headers[0]['x-api-key']).toBe('sk-ant-test-1234');

    await page.goto(`${BASE_URL}/#/assistant`);
    await page.getByRole('button', { name: /^Modell:/ }).click();
    await page.getByRole('button', { name: /^Claude \(Anthropic\)/ }).click();
    await page.getByRole('button', { name: /^Claude Opus 5.6/ }).click();
    await page.locator('textarea').fill('Trag eine Mathe-Prüfung ein');
    await page.locator('textarea').press('Enter');
    await expect(page.getByText('Ist eingetragen.')).toBeVisible();
    expect(bodies[1].messages.at(-2).content[0]).toEqual({ type: 'thinking', thinking: '', signature: 'sig' });
    expect(bodies[1].messages.at(-1).content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 't1' });
    expect(JSON.parse(bodies[1].messages.at(-1).content[0].content)).toMatchObject({ ok: true });
    // Saving is delayed a moment.
    await expect.poll(() => page.evaluate(() => localStorage.getItem('studyhub_v1') || '')).toContain('Claude-Prüfung');
  });

  test('creates an exam from a sentence and can undo it', async ({ page }) => {
    await setup(page);
    let calls = 0;
    const bodies: any[] = [];
    await page.route(`${API}/chat/completions`, async (route) => {
      const body = route.request().postDataJSON();
      bodies.push(body);
      calls += 1;
      if (calls === 1) return route.fulfill({ json: reply({ tool_calls: [toolCall('c1', 'get_overview', {})] }) });
      if (calls === 2) {
        return route.fulfill({
          json: reply({
            tool_calls: [
              toolCall('c2', 'create_item', {
                type: 'exam',
                fields: { title: 'Mathematik-Prüfung', date: '2030-02-08', moduleId: 'MATH', time: '08:15' },
              }),
            ],
          }),
        });
      }
      return route.fulfill({ json: reply({ content: 'Ich habe die Mathematik-Prüfung eingetragen.' }) });
    });

    await saveKey(page);
    await page.goto(`${BASE_URL}/#/assistant`);
    await expect(page.getByText('FreeLLMAPI verbunden')).toBeVisible();
    const box = page.getByLabel('Frage an den Assistenten');
    await box.fill('Trag meine Mathe-Prüfung am 8. Februar 2030 um 8:15 ein.');
    await box.press('Enter');

    await expect(page.getByText('Ich habe die Mathematik-Prüfung eingetragen.')).toBeVisible();
    await expect(page.getByText('Gelesen: Überblick')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Änderungen des Assistenten' })).toContainText('Prüfung anlegen');
    await expect(page.getByRole('group', { name: 'Änderungen des Assistenten' })).toContainText('Erledigt');

    // The model got the tools and the overview result with the module id.
    expect(bodies[0].tools.map((t: any) => t.function.name)).toContain('create_item');
    const toolResult = bodies[1].messages.find((m: any) => m.role === 'tool');
    expect(toolResult.content).toContain('mod-math');

    // The exam is real app data.
    await expect
      .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').exams.find((e: any) => e.title === 'Mathematik-Prüfung')))
      .toMatchObject({ moduleId: 'mod-math', date: '2030-02-08', time: '08:15' });

    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(page.getByText('Rückgängig gemacht.')).toBeVisible();
    await page.goto(`${BASE_URL}/#/exams`);
    await expect(page.getByText('Mathematik-Prüfung')).toHaveCount(0);
  });

  test('asks before deleting and only deletes after the OK', async ({ page }) => {
    await setup(page);
    let calls = 0;
    await page.route(`${API}/chat/completions`, async (route) => {
      calls += 1;
      if (calls === 1) {
        return route.fulfill({ json: reply({ tool_calls: [toolCall('d1', 'delete_item', { type: 'exam', id: 'exam-old' })] }) });
      }
      return route.fulfill({ json: reply({ content: 'Die alte Probe ist gelöscht.' }) });
    });

    await saveKey(page);
    await page.goto(`${BASE_URL}/#/assistant`);
    const box = page.getByLabel('Frage an den Assistenten');
    await box.fill('Lösch die alte Probe.');
    await box.press('Enter');

    const card = page.getByRole('group', { name: 'Änderungen des Assistenten' });
    await expect(card).toContainText('Diese Änderung ausführen?');
    await expect(card).toContainText('Prüfung löschen');
    await expect(card).toContainText('Alte Probe');
    let exams = await page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').exams);
    expect(exams).toHaveLength(1);

    await card.getByRole('button', { name: 'Ausführen' }).click();
    await expect(page.getByText('Die alte Probe ist gelöscht.')).toBeVisible();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('studyhub_v1') || '{}').exams.length)).toBe(0);
  });

  test('falls back to answers only when the model cannot call tools', async ({ page }) => {
    await setup(page);
    let withTools = 0;
    await page.route(`${API}/chat/completions`, async (route) => {
      const body = route.request().postDataJSON();
      if (body.tools) {
        withTools += 1;
        return route.fulfill({ status: 400, json: { error: { message: 'This model does not support tools' } } });
      }
      return route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/event-stream' },
        body: 'data: {"choices":[{"delta":{"content":"Nur eine Antwort."}}]}\n\ndata: [DONE]\n\n',
      });
    });

    await saveKey(page);
    await page.goto(`${BASE_URL}/#/assistant`);
    const box = page.getByLabel('Frage an den Assistenten');
    await box.fill('Was steht an?');
    await box.press('Enter');
    await expect(page.getByText('Dieses Modell kann keine Aktionen ausführen. Es beantwortet nur Fragen.')).toBeVisible();
    await expect(page.getByText('Nur eine Antwort.')).toBeVisible();
    expect(withTools).toBe(1);
  });

  test('explains rate limits with the wait time', async ({ page }) => {
    await setup(page);
    await page.route(`${API}/chat/completions`, (route) =>
      route.fulfill({
        status: 429,
        // Retry-After is only readable cross-origin when the server exposes it.
        headers: { 'retry-after': '30', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After' },
        json: { error: { message: 'Rate limit' } } }),
    );
    await saveKey(page);
    await page.goto(`${BASE_URL}/#/assistant`);
    const box = page.getByLabel('Frage an den Assistenten');
    await box.fill('Hallo');
    await box.press('Enter');
    await expect(page.getByRole('alert')).toContainText('FreeLLMAPI bremst gerade');
    await expect(page.getByRole('alert')).toContainText('30 Sekunden');
  });
});
