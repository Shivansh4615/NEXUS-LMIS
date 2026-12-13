import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getPermissionsForRole } from '../constants/rbac.js';
import { AppError } from '../utils/AppError.js';

let devEphemeralSecret = null;

function resolveJwtSecret(configuredSecret, nodeEnv = env.nodeEnv) {
  if (configuredSecret) {
    return configuredSecret;
  }
  if (nodeEnv === 'production') {
    throw new AppError('JWT signing secret is not configured', 500, 'AUTH_CONFIG_ERROR');
  }
  if (!devEphemeralSecret) {
    // Ephemeral CSPRNG secret for offline dev/test when .env is absent (never hardcoded)
    devEphemeralSecret = crypto.randomBytes(48).toString('hex');
    if (nodeEnv !== 'test') {
      logger.warn('Generated ephemeral non-persistent JWT secret for local development');
    }
  }
  return devEphemeralSecret;
}

export class TokenService {
  constructor(jwtConfig = env.jwt, nodeEnv = env.nodeEnv) {
    this.jwtConfig = jwtConfig;
    this.nodeEnv = nodeEnv;
  }

  _getSigningSecret() {
    return resolveJwtSecret(this.jwtConfig.secret, this.nodeEnv);
  }

  /**
   * Signs short-lived HS256 access token without embedding PII (email/name) or secrets.
   */
  signAccessToken(user) {
    const permissions = getPermissionsForRole(user.role);
    const payload = {
      sub: user.userId,
      role: user.role,
      permissions,
      tokenType: 'access'
    };

    return jwt.sign(payload, this._getSigningSecret(), {
      algorithm: 'HS256',
      issuer: this.jwtConfig.issuer,
      audience: this.jwtConfig.audience,
      expiresIn: this.jwtConfig.accessExpiresIn,
      jwtid: crypto.randomUUID()
    });
  }

  verifyAccessToken(token) {
    if (!token || typeof token !== 'string') {
      throw new AppError('Access token is required', 401, 'AUTHENTICATION_REQUIRED');
    }

    try {
      const decoded = jwt.verify(token, this._getSigningSecret(), {
        algorithms: ['HS256'],
        issuer: this.jwtConfig.issuer,
        audience: this.jwtConfig.audience
      });

      if (!decoded || typeof decoded !== 'object' || decoded.tokenType !== 'access' || !decoded.sub) {
        throw new AppError('Invalid access token claims', 401, 'INVALID_TOKEN');
      }

      return {
        userId: decoded.sub,
        role: decoded.role,
        permissions: Array.isArray(decoded.permissions) ? decoded.permissions : [],
        tokenId: decoded.jti || null
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error?.name === 'TokenExpiredError') {
        throw new AppError('Access token has expired', 401, 'TOKEN_EXPIRED');
      }
      throw new AppError('Invalid authentication token', 401, 'INVALID_TOKEN');
    }
  }

  generateRefreshToken() {
    return crypto.randomBytes(48).toString('base64url');
  }

  hashRefreshToken(rawToken) {
    if (!rawToken || typeof rawToken !== 'string') {
      throw new AppError('Refresh token is required', 401, 'MISSING_REFRESH_TOKEN');
    }
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  getRefreshExpiryDate(fromDate = new Date()) {
    const days = this.jwtConfig.refreshExpiresInDays || 7;
    return new Date(fromDate.getTime() + days * 24 * 60 * 60 * 1000);
  }
}
