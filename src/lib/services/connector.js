/**
 * The signed-in user's side of the connector: allow an app on /connect, list
 * and end connections in the settings. The rows live in connector_grants,
 * where row security limits everyone to their own.
 */

import { getNeonClient } from './neonClient.js';
import { isMissingTableError } from './cloudSync.js';

function check(error) {
  if (!error) return;
  // PGRST202: function missing, i.e. the migration has not run yet.
  if (isMissingTableError(error) || error.code === 'PGRST202') throw Object.assign(new Error('Connector not set up'), { code: 'NOT_SET_UP' });
  throw error;
}

export function connectorErrorText(error) {
  if (error?.code === 'NOT_SET_UP') return 'Diese Funktion ist auf dem Server noch nicht eingerichtet.';
  return 'Das hat nicht geklappt. Prüfe deine Internetverbindung und versuch es noch einmal.';
}

/** Returns the one-time code for the app. */
export async function allowConnection(request, access) {
  const { data, error } = await getNeonClient().rpc('connector_authorize', {
    p_client_id: request.clientId,
    p_client_name: request.clientName,
    p_redirect_uri: request.redirectUri,
    p_challenge: request.challenge,
    p_access: access,
  });
  check(error);
  return data;
}

export async function listConnections() {
  const { data, error } = await getNeonClient()
    .from('connector_grants')
    .select('id,client_name,access,connected_at,last_used_at')
    .not('connected_at', 'is', null)
    .order('connected_at', { ascending: false });
  check(error);
  return data || [];
}

export async function setConnectionAccess(id, access) {
  const { error } = await getNeonClient().from('connector_grants').update({ access }).eq('id', id);
  check(error);
}

export async function removeConnection(id) {
  const { error } = await getNeonClient().from('connector_grants').delete().eq('id', id);
  check(error);
}
