import { asyncHandler } from '../../utils/httpError.js';
import { search } from './search.service.js';

// GET /api/search?q=&type=tracks|users|playlists&page=
export const searchAll = asyncHandler(async (req, res) => {
  res.json(await search({ query: req.query, currentUserId: req.user?.id || null }));
});
