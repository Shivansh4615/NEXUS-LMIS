import { Router } from 'express';
import { createCacheMiddleware } from '../middleware/cacheMiddleware.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  analyticsQuerySchema,
  districtIdParamSchema,
  sectorIdParamSchema,
  stateIdParamSchema,
  tradeIdParamSchema
} from '../schemas/analyticsSchemas.js';
import { CACHE_SCOPES } from '../services/cacheService.js';

export function createAnalyticsRouter({
  analyticsController,
  cacheService,
  analyticsRateLimiter
}) {
  const router = Router();

  router.use(analyticsRateLimiter);

  router.get(
    '/overview',
    validateRequest({ query: analyticsQuerySchema }),
    createCacheMiddleware({ cacheService, scope: CACHE_SCOPES.OVERVIEW }),
    analyticsController.getOverview
  );

  router.get(
    '/geography',
    validateRequest({ query: analyticsQuerySchema }),
    createCacheMiddleware({ cacheService, scope: CACHE_SCOPES.GEOGRAPHY }),
    analyticsController.getGeography
  );

  router.get(
    '/geography/:stateId/districts',
    validateRequest({ params: stateIdParamSchema, query: analyticsQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.DISTRICT,
      identifierExtractor: (req) => `state:${req.params.stateId}`
    }),
    analyticsController.getStateDistricts
  );

  router.get(
    '/districts/:districtId',
    validateRequest({ params: districtIdParamSchema, query: analyticsQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.DISTRICT,
      identifierExtractor: (req) => req.params.districtId
    }),
    analyticsController.getDistrictDetail
  );

  router.get(
    '/sectors',
    validateRequest({ query: analyticsQuerySchema }),
    createCacheMiddleware({ cacheService, scope: CACHE_SCOPES.SECTOR }),
    analyticsController.getSectors
  );

  router.get(
    '/sectors/:sectorId',
    validateRequest({ params: sectorIdParamSchema, query: analyticsQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.SECTOR,
      identifierExtractor: (req) => req.params.sectorId
    }),
    analyticsController.getSectorDetail
  );

  router.get(
    '/trades',
    validateRequest({ query: analyticsQuerySchema }),
    createCacheMiddleware({ cacheService, scope: CACHE_SCOPES.TRADE }),
    analyticsController.getTrades
  );

  router.get(
    '/trades/:tradeId',
    validateRequest({ params: tradeIdParamSchema, query: analyticsQuerySchema }),
    createCacheMiddleware({
      cacheService,
      scope: CACHE_SCOPES.TRADE,
      identifierExtractor: (req) => req.params.tradeId
    }),
    analyticsController.getTradeDetail
  );

  return router;
}
