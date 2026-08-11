import { Router } from 'express';
import authRoutes from './auth.routes.js';
import userRoutes from './user.routes.js';
import documentRoutes from './document.routes.js';

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok', service: 'rolegate-api' }));
router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/documents', documentRoutes);

export default router;
