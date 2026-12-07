// Спільна пагінація для всіх списків: ?page=1&limit=20 (максимум 50).
export function getPaging(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}

// Формат відповіді, який чекає фронтенд: { items, pagination }
export function pagedResult(items, total, { page, limit }) {
  const totalPages = Math.ceil(total / limit);
  return {
    items,
    pagination: { page, limit, total, totalPages, hasMore: page < totalPages },
  };
}
