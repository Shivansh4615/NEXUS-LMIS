import { Router } from 'express';
import { ROLES } from '../constants/rbac.js';
import { authorize } from '../middleware/authorize.js';
import { createCacheMiddleware } from '../middleware/cacheMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  alertQuerySchema,
  forecastQuerySchema,
  gapQuerySchema,
  recommendationQuerySchema
} from '../schemas/decisionSchemas.js';
import { CACHE_SCOPES } from '../services/cacheService.js';

export const DECISION_ALLOWED_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.PLANNER,
  ROLES.ANALYST,
  ROLES.TRAINING_PROVIDER
]);

const ENGINE_CACHE_VERSION = 'm1.1.2_r1.1.1';

function versionedFilterExtractor(tag) {
  return (req) => ({
    ...req.query,
    _engineTag: `${tag}:${ENGINE_CACHE_VERSION}`
  });
}

export function createDecisionRouter({
  authenticate,
  decisionController,
  cacheService,
  analyticsRateLimiter
}) {
  const router = Router();
  const guard = [authenticate, authorize({ roles: DECISION_ALLOWED_ROLES }), analyticsRateLimiter];

  router.get(
    '/forecasts/models',
    ...guard,
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.FORECAST,
      identifierExtractor: () => 'models',
      filterExtractor: versionedFilterExtractor('models')
    }),
    decisionController.getModels
  );

  router.get(
    '/forecasts',
    ...guard,
    validateRequest({ query: forecastQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.FORECAST,
      identifierExtractor: () => 'demand',
      filterExtractor: versionedFilterExtractor('demand')
    }),
    decisionController.getDemandForecasts
  );

  router.get(
    '/forecasts/demand',
    ...guard,
    validateRequest({ query: forecastQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.FORECAST,
      identifierExtractor: () => 'demand',
      filterExtractor: versionedFilterExtractor('demand')
    }),
    decisionController.getDemandForecasts
  );

  router.get(
    '/analytics/gaps',
    ...guard,
    validateRequest({ query: gapQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.GAPS,
      identifierExtractor: () => 'gaps',
      filterExtractor: versionedFilterExtractor('gaps')
    }),
    decisionController.getGaps
  );

  router.get(
    '/analytics/shortages',
    ...guard,
    validateRequest({ query: gapQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.GAPS,
      identifierExtractor: () => 'shortages',
      filterExtractor: versionedFilterExtractor('shortages')
    }),
    decisionController.getShortages
  );

  router.get(
    '/analytics/oversupply',
    ...guard,
    validateRequest({ query: gapQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.GAPS,
      identifierExtractor: () => 'oversupply',
      filterExtractor: versionedFilterExtractor('oversupply')
    }),
    decisionController.getOversupply
  );

  router.get(
    '/alerts',
    ...guard,
    validateRequest({ query: alertQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.ALERTS,
      filterExtractor: versionedFilterExtractor('alerts')
    }),
    decisionController.getAlerts
  );

  router.get(
    '/recommendations',
    ...guard,
    validateRequest({ query: recommendationQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.RECOMMENDATIONS,
      filterExtractor: versionedFilterExtractor('recommendations')
    }),
    decisionController.getRecommendations
  );

  router.get(
    '/analytics/data-sources',
    ...guard,
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.DATA_SOURCES,
      identifierExtractor: () => 'data-sources',
      filterExtractor: versionedFilterExtractor('data-sources')
    }),
    decisionController.getDataSources
  );

  return router;
}
