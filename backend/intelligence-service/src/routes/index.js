import { Router } from 'express';
import healthRoutes from './healthRoutes.js';

const router = Router();

router.use('/internal', healthRoutes);

export default router;
