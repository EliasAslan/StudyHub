/**
 * Study Hub 2.22.0: other apps ask for access on /connect, and the settings
 * list and end the connections. Neon is answered by the test.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { registerClient } from '../src/lib/data/connector.js';

const BASE_URL = 'http://127.0.0.1:5173';
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'lena@beispiel.ch', name: 'Lena', emailVerified: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
const enc = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = `${enc({ alg: 'none' })}.${enc({ sub: user.id, exp: 4102444800 })}.x`;
const session = { session: { id: 's', userId: user.id, token: jwt, expiresAt: '2099-01-01T00:00:00Z', createdAt: user.createdAt, updatedAt: user.createdAt }, user };

function connectUrl() {
  const { clientId } = registerClient({ name: 'Claude', redirectUris: [CLAUDE] })!;
  return `${BASE_URL}/connect?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: CLAUDE, code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256', state: 'xyz' })}`;
}

async function mockNeon(page: Page, { signedIn = true } = {}) {
  const calls: { name: string; body: any }[] = [];
  const grants = [{ id: 'g1', client_name: 'Claude', access: 'read', connected_at: '2026-12-24T10:00:00Z', last_used_at: '2026-12-24T11:00:00Z' }];
  let active = signedIn;
  const cors = (route: any) => ({ 'access-control-allow-origin': BASE_URL, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': route.request().headers()['access-control-request-headers'] || '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' });
  await page.route(/\.neonauth\./, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/sign-in/email')) active = true;
    const json = path.endsWith('/token/anonymous') ? { token: jwt, expires_at: 4102444800 } : path.endsWith('/token') ? { token: jwt } : path.endsWith('/sign-in/email') ? { redirect: false, token: jwt, user } : active ? session : null;
    return route.fulfill({ json, headers: { ...cors(route), 'set-auth-jwt': jwt } });
  });
  await page.route(/\.apirest\./, (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    const name = url.pathname.split('/').pop()!;
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(route) });
    const body = route.request().postDataJSON();
    if (name === 'connector_authorize') {
      calls.push({ name, body });
      return route.fulfill({ json: 'code123', headers: cors(route) });
    }
    if (name === 'connector_grants') {
      if (method === 'PATCH') Object.assign(grants[0], body);
      if (method === 'DELETE') grants.length = 0;
      return route.fulfill({ json: grants, headers: cors(route) });
    }
    return route.fulfill({ json: method === 'GET' ? [] : null, headers: cors(route) });
  });
  await page.route('https://claude.ai/**', (route) => route.fulfill({ contentType: 'text/html', body: 'zurück' }));
  return calls;
}

test('sign in, pick read and write, and go back to Claude with a code', async ({ page }) => {
  const calls = await mockNeon(page, { signedIn: false });
  await page.goto(connectUrl());
  await page.getByLabel('E-Mail').fill(user.email);
  await page.getByLabel('Passwort').fill('geheim123');
  await page.getByRole('button', { name: 'Anmelden' }).click();
  await expect(page.getByText(user.email)).toBeVisible();
  await expect(page.getByRole('radio', { name: /Nur lesen/ })).toBeChecked();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByRole('radio', { name: /Lesen und schreiben/ }).check();
  await page.getByRole('button', { name: 'Erlauben' }).click();
  await page.waitForURL(/^https:\/\/claude\.ai/);
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({ code: 'code123', state: 'xyz', iss: BASE_URL });
  expect(calls[0].body).toMatchObject({ p_access: 'write', p_client_name: 'Claude', p_redirect_uri: CLAUDE });
});

test('declining goes back without access', async ({ page }) => {
  const calls = await mockNeon(page);
  await page.goto(connectUrl());
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await page.waitForURL(/^https:\/\/claude\.ai/);
  expect(new URL(page.url()).searchParams.get('error')).toBe('access_denied');
  expect(calls).toHaveLength(0);
});

test('an unknown app gets no sign-in form', async ({ page }) => {
  await mockNeon(page);
  await page.goto(connectUrl().replace(encodeURIComponent(CLAUDE), encodeURIComponent('https://evil.example/cb')));
  await expect(page.getByRole('heading', { name: 'Verbinden geht so nicht' })).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(0);
});

test('settings show the address, switch the access and disconnect', async ({ page }) => {
  await mockNeon(page);
  await page.goto(`${BASE_URL}/#/settings/ai`);
  const card = page.locator('#settings-connector');
  await expect(card.getByLabel('Adresse zum Einfügen')).toHaveValue(`${BASE_URL}/mcp`);
  const access = card.getByLabel('Zugriff von Claude');
  await expect(access).toHaveValue('read');
  await access.selectOption('write');
  await expect(access).toBeEnabled();
  await expect(access).toHaveValue('write');
  await card.getByRole('button', { name: 'Trennen' }).click();
  await expect(card.getByText('Noch keine App verbunden.')).toBeVisible();
});
