import { Router } from 'express';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  analyticsFilterQuerySchema,
  districtIdParamSchema,
  sectorIdParamSchema,
  stateIdParamSchema,
  tradeIdParamSchema
} from '../validators/analyticsValidator.js';

export function createAnalyticsRouter(analyticsController) {
  const router = Router();

  router.get(
    '/overview',
    validateRequest({ query: analyticsFilterQuerySchema }),
    analyticsController.getOverview
  );

  router.get(
    '/geography',
    validateRequest({ query: analyticsFilterQuerySchema }),
    analyticsController.getGeography
  );

  router.get(
    '/geography/:stateId/districts',
    validateRequest({ params: stateIdParamSchema, query: analyticsFilterQuerySchema }),
    analyticsController.getStateDistricts
  );

  router.get(
    '/districts/:districtId',
    validateRequest({ params: districtIdParamSchema, query: analyticsFilterQuerySchema }),
    analyticsController.getDistrictDetail
  );

  router.get(
    '/sectors',
    validateRequest({ query: analyticsFilterQuerySchema }),
    analyticsController.getSectors
  );

  router.get(
    '/sectors/:sectorId',
    validateRequest({ params: sectorIdParamSchema, query: analyticsFilterQuerySchema }),
    analyticsController.getSectorDetail
  );

  router.get(
    '/trades',
    validateRequest({ query: analyticsFilterQuerySchema }),
    analyticsController.getTrades
  );

  router.get(
    '/trades/:tradeId',
    validateRequest({ params: tradeIdParamSchema, query: analyticsFilterQuerySchema }),
    analyticsController.getTradeDetail
  );

  return router;
}
