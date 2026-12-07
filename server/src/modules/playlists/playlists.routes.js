import { Router } from 'express';
import { optionalAuth, requireAuth } from '../../middlewares/auth.middleware.js';
import * as controller from './playlists.controller.js';

// Усе з розділу 5 ТЗ. Що користувач саме власник, перевіряє сервіс.
const router = Router();

router.post('/', requireAuth, controller.create);
router.get('/:id', optionalAuth, controller.getOne);
router.patch('/:id', requireAuth, controller.update);
router.delete('/:id', requireAuth, controller.remove);
router.post('/:id/tracks', requireAuth, controller.addTrack);
router.delete('/:id/tracks/:trackId', requireAuth, controller.removeTrack);
router.put('/:id/order', requireAuth, controller.reorder);

export default router;
