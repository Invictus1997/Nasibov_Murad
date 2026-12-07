import { useCallback, useEffect, useRef, useState } from 'react';

// Списки з бекенду приходять як { items, pagination }, по 20 елементів.
// key — коли змінюється (інший користувач, вкладка чи запит), список завантажується заново.
export function usePagedList(fetchPage, key) {
  const [state, setState] = useState({ key: null, items: [], page: 1, hasMore: false });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const fetchRef = useRef(fetchPage);
  const requestId = useRef(0);

  useEffect(() => {
    fetchRef.current = fetchPage;
  });

  const load = useCallback(async (forKey, page) => {
    const id = ++requestId.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchRef.current(page);
      if (id !== requestId.current) return;
      setState((prev) => ({
        key: forKey,
        items: page === 1 || prev.key !== forKey ? data.items : [...prev.items, ...data.items],
        page,
        hasMore: Boolean(data.pagination?.hasMore),
      }));
    } catch (err) {
      if (id === requestId.current) setError(err);
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load(key, 1);
  }, [key, load]);

  const isCurrent = state.key === key;

  const setItems = useCallback(
    (update) =>
      setState((prev) => ({
        ...prev,
        items: typeof update === 'function' ? update(prev.items) : update,
      })),
    [],
  );

  return {
    items: isCurrent ? state.items : [],
    setItems,
    isLoading: isLoading || !isCurrent,
    error,
    hasMore: isCurrent && state.hasMore,
    loadMore: () => load(key, state.page + 1),
    reload: () => load(key, 1),
  };
}
