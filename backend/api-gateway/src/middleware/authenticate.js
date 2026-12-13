import { AppError } from '../utils/AppError.js';

/**
 * Verifies Bearer JWT access tokens and attaches validated user identity to req.user.
 */
export function createAuthenticateMiddleware(tokenService) {
  return (req, _res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      return next(new AppError('Authentication required', 401, 'AUTHENTICATION_REQUIRED'));
    }

    const [scheme, token] = authHeader.trim().split(/\s+/);
    if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
      return next(new AppError('Invalid Authorization Bearer header', 401, 'AUTHENTICATION_REQUIRED'));
    }

    try {
      const identity = tokenService.verifyAccessToken(token);
      req.user = identity;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
