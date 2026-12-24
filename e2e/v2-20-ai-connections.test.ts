/**
 * Study Hub 2.20.0: several AI connections at once, two of the same provider
 * among them, and the model picker in the chat. The providers are mocked.
 */

import { test, expect, type Page } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:5173';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
const says = (content: string) => ({ choices: [{ finish_reason: 'stop', message: { role: 'assistant', content } }] });

async function mock(page: Page, host: string, models: string[], answer: (key: string) => { status?: number; json: object }) {
  const sent: { key: string; model: string }[] = [];
  await page.route(`${host}/**`, (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (request.url().includes('/models')) return route.fulfill({ headers: cors, json: { data: models.map((id) => ({ id })) } });
    const key = (request.headers().authorization || '').replace('Bearer ', '');
    sent.push({ key, model: request.postDataJSON().model });
    return route.fulfill({ headers: cors, ...answer(key) });
  });
  return sent;
}

async function add(page: Page, type: string, key: string) {
  await page.getByLabel('Anbieter').selectOption(type);
  await page.getByRole('button', { name: 'Zugang hinzufügen' }).click();
  await page.getByLabel('API-Schlüssel').fill(key);
  await page.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(page.getByText(`Gespeichert …${key.slice(-4)}`)).toBeVisible();
}

async function send(page: Page, text: string) {
  await page.getByLabel('Frage an den Assistenten').fill(text);
  await page.getByLabel('Frage an den Assistenten').press('Enter');
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('studyhub_ai_v1')) localStorage.setItem('studyhub_ai_v1', JSON.stringify({ enabled: true }));
  });
});

test('two keys of one provider: the second takes over when the first is used up', async ({ page }) => {
  const sent = await mock(page, 'https://api.groq.com', ['openai/gpt-oss-120b', 'llama-4'], (key) =>
    key === 'groq-key-1111' ? { status: 429, json: { error: { message: 'quota exceeded', code: 'insufficient_quota' } } } : { json: says('Antwort vom zweiten.') },
  );
  await page.goto(`${BASE_URL}/#/settings/ai`);
  await add(page, 'groq', 'groq-key-1111');
  await add(page, 'groq', 'groq-key-2222');
  await expect(page.getByRole('button', { name: /^Groq 2 openai/ })).toBeVisible();
  expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain('groq-key');

  await page.goto(`${BASE_URL}/#/assistant`);
  await send(page, 'Hallo');
  await expect(page.getByText('Antwort vom zweiten.')).toBeVisible();
  await expect(page.getByText('Groq: Kontingent aufgebraucht. Weiter mit Groq 2.')).toBeVisible();
  await expect(page.getByText('Groq 2 · openai/gpt-oss-120b')).toBeVisible();
  expect(sent.map((s) => s.key)).toEqual(['groq-key-1111', 'groq-key-2222']);
});

test('the model is picked in the chat, across providers, and stays picked', async ({ page }) => {
  const groq = await mock(page, 'https://api.groq.com', ['openai/gpt-oss-120b', 'llama-4'], () => ({ json: says('Hier Groq.') }));
  const router = await mock(page, 'https://openrouter.ai', ['openrouter/auto', 'mistral/mistral-9:free'], () => ({ json: says('Hier OpenRouter.') }));
  await page.goto(`${BASE_URL}/#/settings/ai`);
  await add(page, 'groq', 'groq-key-1111');
  await add(page, 'openrouter', 'router-key-3333');

  await page.goto(`${BASE_URL}/#/assistant`);
  const picker = page.getByRole('button', { name: /^Modell:/ });
  const menu = page.getByRole('dialog', { name: 'Modell wählen' });
  await expect(picker).toHaveText('gpt-oss-120b');
  await picker.click();
  await menu.getByLabel('Modell suchen').fill('mistral');
  await expect(menu.getByRole('button', { name: /llama/ })).toHaveCount(0);
  await menu.getByRole('button', { name: /mistral-9/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(picker).toHaveText('mistral-9:free');
  await send(page, 'Wer bist du?');
  await expect(page.getByText('Hier OpenRouter.')).toBeVisible();
  expect(router).toEqual([{ key: 'router-key-3333', model: 'mistral/mistral-9:free' }]);

  await page.reload();
  await expect(picker).toHaveText('mistral-9:free');
  await picker.click();
  await menu.getByRole('button', { name: /^Automatisch/ }).click();
  await expect(picker).toHaveText('Automatisch');
  await send(page, 'Und jetzt?');
  await expect(page.getByText('Hier Groq.')).toBeVisible();
  expect(groq).toHaveLength(1);

  await picker.click();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('a provider and key from before 2.20 still work', async ({ page }) => {
  const sent = await mock(page, 'https://api.groq.com', ['llama-4'], () => ({ json: says('Wie immer.') }));
  await page.goto(`${BASE_URL}/#/settings/ai`);
  await add(page, 'groq', 'groq-key-1111');
  await page.evaluate(() =>
    localStorage.setItem('studyhub_ai_v1', JSON.stringify({ enabled: true, provider: 'openai', providers: { groq: { model: 'llama-4' }, openai: { model: 'gpt-6-luna' } } })),
  );
  await page.reload();
  const groq = page.getByRole('list', { name: 'KI-Zugänge' }).getByRole('button', { name: /^Groq llama/ });
  await expect(groq).toContainText('llama-4');
  await groq.click();
  await expect(page.getByText('Gespeichert …1111')).toBeVisible();
  await page.goto(`${BASE_URL}/#/assistant`);
  await page.getByRole('button', { name: /^Modell:/ }).click();
  await page.getByRole('button', { name: /^Groq/ }).click();
  await page.getByRole('button', { name: /^llama-4/ }).click();
  await send(page, 'Hallo');
  await expect(page.getByText('Wie immer.')).toBeVisible();
  expect(sent).toEqual([{ key: 'groq-key-1111', model: 'llama-4' }]);
});
