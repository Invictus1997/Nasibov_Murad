import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth.middleware.js';
import { reportLimiter } from '../../middlewares/rateLimit.middleware.js';
import { create } from './reports.controller.js';

// Надіслати скаргу може будь-який користувач, що увійшов (гість — ні, ТЗ 3.1).
// Список і закриття скарг — у admin.routes.js (лише модератори).
const router = Router();

router.post('/', requireAuth, reportLimiter, create);

export default router;
