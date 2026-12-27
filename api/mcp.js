/**
 * Study Hub's MCP server (public address: /mcp). Apps like Claude or ChatGPT
 * read a user's Study Hub here and, if the user allowed it, change it.
 * Stateless Streamable HTTP: one JSON-RPC message in, one JSON answer out.
 * Nothing is stored or logged except failures without their content.
 */

import { callConnector } from '../src/server/connectorDb.js';
import { INSTRUCTIONS, isKnownTool, isWriteTool, readTool, toolsFor, writeTool } from '../src/server/connectorTools.js';
import { readBody, sendJson, siteOrigin } from '../src/server/http.js';

const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const READ_ONLY = 'Diese Verbindung darf nur lesen. Der Nutzer kann das in Study Hub unter Einstellungen, KI-Assistent, auf «Lesen und schreiben» stellen.';

const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
const toolResult = (value, isError = false) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], ...(isError ? { isError } : {}) });

/** Returns the tool result, or null when the token is not valid (any more). */
async function callTool(token, params, origin) {
  const name = params?.name;
  const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
  const data = await callConnector('connector_read', { p_token: token });
  if (!data) return null;
  if (!isWriteTool(name)) {
    const value = readTool(data.tables, name, args, origin);
    return toolResult(value, !!value?.error);
  }
  if (data.access !== 'write') return toolResult({ error: READ_ONLY }, true);
  const { error, ask, changes, result } = writeTool(data.tables, name, args);
  if (error) return toolResult({ error }, true);
  if (ask) return toolResult(ask);
  const saved = await callConnector('connector_write', { p_token: token, p_changes: changes });
  if (!saved) return null;
  return saved.error ? toolResult({ error: READ_ONLY }, true) : toolResult(result);
}

export default async function handler(req, res) {
  const origin = siteOrigin(req);
  const signIn = () =>
    sendJson(res, 401, { error: 'invalid_token' }, {
      'WWW-Authenticate': `Bearer error="invalid_token", resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
    });

  const token = /^Bearer (shc_[0-9a-f]{64})$/i.exec(req.headers.authorization || '')?.[1];
  if (!token) return signIn();
  // No event stream and no sessions to end.
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'method_not_allowed' }, { Allow: 'POST' });

  let message = await readBody(req);
  try {
    if (typeof message === 'string') message = JSON.parse(message);
  } catch {
    return sendJson(res, 400, rpcError(null, -32700, 'Parse error'));
  }
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') return sendJson(res, 400, rpcError(null, -32600, 'Invalid request'));
  const { id, method, params } = message;

  try {
    if (method === 'tools/call' && id !== undefined) {
      if (!isKnownTool(params?.name)) return sendJson(res, 200, rpcError(id, -32602, `Unknown tool: ${params?.name}`));
      const result = await callTool(token, params, origin);
      return result ? sendJson(res, 200, { jsonrpc: '2.0', id, result }) : signIn();
    }

    const access = await callConnector('connector_access', { p_token: token });
    if (!access) return signIn();
    // Notifications get no answer.
    if (id === undefined) return sendJson(res, 202);
    const answer = (result) => sendJson(res, 200, { jsonrpc: '2.0', id, result });
    if (method === 'initialize') {
      return answer({
        protocolVersion: PROTOCOL_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'study-hub', title: 'Study Hub', version: '1.0.0' },
        instructions: INSTRUCTIONS,
      });
    }
    if (method === 'ping') return answer({});
    if (method === 'tools/list') return answer({ tools: toolsFor(access) });
    return sendJson(res, 200, rpcError(id, -32601, `Method not found: ${method}`));
  } catch (error) {
    console.error('Connector:', method, error?.message);
    return sendJson(res, 503, rpcError(id ?? null, -32603, 'Study Hub ist gerade nicht erreichbar. Versuch es später noch einmal.'));
  }
}
