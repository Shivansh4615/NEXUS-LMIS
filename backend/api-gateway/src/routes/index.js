import { Router } from 'express';
import { env } from '../config/env.js';
import { getGatewayDb } from '../config/mongo.js';
import { createAuthController } from '../controllers/authController.js';
import { applyDay6AuthMigration } from '../db/authMigration.js';
import { createAuthenticateMiddleware } from '../middleware/authenticate.js';
import { createAuthRateLimiter } from '../middleware/rateLimiter.js';
import {
  InMemoryRefreshTokenRepository,
  MongoRefreshTokenRepository
} from '../repositories/refreshTokenRepository.js';
import { InMemoryUserRepository, MongoUserRepository } from '../repositories/userRepository.js';
import { AuthService } from '../services/authService.js';
import { GoogleAuthService } from '../services/googleAuthService.js';
import { TokenService } from '../services/tokenService.js';
import { createAuthRouter } from './authRoutes.js';
import healthRoutes from './healthRoutes.js';

let authInitPromise = null;

async function resolveInitializedGatewayDb() {
  const db = await getGatewayDb();
  if (!authInitPromise) {
    authInitPromise = applyDay6AuthMigration(db).catch((err) => {
      authInitPromise = null;
      throw err;
    });
  }
  await authInitPromise;
  return db;
}

export function resetAuthDbInitCache() {
  authInitPromise = null;
}

export function createDefaultAuthContext(overrides = {}) {
  const useMongo = Boolean(env.mongodbUri);
  const userRepository =
    overrides.userRepository ||
    (useMongo ? new MongoUserRepository(resolveInitializedGatewayDb) : new InMemoryUserRepository());
  const refreshTokenRepository =
    overrides.refreshTokenRepository ||
    (useMongo
      ? new MongoRefreshTokenRepository(resolveInitializedGatewayDb)
      : new InMemoryRefreshTokenRepository());
  const tokenService = overrides.tokenService || new TokenService();
  const googleAuthService = overrides.googleAuthService || new GoogleAuthService();
  const authService =
    overrides.authService ||
    new AuthService({
      userRepository,
      refreshTokenRepository,
      tokenService,
      googleAuthService,
      saltRounds: overrides.saltRounds
    });
  const authenticate = overrides.authenticate || createAuthenticateMiddleware(tokenService);
  const authRateLimiter = overrides.authRateLimiter || createAuthRateLimiter(overrides.rateLimitOptions);
  const authController =
    overrides.authController || createAuthController(authService, overrides.cookieConfig);

  return {
    userRepository,
    refreshTokenRepository,
    tokenService,
    googleAuthService,
    authService,
    authenticate,
    authRateLimiter,
    authController,
    enableRbacProbeRoutes:
      overrides.enableRbacProbeRoutes ?? env.nodeEnv !== 'production'
  };
}

export function createApiRouter(authOverrides = {}) {
  const router = Router();
  const authContext = createDefaultAuthContext(authOverrides);

  router.use('/', healthRoutes);
  router.use('/auth', createAuthRouter(authContext));

  return router;
}

export default createApiRouter();
