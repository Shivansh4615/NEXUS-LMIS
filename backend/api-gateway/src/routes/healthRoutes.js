import { Router } from 'express';
import { getHealth, getReady } from '../controllers/healthController.js';
import { validateRequest } from '../middleware/validateRequest.js';
import { healthQuerySchema } from '../validators/healthValidator.js';

const router = Router();

router.get('/health', validateRequest({ query: healthQuerySchema }), getHealth);
router.get('/ready', getReady);

export default router;
