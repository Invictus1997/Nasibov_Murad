import { Router } from 'express';
import { getGenres } from './genres.controller.js';

const router = Router();

router.get('/', getGenres);

export default router;
