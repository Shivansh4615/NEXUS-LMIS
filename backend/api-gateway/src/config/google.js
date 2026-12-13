import { OAuth2Client } from 'google-auth-library';
import { env } from './env.js';

let cachedClient = null;
let cachedClientId = null;

/**
 * Lazily returns a Google OAuth2Client configured strictly with GOOGLE_CLIENT_ID
 * for backend ID-token signature and audience verification.
 */
export function getGoogleOAuthClient({
  clientId = env.google.clientId,
  ClientClass = OAuth2Client
} = {}) {
  if (!clientId) {
    return null;
  }

  if (cachedClient && cachedClientId === clientId) {
    return cachedClient;
  }

  cachedClientId = clientId;
  cachedClient = new ClientClass(clientId);
  return cachedClient;
}

export function resetGoogleOAuthClientCache() {
  cachedClient = null;
  cachedClientId = null;
}
