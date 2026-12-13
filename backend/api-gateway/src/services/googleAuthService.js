import { env } from '../config/env.js';
import { getGoogleOAuthClient } from '../config/google.js';
import { AppError } from '../utils/AppError.js';

const VALID_GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);

/**
 * Verifies Google ID tokens strictly via Google's official OAuth2Client verification flow.
 * Never trusts client-supplied email, name, or user identifiers directly.
 */
export class GoogleAuthService {
  constructor({ clientId = env.google.clientId, clientProvider } = {}) {
    this.clientId = clientId;
    this.clientProvider =
      clientProvider || (() => getGoogleOAuthClient({ clientId: this.clientId }));
  }

  async verifyIdToken(idToken) {
    if (!this.clientId) {
      throw new AppError(
        'Google OAuth is not configured on the server (GOOGLE_CLIENT_ID missing)',
        503,
        'GOOGLE_OAUTH_NOT_CONFIGURED'
      );
    }

    const client = this.clientProvider();
    if (!client || typeof client.verifyIdToken !== 'function') {
      throw new AppError(
        'Google OAuth client is unavailable',
        503,
        'GOOGLE_OAUTH_NOT_CONFIGURED'
      );
    }

    let ticket;
    try {
      ticket = await client.verifyIdToken({
        idToken,
        audience: this.clientId
      });
    } catch {
      throw new AppError('Google ID token verification failed', 401, 'INVALID_GOOGLE_TOKEN');
    }

    const payload = typeof ticket?.getPayload === 'function' ? ticket.getPayload() : null;
    if (!payload || typeof payload !== 'object') {
      throw new AppError('Google ID token payload is missing', 401, 'INVALID_GOOGLE_TOKEN');
    }

    if (payload.aud !== this.clientId) {
      throw new AppError('Google ID token audience mismatch', 401, 'INVALID_GOOGLE_TOKEN');
    }

    if (!VALID_GOOGLE_ISSUERS.has(payload.iss)) {
      throw new AppError('Google ID token issuer mismatch', 401, 'INVALID_GOOGLE_TOKEN');
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
      throw new AppError('Google ID token has expired', 401, 'GOOGLE_TOKEN_EXPIRED');
    }

    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new AppError('Google subject identifier missing', 401, 'INVALID_GOOGLE_TOKEN');
    }

    if (!payload.email || typeof payload.email !== 'string') {
      throw new AppError('Google email claim missing', 401, 'INVALID_GOOGLE_TOKEN');
    }

    if (payload.email_verified !== true) {
      throw new AppError('Google account email is not verified', 401, 'GOOGLE_EMAIL_NOT_VERIFIED');
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const displayName =
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 120)
        : normalizedEmail.split('@')[0];

    return {
      googleSub: payload.sub,
      email: normalizedEmail,
      name: displayName,
      emailVerified: true
    };
  }
}
