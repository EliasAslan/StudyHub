/**
 * Study Hub 2.24.0: manage the account (name, e-mail, password, deletion) and
 * set a new password from the mail link. Neon is answered by the test, with
 * the codes a Better Auth server sends.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE_URL = 'http://127.0.0.1:5173';
const PASSWORD = 'geheim123';
const uid = '11111111-1111-4111-8111-111111111111';
const enc = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = `${enc({ alg: 'none' })}.${enc({ sub: uid, exp: 4102444800 })}.x`;

async function mockNeon(page: Page, { signedIn = true, canDelete = true, canChangeEmail = false } = {}) {
  const user = { id: uid, email: 'lena@beispiel.ch', name: '', emailVerified: true, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' };
  const calls: { path: string; body: any }[] = [];
  const data = { calls, user, writes: [] as string[], rows: {} as Record<string, any[]> };
  let active = signedIn;
  const cors = (route: any) => ({ 'access-control-allow-origin': BASE_URL, 'access-control-allow-credentials': 'true', 'access-control-allow-headers': route.request().headers()['access-control-request-headers'] || '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' });
  await page.route(/\.neonauth\./, (route) => {
    const path = new URL(route.request().url()).pathname.split('/auth')[1];
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(route) });
    const body = method === 'POST' ? route.request().postDataJSON() : null;
    if (method === 'POST') calls.push({ path, body });
    const fail = (status: number, code: string, message = code) => route.fulfill({ status, json: code ? { code, message } : undefined, headers: cors(route) });
    const ok = (json: any) => route.fulfill({ json, headers: { ...cors(route), 'set-auth-jwt': jwt } });
    const session = () => (active ? { session: { id: 's', userId: uid, token: jwt, expiresAt: '2099-01-01T00:00:00Z', createdAt: user.createdAt, updatedAt: user.createdAt }, user } : null);
    switch (path) {
      case '/sign-in/email':
        if (body.password !== PASSWORD) return fail(401, 'INVALID_EMAIL_OR_PASSWORD', 'Invalid email or password');
        active = true;
        return ok({ redirect: false, token: jwt, user });
      case '/sign-out':
        active = false;
        return ok({ success: true });
      case '/update-user':
        Object.assign(user, body);
        return ok({ status: true });
      case '/change-password':
        return body.currentPassword === PASSWORD ? ok({ token: null, user }) : fail(400, 'INVALID_PASSWORD', 'Invalid password');
      case '/change-email':
        if (!canChangeEmail) return fail(400, 'CHANGE_EMAIL_DISABLED', 'Change email is disabled');
        return body.newEmail === user.email ? fail(400, 'BAD_REQUEST', 'Email is the same') : ok({ status: true });
      case '/delete-user':
        if (!canDelete) return fail(404, '');
        if (body.password !== PASSWORD) return fail(400, 'INVALID_PASSWORD', 'Invalid password');
        active = false;
        return ok({ success: true, message: 'User deleted' });
      case '/reset-password':
        return body.token === 'gut' ? ok({ status: true }) : fail(400, 'INVALID_TOKEN', 'Invalid token');
      case '/request-password-reset':
      case '/revoke-other-sessions':
        return ok({ status: true });
      case '/token/anonymous':
        return ok({ token: jwt, expires_at: 4102444800 });
      case '/token':
        return ok({ token: jwt });
      default:
        return ok(session());
    }
  });
  await page.route(/\.apirest\./, (route) => {
    const url = new URL(route.request().url());
    const method = route.request().method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors(route) });
    const table = url.pathname.split('/').pop()!;
    if (method !== 'GET') data.writes.push(`${method} ${table} ${url.searchParams.get('user_id') || ''}`.trim());
    const rows = (data.rows[table] ||= []);
    if (method === 'POST') rows.push(...[route.request().postDataJSON()].flat());
    if (method === 'DELETE') rows.length = 0;
    return route.fulfill({ json: method === 'GET' ? rows : null, headers: cors(route) });
  });
  return data;
}

const openAccount = async (page: Page) => {
  await page.goto(`${BASE_URL}/#/settings/account`);
  await expect(page.getByRole('heading', { name: 'Profil' })).toBeVisible();
};

test('the reset link sets a new password and leaves no token behind', async ({ page }) => {
  const { calls } = await mockNeon(page, { signedIn: false });
  await page.goto(`${BASE_URL}/?token=gut#/passwort`);
  await expect(page.getByRole('heading', { name: 'Neues Passwort wählen' })).toBeVisible();
  expect(page.url()).toBe(`${BASE_URL}/#/passwort`);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByLabel('Neues Passwort', { exact: true }).fill('neuesPasswort1');
  await page.getByRole('button', { name: 'Passwort speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Passwort gespeichert' })).toBeVisible();
  expect(calls.find((c) => c.path === '/reset-password')!.body).toEqual({ token: 'gut', newPassword: 'neuesPasswort1' });
  await page.getByRole('button', { name: 'Zur Anmeldung' }).click();
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
});

test('a used-up link offers a new one that comes back to this page', async ({ page }) => {
  const { calls } = await mockNeon(page, { signedIn: false });
  await page.goto(`${BASE_URL}/?token=alt#/passwort`);
  await page.getByLabel('Neues Passwort', { exact: true }).fill('neuesPasswort1');
  await page.getByRole('button', { name: 'Passwort speichern' }).click();
  await expect(page.getByRole('heading', { name: 'Link nicht mehr gültig' })).toBeVisible();
  await page.getByLabel('E-Mail').fill('lena@beispiel.ch');
  await page.getByRole('button', { name: 'Neuen Link senden' }).click();
  await expect(page.getByRole('heading', { name: 'Schau in dein Postfach' })).toBeVisible();
  expect(calls.at(-1)).toEqual({ path: '/request-password-reset', body: { email: 'lena@beispiel.ch', redirectTo: `${BASE_URL}/#/passwort` } });

  await page.goto('about:blank');
  await page.goto(`${BASE_URL}/?error=INVALID_TOKEN#/passwort`);
  await expect(page.getByRole('heading', { name: 'Link nicht mehr gültig' })).toBeVisible();
});

test('change the name and see it in the cloud card', async ({ page }) => {
  const { user } = await mockNeon(page);
  await openAccount(page);
  const card = page.locator('#settings-account');
  await card.getByLabel('Name').fill('Lena Muster');
  await card.getByRole('button', { name: 'Speichern' }).click();
  await expect(card.getByText('Name gespeichert.')).toBeVisible();
  await expect(card.locator('.who')).toContainText('Lena Muster');
  expect(user.name).toBe('Lena Muster');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto(`${BASE_URL}/#/settings/data`);
  await expect(page.locator('#settings-cloud')).toContainText('Lena Muster');
});

test('change the password, with a clear word when the old one is wrong', async ({ page }) => {
  const { calls } = await mockNeon(page);
  await openAccount(page);
  const card = page.locator('#settings-password');
  await card.getByLabel('Aktuelles Passwort', { exact: true }).fill('falsch');
  await card.getByLabel('Neues Passwort', { exact: true }).fill('neuesPasswort1');
  await card.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(card.getByRole('alert')).toHaveText('Das aktuelle Passwort stimmt nicht.');
  await card.getByLabel('Aktuelles Passwort', { exact: true }).fill(PASSWORD);
  await card.getByRole('button', { name: 'Passwort ändern' }).click();
  await expect(card.getByRole('status')).toContainText('Passwort geändert.');
  expect(calls.filter((c) => c.path === '/change-password').at(-1)!.body).toEqual({ currentPassword: PASSWORD, newPassword: 'neuesPasswort1', revokeOtherSessions: true });
});

test('the e-mail form only appears when the server offers it', async ({ page }) => {
  await mockNeon(page);
  await openAccount(page);
  await page.getByRole('button', { name: 'E-Mail ändern' }).click();
  await expect(page.getByText(/lässt das Ändern der E-Mail zurzeit nicht zu/)).toBeVisible();
  await expect(page.getByLabel('Neue E-Mail')).toHaveCount(0);
});

test('a new e-mail waits for the link in the mail', async ({ page }) => {
  const { calls } = await mockNeon(page, { canChangeEmail: true });
  await openAccount(page);
  await page.getByRole('button', { name: 'E-Mail ändern' }).click();
  await page.getByLabel('Neue E-Mail').fill('neu@beispiel.ch');
  await page.getByRole('button', { name: 'Ändern', exact: true }).click();
  await expect(page.getByText(/Bis dahin gilt die bisherige Adresse/)).toBeVisible();
  expect(calls.filter((c) => c.path === '/change-email').at(-1)!.body).toEqual({ newEmail: 'neu@beispiel.ch', callbackURL: `${BASE_URL}/#/settings/account` });
});

test('delete the account: wrong password deletes nothing, the right one everything', async ({ page }) => {
  const { writes, rows, calls } = await mockNeon(page);
  await openAccount(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('studyhub_cloud_uid_v1'))).toBe(uid);
  await page.getByRole('button', { name: 'Konto löschen…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Konto löschen' });
  await dialog.getByLabel('Passwort zur Bestätigung', { exact: true }).fill('falsch');
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Das aktuelle Passwort stimmt nicht.');
  expect(writes.filter((w) => w.startsWith('DELETE'))).toEqual([]);
  expect(rows.user_settings).toHaveLength(1);

  const before = writes.length;
  await dialog.getByLabel('Passwort zur Bestätigung', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Konto gelöscht. Die Daten auf diesem Gerät bleiben.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Anmelden oder Konto erstellen' })).toBeVisible();
  const deleted = writes.slice(before);
  expect(deleted).toHaveLength(13);
  for (const write of deleted) expect(write).toMatch(new RegExp(`^DELETE \\w+ eq\\.${uid}$`));
  expect(calls.filter((c) => c.path === '/delete-user').at(-1)!.body).toEqual({ password: PASSWORD });
  expect(await page.evaluate(() => localStorage.getItem('studyhub_cloud_uid_v1'))).toBeNull();
  // Nothing may be uploaded again afterwards.
  await page.waitForTimeout(1500);
  expect(writes.slice(before)).toHaveLength(13);
  expect(Object.values(rows).flat()).toEqual([]);
});

test('without login deletion the dialog says that the login stays', async ({ page }) => {
  await mockNeon(page, { canDelete: false });
  await openAccount(page);
  await page.getByRole('button', { name: 'Konto löschen…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Konto löschen' });
  await expect(dialog.getByText(/Es bleibt leer bestehen/)).toBeVisible();
  await dialog.getByLabel('Passwort zur Bestätigung', { exact: true }).fill(PASSWORD);
  await dialog.getByRole('button', { name: 'Cloud-Daten löschen' }).click();
  await expect(page.getByText('Cloud-Daten gelöscht. Das Login besteht noch.')).toBeVisible();
});
