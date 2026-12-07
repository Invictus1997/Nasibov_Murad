import { useState } from 'react';
import { PLAYLIST_TITLE_MAX, validatePlaylist } from '../utils/playlist.js';
import { FormField } from './FormField.jsx';

// Форма назви і приватності. Використовується і для створення, і для редагування плейлиста.
export function PlaylistForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [isPrivate, setIsPrivate] = useState(Boolean(initial?.is_private));
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validatePlaylist({ title });
    setError(found || '');
    if (found) return;
    setIsBusy(true);
    try {
      await onSubmit({ title: title.trim(), is_private: isPrivate });
    } catch (err) {
      setError(err.message);
      setIsBusy(false);
    }
  }

  return (
    <form className="playlist-form" onSubmit={handleSubmit} noValidate>
      <FormField
        label="Назва"
        name="title"
        value={title}
        error={error}
        maxLength={PLAYLIST_TITLE_MAX}
        autoFocus
        onChange={(event) => {
          setTitle(event.target.value);
          setError('');
        }}
      />
      <label className="checkbox">
        <input
          type="checkbox"
          checked={isPrivate}
          onChange={(event) => setIsPrivate(event.target.checked)}
        />
        <span>Приватний: бачите лише ви</span>
      </label>
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onCancel}>
          Скасувати
        </button>
        <button type="submit" className="button" disabled={isBusy}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
