import { Router } from 'express';
import { env } from '../config/env.js';
import { PERMISSIONS, ROLES } from '../constants/rbac.js';
import { authorize } from '../middleware/authorize.js';
import { validateRequest } from '../middleware/validateRequest.js';
import {
  googleAuthBodySchema,
  loginBodySchema,
  refreshTokenBodySchema,
  registerBodySchema
} from '../schemas/authSchemas.js';

export function createAuthRouter({
  authController,
  authenticate,
  authRateLimiter,
  enableRbacProbeRoutes = env.nodeEnv !== 'production'
}) {
  const router = Router();

  router.post(
    '/register',
    authRateLimiter,
    validateRequest({ body: registerBodySchema }),
    authController.register
  );

  router.post(
    '/login',
    authRateLimiter,
    validateRequest({ body: loginBodySchema }),
    authController.login
  );

  router.post(
    '/google',
    authRateLimiter,
    validateRequest({ body: googleAuthBodySchema }),
    authController.googleAuth
  );

  router.post(
    '/refresh',
    authRateLimiter,
    validateRequest({ body: refreshTokenBodySchema }),
    authController.refresh
  );

  router.post(
    '/logout',
    authRateLimiter,
    validateRequest({ body: refreshTokenBodySchema }),
    authController.logout
  );

  router.get('/me', authenticate, authController.me);

  // Isolated Day 6 RBAC verification routes (do not expose future business dashboard logic)
  if (enableRbacProbeRoutes) {
    router.get(
      '/rbac/admin',
      authenticate,
      authorize({ roles: [ROLES.ADMIN], permissions: [PERMISSIONS.USERS_MANAGE] }),
      (req, res) => res.status(200).json({ status: 'ok', scope: 'admin', role: req.user.role })
    );

    router.get(
      '/rbac/planner',
      authenticate,
      authorize({ roles: [ROLES.ADMIN, ROLES.PLANNER], permissions: [PERMISSIONS.PLANNING_WRITE] }),
      (req, res) => res.status(200).json({ status: 'ok', scope: 'planner', role: req.user.role })
    );

    router.get(
      '/rbac/analyst',
      authenticate,
      authorize({
        roles: [ROLES.ADMIN, ROLES.PLANNER, ROLES.ANALYST],
        permissions: [PERMISSIONS.ANALYTICS_READ]
      }),
      (req, res) => res.status(200).json({ status: 'ok', scope: 'analyst', role: req.user.role })
    );

    router.get(
      '/rbac/training-provider',
      authenticate,
      authorize({
        roles: [ROLES.ADMIN, ROLES.TRAINING_PROVIDER],
        permissions: [PERMISSIONS.TRAINING_CAPACITY_WRITE]
      }),
      (req, res) =>
        res.status(200).json({ status: 'ok', scope: 'training_provider', role: req.user.role })
    );
  }

  return router;
}
