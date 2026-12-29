import { env } from '../config/env.js';
import { gatewayMetrics } from '../observability/metrics.js';
import { AppError } from '../utils/AppError.js';

function parseCookies(cookieHeader) {
  if (!cookieHeader || typeof cookieHeader !== 'string') return {};
  const result = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    const rawVal = pair.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawVal);
    } catch {
      result[key] = rawVal;
    }
  }
  return result;
}

function getRequestMetadata(req) {
  return {
    userAgent:
      typeof req.headers['user-agent'] === 'string'
        ? req.headers['user-agent'].slice(0, 256)
        : null,
    ipAddress: req.ip || null
  };
}

function attachRefreshCookie(res, refreshToken, expiresAtIso, cookieConfig) {
  res.cookie(cookieConfig.name, refreshToken, {
    httpOnly: cookieConfig.httpOnly,
    sameSite: cookieConfig.sameSite,
    secure: cookieConfig.secure,
    path: cookieConfig.path,
    expires: new Date(expiresAtIso)
  });
}

function clearRefreshCookie(res, cookieConfig) {
  res.clearCookie(cookieConfig.name, {
    httpOnly: cookieConfig.httpOnly,
    sameSite: cookieConfig.sameSite,
    secure: cookieConfig.secure,
    path: cookieConfig.path
  });
}

function toSafeClientSessionPayload(result) {
  // Never expose raw refreshToken in JSON responses so browser JavaScript cannot access it via XSS
  const { refreshToken: _omittedRefreshToken, ...publicSession } = result;
  return publicSession;
}

function assertTrustedCookieOrigin(req, allowedOrigins = env.corsOrigin) {
  const origin = req.headers.origin;
  if (!origin) return;
  const allowlist = allowedOrigins.split(',').map((item) => item.trim());
  if (!allowlist.includes(origin)) {
    throw new AppError('Untrusted request origin for cookie session endpoint', 403, 'CSRF_ORIGIN_MISMATCH');
  }
}

export function createAuthController(authService, cookieConfig = env.authCookie) {
  return {
    register: async (req, res, next) => {
      try {
        const result = await authService.register({
          name: req.body.name,
          email: req.body.email,
          password: req.body.password,
          role: req.body.role,
          metadata: getRequestMetadata(req)
        });
        attachRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, cookieConfig);
        gatewayMetrics.recordAuthEvent({ provider: 'local', action: 'register', outcome: 'success' });
        return res.status(201).json(toSafeClientSessionPayload(result));
      } catch (err) {
        gatewayMetrics.recordAuthEvent({ provider: 'local', action: 'register', outcome: 'failure' });
        return next(err);
      }
    },

    login: async (req, res, next) => {
      try {
        const result = await authService.login({
          email: req.body.email,
          password: req.body.password,
          metadata: getRequestMetadata(req)
        });
        attachRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, cookieConfig);
        gatewayMetrics.recordAuthEvent({ provider: 'local', action: 'login', outcome: 'success' });
        return res.status(200).json(toSafeClientSessionPayload(result));
      } catch (err) {
        gatewayMetrics.recordAuthEvent({ provider: 'local', action: 'login', outcome: 'failure' });
        return next(err);
      }
    },

    googleAuth: async (req, res, next) => {
      try {
        const result = await authService.authenticateWithGoogle({
          idToken: req.body.idToken,
          metadata: getRequestMetadata(req)
        });
        attachRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, cookieConfig);
        gatewayMetrics.recordAuthEvent({ provider: 'google', action: 'google_auth', outcome: 'success' });
        return res.status(200).json(toSafeClientSessionPayload(result));
      } catch (err) {
        gatewayMetrics.recordAuthEvent({ provider: 'google', action: 'google_auth', outcome: 'failure' });
        return next(err);
      }
    },

    refresh: async (req, res, next) => {
      try {
        const cookies = parseCookies(req.headers.cookie);
        const cookieToken = cookies[cookieConfig.name];
        if (cookieToken) {
          assertTrustedCookieOrigin(req);
        }
        const rawRefreshToken = cookieToken || req.body?.refreshToken || null;
        const result = await authService.refresh({
          rawRefreshToken,
          metadata: getRequestMetadata(req)
        });
        attachRefreshCookie(res, result.refreshToken, result.refreshExpiresAt, cookieConfig);
        gatewayMetrics.recordAuthEvent({ provider: 'jwt', action: 'refresh', outcome: 'success' });
        return res.status(200).json(toSafeClientSessionPayload(result));
      } catch (err) {
        gatewayMetrics.recordAuthEvent({ provider: 'jwt', action: 'refresh', outcome: 'failure' });
        if (err.code === 'REFRESH_TOKEN_REUSED' || err.code === 'REFRESH_TOKEN_EXPIRED') {
          clearRefreshCookie(res, cookieConfig);
        }
        return next(err);
      }
    },

    logout: async (req, res, next) => {
      try {
        const cookies = parseCookies(req.headers.cookie);
        const cookieToken = cookies[cookieConfig.name];
        if (cookieToken) {
          assertTrustedCookieOrigin(req);
        }
        const rawRefreshToken = cookieToken || req.body?.refreshToken || null;
        const outcome = await authService.logout({ rawRefreshToken });
        clearRefreshCookie(res, cookieConfig);
        gatewayMetrics.recordAuthEvent({ provider: 'jwt', action: 'logout', outcome: 'success' });
        return res.status(200).json({
          status: 'ok',
          revoked: outcome.revoked
        });
      } catch (err) {
        return next(err);
      }
    },

    me: async (req, res, next) => {
      try {
        const profile = await authService.getProfile(req.user.userId);
        return res.status(200).json(profile);
      } catch (err) {
        return next(err);
      }
    }
  };
}
