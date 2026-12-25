import { Router } from 'express';
import { env } from '../config/env.js';
import { getConnectedMongoClient } from '../config/mongo.js';
import { createAnalyticsController } from '../controllers/analyticsController.js';
import { createDecisionController } from '../controllers/decisionController.js';
import { AnalyticsRepository } from '../repositories/analyticsRepository.js';
import { ForecastRepository } from '../repositories/forecastRepository.js';
import { AnalyticsService } from '../services/analyticsService.js';
import { IntelligenceDecisionService } from '../services/intelligenceDecisionService.js';
import { createAnalyticsRouter } from './analyticsRoutes.js';
import { createDecisionRouter } from './decisionRoutes.js';
import healthRoutes from './healthRoutes.js';

async function resolveIntelligenceDb() {
  const client = await getConnectedMongoClient();
  return client.db(env.mongoDbName);
}

export function createInternalRouter(overrides = {}) {
  const router = Router();
  const analyticsRepository =
    overrides.analyticsRepository || new AnalyticsRepository(resolveIntelligenceDb);
  const analyticsService =
    overrides.analyticsService || new AnalyticsService(analyticsRepository);
  const analyticsController =
    overrides.analyticsController || createAnalyticsController(analyticsService);

  const forecastRepository =
    overrides.forecastRepository || new ForecastRepository(resolveIntelligenceDb);
  const decisionService =
    overrides.decisionService || new IntelligenceDecisionService(forecastRepository);
  const decisionController =
    overrides.decisionController || createDecisionController(decisionService);

  router.use('/internal', healthRoutes);
  router.use('/internal', createAnalyticsRouter(analyticsController));
  router.use('/internal', createDecisionRouter(decisionController));

  return router;
}

export default createInternalRouter();
