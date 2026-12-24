import { Router } from 'express';
import { env } from '../config/env.js';
import { getConnectedMongoClient } from '../config/mongo.js';
import { createAnalyticsController } from '../controllers/analyticsController.js';
import { AnalyticsRepository } from '../repositories/analyticsRepository.js';
import { AnalyticsService } from '../services/analyticsService.js';
import { createAnalyticsRouter } from './analyticsRoutes.js';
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

  router.use('/internal', healthRoutes);
  router.use('/internal', createAnalyticsRouter(analyticsController));

  return router;
}

export default createInternalRouter();
