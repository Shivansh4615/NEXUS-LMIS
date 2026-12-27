import { Router } from 'express';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  alertQuerySchema,
  forecastQuerySchema,
  gapQuerySchema,
  recommendationQuerySchema
} from '../validators/decisionValidator.js';

export function createDecisionRouter(decisionController) {
  const router = Router();

  router.get('/forecasts/models', decisionController.getModels);

  router.get(
    '/forecasts',
    validateRequest({ query: forecastQuerySchema }),
    decisionController.getDemandForecasts
  );

  router.get(
    '/forecasts/demand',
    validateRequest({ query: forecastQuerySchema }),
    decisionController.getDemandForecasts
  );

  router.get(
    '/analytics/gaps',
    validateRequest({ query: gapQuerySchema }),
    decisionController.getGaps
  );

  router.get(
    '/analytics/shortages',
    validateRequest({ query: gapQuerySchema }),
    decisionController.getShortages
  );

  router.get(
    '/analytics/oversupply',
    validateRequest({ query: gapQuerySchema }),
    decisionController.getOversupply
  );

  router.get(
    '/alerts',
    validateRequest({ query: alertQuerySchema }),
    decisionController.getAlerts
  );

  router.get(
    '/recommendations',
    validateRequest({ query: recommendationQuerySchema }),
    decisionController.getRecommendations
  );

  router.get('/data-sources', decisionController.getDataSources);

  return router;
}
