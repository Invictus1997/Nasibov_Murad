import { Router } from 'express';
import {
  listTracks,
  listPopularTracks,
  listRecommendedTracks,
  listAutoplayTracks,
  getTrack,
  patchTrack,
  removeTrack,
  addPlay,
  requestUploadUrl,
  publishTrack,
  addLike,
  removeLike,
} from './tracks.controller.js';
import { optionalAuth, requireAuth } from '../../middlewares/auth.middleware.js';

const router = Router();

// Завантаження треку (ТЗ 4.1): спершу pre-signed URL, потім підтвердження з метаданими
router.post('/upload-url', requireAuth, requestUploadUrl);
router.post('/', requireAuth, publishTrack);

// optionalAuth: працює і для гостя; якщо є токен — знаємо користувача (для is_liked)
router.get('/', optionalAuth, listTracks);
// /popular має йти до /:id, інакше Express прийме 'popular' за id
router.get('/popular', optionalAuth, listPopularTracks);
router.get('/recommended', optionalAuth, listRecommendedTracks);
router.post('/autoplay', optionalAuth, listAutoplayTracks);
router.get('/:id', optionalAuth, getTrack);

// requireAuth: лише для того, хто увійшов. Що це саме автор, перевіряє сервіс.
router.patch('/:id', requireAuth, patchTrack);
router.delete('/:id', requireAuth, removeTrack);

// Лайк = збереження (ТЗ 7), лише для того, хто увійшов
router.post('/:id/like', requireAuth, addLike);
router.delete('/:id/like', requireAuth, removeLike);

// Прослуховування може зарахувати і гість, тому optionalAuth
router.post('/:id/plays', optionalAuth, addPlay);

export default router;
