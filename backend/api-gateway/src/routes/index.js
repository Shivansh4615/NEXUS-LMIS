import { Router } from 'express';
import { env } from '../config/env.js';
import { getGatewayDb } from '../config/mongo.js';
import { createAnalyticsController } from '../controllers/analyticsController.js';
import { createAuthController } from '../controllers/authController.js';
import { createDecisionController } from '../controllers/decisionController.js';
import { createIngestionController } from '../controllers/ingestionController.js';
import { applyDay6AuthMigration } from '../db/authMigration.js';
import { createAuthenticateMiddleware } from '../middleware/authenticate.js';
import {
  createAnalyticsRateLimiter,
  createAuthRateLimiter,
  createIngestionRateLimiter
} from '../middleware/rateLimiter.js';
import {
  InMemoryIngestionStatusRepository,
  MongoIngestionStatusRepository
} from '../repositories/ingestionStatusRepository.js';
import {
  InMemoryRefreshTokenRepository,
  MongoRefreshTokenRepository
} from '../repositories/refreshTokenRepository.js';
import { InMemoryUserRepository, MongoUserRepository } from '../repositories/userRepository.js';
import { AuthService } from '../services/authService.js';
import { RedisCacheService } from '../services/cacheService.js';
import { GoogleAuthService } from '../services/googleAuthService.js';
import { IngestionProducerService } from '../services/ingestionProducerService.js';
import { IntelligenceProxyService } from '../services/intelligenceProxyService.js';
import { TokenService } from '../services/tokenService.js';
import { createAnalyticsRouter } from './analyticsRoutes.js';
import { createAuthRouter } from './authRoutes.js';
import { createDecisionRouter } from './decisionRoutes.js';
import healthRoutes from './healthRoutes.js';
import { createIngestionRouter } from './ingestionRoutes.js';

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

let activeIngestionProducer = null;

export async function disconnectGatewayKafkaProducer() {
  if (activeIngestionProducer) {
    await activeIngestionProducer.disconnect().catch(() => {});
  }
}

export function createApiRouter(authOverrides = {}) {
  const router = Router();
  const authContext = createDefaultAuthContext(authOverrides);
  const useMongo = Boolean(env.mongodbUri);

  const ingestionProducerService =
    authOverrides.ingestionProducerService || new IngestionProducerService();
  if (!authOverrides.ingestionProducerService) {
    activeIngestionProducer = ingestionProducerService;
  }

  const ingestionStatusRepository =
    authOverrides.ingestionStatusRepository ||
    (useMongo
      ? new MongoIngestionStatusRepository(resolveInitializedGatewayDb)
      : new InMemoryIngestionStatusRepository());

  const ingestionController =
    authOverrides.ingestionController ||
    createIngestionController(ingestionProducerService, ingestionStatusRepository, {
      probeKafka: authOverrides.probeKafka
    });

  const cacheService = authOverrides.cacheService || new RedisCacheService();
  const intelligenceProxy =
    authOverrides.intelligenceProxy || new IntelligenceProxyService();
  const analyticsController =
    authOverrides.analyticsController || createAnalyticsController(intelligenceProxy);
  const decisionController =
    authOverrides.decisionController || createDecisionController(intelligenceProxy);
  const analyticsRateLimiter =
    authOverrides.analyticsRateLimiter || createAnalyticsRateLimiter(authOverrides.analyticsRateLimitOptions);
  const ingestionRateLimiter =
    authOverrides.ingestionRateLimiter || createIngestionRateLimiter(authOverrides.ingestionRateLimitOptions);

  router.use('/', healthRoutes);
  router.use('/auth', createAuthRouter(authContext));
  router.use(
    '/ingestion',
    createIngestionRouter({
      authenticate: authContext.authenticate,
      ingestionController,
      ingestionRateLimiter
    })
  );
  router.use(
    '/',
    createDecisionRouter({
      authenticate: authContext.authenticate,
      decisionController,
      cacheService,
      analyticsRateLimiter
    })
  );
  router.use(
    '/analytics',
    createAnalyticsRouter({
      analyticsController,
      cacheService,
      analyticsRateLimiter
    })
  );

  return router;
}

export default createApiRouter();
