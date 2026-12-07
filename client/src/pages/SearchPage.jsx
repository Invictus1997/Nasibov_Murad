import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { search } from '../api/search.js';
import { ListFooter } from '../components/ListFooter.jsx';
import { PlaylistGrid } from '../components/PlaylistGrid.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { TrackList } from '../components/TrackList.jsx';
import { UserList } from '../components/UserList.jsx';
import { useDebouncedValue } from '../hooks/useDebouncedValue.js';
import { usePagedList } from '../hooks/usePagedList.js';
import { updateById, withoutId } from '../utils/list.js';
import './SearchPage.css';

const TABS = [
  { id: 'tracks', label: 'Треки' },
  { id: 'users', label: 'Користувачі' },
  { id: 'playlists', label: 'Плейлисти' },
];

const MIN_LENGTH = 2;
const DEBOUNCE_MS = 300;

// Запит і вкладка живуть в адресі (?q=...&type=...), тому результатом пошуку можна поділитися.
export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') || '';
  const type = TABS.some((tab) => tab.id === params.get('type')) ? params.get('type') : 'tracks';

  const [input, setInput] = useState(urlQuery);
  const debounced = useDebouncedValue(input.trim(), DEBOUNCE_MS);

  // Новий запит із хедера має потрапити в поле.
  useEffect(() => {
    setInput((prev) => (prev.trim() === urlQuery ? prev : urlQuery));
  }, [urlQuery]);

  useEffect(() => {
    if (debounced === urlQuery.trim()) return;
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (debounced) next.set('q', debounced);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  }, [debounced, urlQuery, setParams]);

  const query = urlQuery.trim();
  const isReady = query.length >= MIN_LENGTH;

  function changeTab(id) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('type', id);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <section>
      <h1>Пошук</h1>
      <input
        type="search"
        className="search-input"
        placeholder="Назва треку, жанр, автор, плейлист"
        aria-label="Пошук"
        value={input}
        autoFocus
        onChange={(event) => setInput(event.target.value)}
      />
      <Tabs tabs={TABS} active={type} onChange={changeTab} />
      {isReady ? (
        <Results key={`${type}:${query}`} query={query} type={type} />
      ) : (
        <p className="page__hint">Введіть щонайменше {MIN_LENGTH} символи.</p>
      )}
    </section>
  );
}

function Results({ query, type }) {
  const list = usePagedList((page) => search(query, type, page), `${type}:${query}`);

  return (
    <>
      {type === 'tracks' && (
        <TrackList
          tracks={list.items}
          onChange={(id, changes) => list.setItems(updateById(id, changes))}
          onDeleted={(id) => list.setItems(withoutId(id))}
        />
      )}
      {type === 'users' && <UserList users={list.items} />}
      {type === 'playlists' && <PlaylistGrid playlists={list.items} />}
      <ListFooter list={list} empty={`За запитом «${query}» нічого не знайдено.`} />
    </>
  );
}
