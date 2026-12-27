/**
 * The Study Hub account itself: name, password, e-mail and deletion.
 *
 * Neon Auth is a managed Better Auth server. The Supabase-style client does
 * not cover these calls, so they go to the Better Auth client underneath.
 * Nothing here touches app state; stores/cloud.js does that.
 */

import { TABLE_FOR_COLLECTION, UPLOAD_ORDER } from './cloudMap.js';
import { isMissingTableError } from './cloudSync.js';

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;
/** The page a reset link opens. The auth server adds ?token=… in front of the hash. */
export const RESET_ROUTE = '#/passwort';

const authOf = (client) => client.auth.getBetterAuthInstance();

/** The server's own error code and HTTP status, whichever way the client reports them. */
export function authErrorInfo(error) {
  const inner = error?.error && typeof error.error === 'object' ? error.error : {};
  return {
    code: String(inner.code || error?.code || '').toUpperCase(),
    status: Number(inner.status || error?.status || 0),
    message: String(error?.message || inner.message || error?.cause?.message || '').trim(),
  };
}

/** What went wrong, in German, for every form around the account. */
export function explainAuthError(error, fallback) {
  const { code, status, message } = authErrorInfo(error);
  const raw = message.toLowerCase();
  if (code === 'INVALID_PASSWORD') return 'Das aktuelle Passwort stimmt nicht.';
  if (code === 'INVALID_TOKEN') return 'Der Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen an.';
  if (code === 'PASSWORD_TOO_LONG') return `Wähle ein Passwort mit höchstens ${MAX_PASSWORD} Zeichen.`;
  if (code === 'UNAUTHORIZED' || code === 'SESSION_EXPIRED' || code === 'SESSION_NOT_FRESH') {
    return 'Deine Anmeldung ist abgelaufen. Melde dich ab und wieder an.';
  }
  if (/invalid.*(credential|password)|incorrect.*password|user.*not found|invalid email or password/.test(raw)) {
    return 'E-Mail oder Passwort stimmt nicht. Prüfe deine Angaben oder setze dein Passwort zurück.';
  }
  if (/already.*(registered|exists)|user already/.test(raw)) {
    return 'Für diese E-Mail gibt es schon ein Konto. Melde dich an oder setze dein Passwort zurück.';
  }
  if (/signup_not_allowed|sign.?up.*(disabled|not allowed)/.test(raw)) {
    return 'Die Kontoerstellung ist in Neon Auth deaktiviert. Bitte kontaktiere die Administration.';
  }
  if (/invalid.*(domain|redirect)|origin.*not.*allowed|trusted.*origin|invalid origin/.test(raw)) {
    return 'Diese App-Adresse ist in Neon Auth nicht freigegeben. Füge die Website-Adresse zu den erlaubten Neon Auth Domains hinzu.';
  }
  if (code === 'PASSWORD_TOO_SHORT' || /password.*(short|length)|at least.*characters/.test(raw)) {
    return `Wähle ein Passwort mit mindestens ${MIN_PASSWORD} Zeichen.`;
  }
  if (/email.*(invalid|valid)/.test(raw)) return 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (status === 429 || /rate limit|too many requests/.test(raw)) return 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.';
  if (/failed to fetch|network|offline|timeout/.test(raw)) return 'Keine Verbindung. Prüfe dein Internet und versuche es erneut.';
  return message ? `${fallback} (Neon: ${message})` : fallback;
}

/** Some calls reject, others answer with `error`: one way out for both. */
async function ask(call) {
  const result = await call;
  if (result?.error) throw result.error;
  return result?.data ?? null;
}

export async function requestPasswordReset(client, email, appAddress) {
  await ask(authOf(client).requestPasswordReset({ email, redirectTo: `${appAddress}${RESET_ROUTE}` }));
}

/**
 * Reads the answer of a reset link (/?token=…#/passwort, or ?error=… once the
 * link is used up). Null on every other address.
 */
export function readResetLink(location) {
  if (!String(location.hash || '').startsWith(RESET_ROUTE)) return null;
  const query = new URLSearchParams(location.search);
  return { token: query.get('error') ? '' : query.get('token') || '' };
}

export async function setPasswordWithToken(client, token, newPassword) {
  await ask(authOf(client).resetPassword({ token, newPassword }));
}

export async function changePassword(client, { currentPassword, newPassword, revokeOtherSessions }) {
  await ask(authOf(client).changePassword({ currentPassword, newPassword, revokeOtherSessions }));
}

export async function changeName(client, name) {
  await ask(authOf(client).updateUser({ name }));
}

export async function signOutOtherDevices(client) {
  await ask(authOf(client).revokeOtherSessions());
}

/**
 * Whether the auth server lets users change their e-mail. Asks for the address
 * the account already has: that never changes anything, and the server names
 * the switched-off feature first.
 */
export async function emailChangeAvailable(client, currentEmail) {
  try {
    await ask(authOf(client).changeEmail({ newEmail: currentEmail }));
    return true;
  } catch (error) {
    const { code, status, message } = authErrorInfo(error);
    if (/email is the same/i.test(message)) return true;
    if (code !== 'UNAUTHORIZED' && [400, 403, 404, 501].includes(status)) return false;
    throw error;
  }
}

export async function requestEmailChange(client, newEmail, callbackURL) {
  await ask(authOf(client).changeEmail({ newEmail, callbackURL }));
}

/**
 * Whether the auth server lets users delete their login. Asks with a random
 * password, which can never be right: a switched-off feature answers 404
 * before the password is looked at.
 */
export async function loginDeletionAvailable(client) {
  try {
    await ask(authOf(client).deleteUser({ password: crypto.randomUUID() }));
  } catch (error) {
    const { code, status } = authErrorInfo(error);
    if (code === 'INVALID_PASSWORD') return true;
    if ([403, 404, 501].includes(status)) return false;
    throw error;
  }
  return false;
}

/** Throws unless this is the password of the account. */
export async function confirmPassword(client, email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (!error) return;
  if (/invalid email or password/i.test(error.message || '')) throw Object.assign(new Error('Invalid password'), { code: 'INVALID_PASSWORD' });
  throw error;
}

/** Tables with rows of a user, children before their parents. */
export const ACCOUNT_TABLES = Object.freeze([
  'connector_grants',
  'focus_timer',
  ...UPLOAD_ORDER.map((collection) => TABLE_FOR_COLLECTION[collection]).reverse(),
]);

/** Deletes everything the cloud holds for this user. */
export async function deleteCloudRows(client, userId) {
  if (!userId) throw new Error('Bitte melde dich zuerst an.');
  for (const table of ACCOUNT_TABLES) {
    const { error } = await client.from(table).delete().eq('user_id', userId);
    // An older cloud lacks some tables: nothing to delete there.
    if (error && !isMissingTableError(error)) throw error;
  }
}

/** Deletes the login: "deleted", or "mail" when the server first sends a link to confirm. */
export async function deleteLogin(client, password) {
  const answer = await ask(authOf(client).deleteUser({ password }));
  return /verification/i.test(answer?.message || '') ? 'mail' : 'deleted';
}
