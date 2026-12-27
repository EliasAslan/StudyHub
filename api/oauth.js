/**
 * Sign-in for the connector (OAuth 2.1 with PKCE), so that Claude, ChatGPT
 * and other MCP apps can use a Study Hub account. The user allows it on
 * /connect (views/Connect.svelte); this function does the rest. It stores and
 * logs nothing. vercel.json maps the public addresses to `do`; they are
 * listed in ACTIONS because req.url may still be the public one.
 */

import { registerClient } from '../src/lib/data/connector.js';
import { callConnector } from '../src/server/connectorDb.js';
import { readBody, sendJson, siteOrigin } from '../src/server/http.js';

const ACTIONS = {
  '/.well-known/oauth-protected-resource': 'resource',
  '/.well-known/oauth-protected-resource/mcp': 'resource',
  '/.well-known/oauth-authorization-server': 'server',
  '/oauth/register': 'register',
  '/oauth/token': 'token',
};
const SCOPES = ['read', 'write'];

function resourceMetadata(origin) {
  return {
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: SCOPES,
    bearer_methods_supported: ['header'],
    resource_name: 'Study Hub',
  };
}

function serverMetadata(origin) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/connect`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    scopes_supported: SCOPES,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
}

async function register(req, res) {
  let body = await readBody(req);
  try {
    if (typeof body === 'string') body = JSON.parse(body);
  } catch {
    body = null;
  }
  const client = registerClient({ name: body?.client_name, redirectUris: body?.redirect_uris });
  if (!client) return sendJson(res, 400, { error: 'invalid_redirect_uri', error_description: 'This app is not supported by Study Hub.' });
  return sendJson(res, 201, {
    client_id: client.clientId,
    client_name: client.name,
    redirect_uris: client.redirectUris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  });
}

async function token(req, res) {
  const body = await readBody(req);
  const form = typeof body === 'string' ? Object.fromEntries(new URLSearchParams(body)) : body;
  const field = (name) => (typeof form[name] === 'string' ? form[name] : '');

  let pair;
  if (field('grant_type') === 'authorization_code') {
    pair = await callConnector('connector_exchange', {
      p_code: field('code'),
      p_client_id: field('client_id'),
      p_redirect_uri: field('redirect_uri'),
      p_verifier: field('code_verifier'),
    });
  } else if (field('grant_type') === 'refresh_token') {
    pair = await callConnector('connector_refresh', { p_refresh_token: field('refresh_token'), p_client_id: field('client_id') });
  } else {
    return sendJson(res, 400, { error: 'unsupported_grant_type' });
  }
  if (!pair) return sendJson(res, 400, { error: 'invalid_grant' });
  return sendJson(res, 200, {
    access_token: pair.access_token,
    token_type: 'Bearer',
    expires_in: pair.expires_in,
    refresh_token: pair.refresh_token,
    scope: pair.access === 'write' ? 'read write' : 'read',
  });
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://study.local');
  const action = ACTIONS[url.pathname] || url.searchParams.get('do') || req.query?.do;
  const origin = siteOrigin(req);
  if (action === 'resource' || action === 'server') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method_not_allowed' });
    return sendJson(res, 200, action === 'resource' ? resourceMetadata(origin) : serverMetadata(origin));
  }
  if (action !== 'register' && action !== 'token') return sendJson(res, 404, { error: 'not_found' });
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' });
  try {
    return await (action === 'register' ? register(req, res) : token(req, res));
  } catch (error) {
    console.error('Connector sign-in:', error?.message);
    return sendJson(res, 503, { error: 'temporarily_unavailable' });
  }
}
