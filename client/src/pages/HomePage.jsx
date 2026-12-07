import { useCallback, useState } from 'react';
import { getNewTracks, getPopularTracks, getRecommendedTracks } from '../api/tracks.js';
import { useAuth } from '../auth/useAuth.js';
import { ListFooter } from '../components/ListFooter.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { usePagedList } from '../hooks/usePagedList.js';
import { updateById, withoutId } from '../utils/list.js';

export default function HomePage() {
  const { user } = useAuth();
  const popular = usePagedList(getPopularTracks, 'popular');
  const fresh = usePagedList(getNewTracks, 'new');

  // Рекомендації (картка 3.5). Для гостей і нових користувачів бекенд віддає популярні
  // (холодний старт, ТЗ 8.2) — тоді окремий блок не показуємо, популярні вже є вище.
  const [recommendedSource, setRecommendedSource] = useState(null);
  const fetchRecommended = useCallback(
    (page) =>
      getRecommendedTracks(page).then((data) => {
        setRecommendedSource(data.source);
        return data;
      }),
    [],
  );
  const recommended = usePagedList(fetchRecommended, `recommended-${user?.id || 'guest'}`);

  return (
    <>
      {user && recommendedSource === 'personal' && recommended.items.length > 0 && (
        <FeedSection title="Рекомендовані для вас" list={recommended} />
      )}
      <FeedSection title="Популярні треки" list={popular} />
      <FeedSection title="Нові треки" list={fresh} />
    </>
  );
}

function FeedSection({ title, list }) {
  return (
    <section className="section">
      <h2>{title}</h2>
      <TrackList
        tracks={list.items}
        onChange={(id, changes) => list.setItems(updateById(id, changes))}
        onDeleted={(id) => list.setItems(withoutId(id))}
      />
      <ListFooter list={list} empty="Треків поки немає." />
    </section>
  );
}
