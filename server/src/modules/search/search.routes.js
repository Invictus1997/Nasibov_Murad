import { Router } from 'express';
import { searchAll } from './search.controller.js';
import { optionalAuth } from '../../middlewares/auth.middleware.js';

const router = Router();

// optionalAuth: шукати може і гість; з токеном заповнюється is_liked у треках
router.get('/', optionalAuth, searchAll);

export default router;
