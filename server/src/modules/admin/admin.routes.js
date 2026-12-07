import { Router } from 'express';
import { requireAuth, requireRole } from '../../middlewares/auth.middleware.js';
import * as controller from './admin.controller.js';
import * as reports from '../reports/reports.controller.js';

const router = Router();

// Усі маршрути нижче: спершу requireAuth (хто це), потім requireRole (чи має право).
// Аналог у ASP.NET: [Authorize(Roles = "moderator,admin")] на весь контролер.
router.use(requireAuth, requireRole('moderator', 'admin'));

router.get('/users', controller.listUsers);
router.post('/users/:id/ban', controller.banUser);
router.post('/users/:id/unban', controller.unbanUser);

router.post('/tracks/:id/hide', controller.hide('tracks', true));
router.post('/tracks/:id/unhide', controller.hide('tracks', false));
router.post('/playlists/:id/hide', controller.hide('playlists', true));
router.post('/playlists/:id/unhide', controller.hide('playlists', false));

// Скарги (картка 3.3)
router.get('/reports', reports.list);
router.patch('/reports/:id', reports.close);

// Призначення ролей — лише адміністратор
router.patch('/users/:id/role', requireRole('admin'), controller.setRole);

export default router;
