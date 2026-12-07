// Спільний «хвіст» для списків: завантаження, помилка, порожньо або «Показати ще».
export function ListFooter({ list, empty }) {
  if (list.error) {
    return (
      <div className="list-footer">
        <p className="list-footer__error">{list.error.message}</p>
        <button type="button" className="button button--ghost" onClick={list.reload}>
          Спробувати ще раз
        </button>
      </div>
    );
  }
  if (list.isLoading) return <p className="list-footer">Завантаження…</p>;
  if (!list.items.length) return <p className="list-footer">{empty}</p>;
  if (!list.hasMore) return null;
  return (
    <div className="list-footer">
      <button type="button" className="button button--ghost" onClick={list.loadMore}>
        Показати ще
      </button>
    </div>
  );
}
