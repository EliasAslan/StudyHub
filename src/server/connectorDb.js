/**
 * The connector functions in the database (neon/migrations/20261224_connector.sql),
 * called through Neon's Data API with an anonymous token. This server holds no
 * database password: what a call may do depends only on the connector token.
 */

import { DEFAULT_NEON_AUTH_URL, DEFAULT_NEON_DATA_API_URL } from '../lib/services/neonEndpoints.js';

const TIMEOUT_MS = 9000;
let anonymous = null;

/** The database is unreachable or not set up; says nothing about the token. */
export class ConnectorUnavailable extends Error {}

async function request(url, init) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new ConnectorUnavailable(`Neon unreachable: ${error?.name || 'error'}`);
  }
}

async function anonymousToken() {
  // expires_at is in seconds; renew a minute early.
  if (anonymous && anonymous.expires_at * 1000 > Date.now() + 60_000) return anonymous.token;
  const res = await request(`${process.env.VITE_NEON_AUTH_URL || DEFAULT_NEON_AUTH_URL}/token/anonymous`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.token) throw new ConnectorUnavailable(`Anonymous token failed: ${res.status}`);
  anonymous = data;
  return data.token;
}

export async function callConnector(name, args) {
  const send = async () =>
    request(`${process.env.VITE_NEON_DATA_API_URL || DEFAULT_NEON_DATA_API_URL}/rpc/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await anonymousToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  let res = await send();
  if (res.status === 401) {
    anonymous = null;
    res = await send();
  }
  const data = await res.json().catch(() => undefined);
  if (!res.ok || data === undefined) {
    throw new ConnectorUnavailable(`${name} failed: ${res.status} ${data?.code || ''} ${data?.message || ''}`.trim());
  }
  return data;
}
