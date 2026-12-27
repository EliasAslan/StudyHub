/**
 * Neon Auth + Data API client.
 *
 * Both URLs are public endpoints. Auth issues the session JWT; the Data API
 * attaches it to per-user, row-level secured database queries.
 */
import { createClient } from '@neon/neon-js/supabase';
import { DEFAULT_NEON_AUTH_URL, DEFAULT_NEON_DATA_API_URL } from './neonEndpoints.js';

export const NEON_AUTH_URL = import.meta.env.VITE_NEON_AUTH_URL || DEFAULT_NEON_AUTH_URL;

export const NEON_DATA_API_URL = import.meta.env.VITE_NEON_DATA_API_URL || DEFAULT_NEON_DATA_API_URL;

export function isNeonConfigured() {
  return NEON_AUTH_URL.startsWith('https://') && NEON_DATA_API_URL.startsWith('https://');
}

let client = null;

export function getNeonClient() {
  if (!isNeonConfigured()) {
    throw new Error('Neon Auth und Data API sind nicht konfiguriert.');
  }
  if (!client) {
    client = createClient({
      auth: { url: NEON_AUTH_URL },
      dataApi: { url: NEON_DATA_API_URL },
    });
  }
  return client;
}
