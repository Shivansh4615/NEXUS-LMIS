import { Router } from 'express';
import { ROLES } from '../constants/rbac.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  eventIdParamsSchema,
  ingestionRequestBodySchema
} from '../schemas/ingestionSchemas.js';

export function createIngestionRouter({
  authenticate,
  ingestionController,
  ingestionRateLimiter = (_req, _res, next) => next()
}) {
  const router = Router();

  router.get('/health', ingestionController.getKafkaHealth);

  router.post(
    '/requests',
    authenticate,
    ingestionRateLimiter,
    authorize({ roles: [ROLES.ADMIN, ROLES.PLANNER, ROLES.TRAINING_PROVIDER] }),
    validateRequest({ body: ingestionRequestBodySchema }),
    ingestionController.requestIngestion
  );

  router.get(
    '/events/:eventId',
    authenticate,
    authorize({
      roles: [ROLES.ADMIN, ROLES.PLANNER, ROLES.ANALYST, ROLES.TRAINING_PROVIDER]
    }),
    validateRequest({ params: eventIdParamsSchema }),
    ingestionController.getEventStatus
  );

  return router;
}
