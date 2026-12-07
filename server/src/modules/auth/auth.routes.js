import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  google,
  googleComplete,
  forgotPassword,
  resetPasswordHandler,
  changePasswordHandler,
} from './auth.controller.js';
import { requireAuth } from '../../middlewares/auth.middleware.js';
import { authLimiter } from '../../middlewares/rateLimit.middleware.js';

const router = Router();

router.post('/register', authLimiter, register);
router.post('/login', authLimiter, login);
router.post('/refresh', refresh);
router.post('/logout', logout);
router.post('/google', authLimiter, google);
router.post('/google/complete', authLimiter, googleComplete);
router.post('/forgot-password', authLimiter, forgotPassword);
router.post('/reset-password', authLimiter, resetPasswordHandler);
router.post('/change-password', requireAuth, changePasswordHandler);

// Profile endpoint to test requireAuth
router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

export default router;
