import { Router } from 'express';
import { getHealth } from '../controllers/healthController.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { healthQuerySchema } from '../validators/healthValidator.js';

const router = Router();

router.get('/health', validateRequest({ query: healthQuerySchema }), getHealth);

export default router;
