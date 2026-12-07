import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  deleteTrack,
  getGenres,
  getTrack,
  requestUploadUrl,
  updateTrack,
  uploadToStorage,
} from '../api/tracks.js';
import { useAuth } from '../auth/useAuth.js';
import { ConfirmDialog } from '../components/ConfirmDialog.jsx';
import { CoverPicker } from '../components/CoverPicker.jsx';
import { FormField } from '../components/FormField.jsx';
import { useToast } from '../components/toast/useToast.js';
import { DESCRIPTION_MAX, TITLE_MAX, prepareCover, validateCover } from '../upload/files.js';
import { validateTrackMeta } from '../upload/validation.js';
import NotFoundPage from './NotFoundPage.jsx';
import './AuthPage.css';
import './UploadPage.css';

// Картка 2.10. Аудіофайл замінити не можна (п. 4.3 ТЗ), лише назву, опис, жанр і обкладинку.
export default function EditTrackPage() {
  const { id } = useParams();
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [state, setState] = useState({ id: null, track: null, error: null });
  const [genres, setGenres] = useState([]);
  const [form, setForm] = useState(null);
  const [cover, setCover] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getTrack(id)
      .then((track) => {
        if (cancelled) return;
        setState({ id, track, error: null });
        setForm({
          title: track.title,
          description: track.description || '',
          genre_id: track.genre ? String(track.genre.id) : '',
        });
        setCover(track.cover_url ? { preview: track.cover_url, file: null } : null);
      })
      .catch((error) => !cancelled && setState({ id, track: null, error }));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    getGenres()
      .then(setGenres)
      .catch(() => setGenres([]));
  }, []);

  useEffect(() => {
    if (!cover?.file) return undefined;
    return () => URL.revokeObjectURL(cover.preview);
  }, [cover]);

  if (state.id !== id) return <p className="page__hint">Завантаження…</p>;
  if (state.error?.status === 404) return <NotFoundPage />;
  if (state.error) return <p className="list-footer__error">{state.error.message}</p>;

  const track = state.track;
  if (track.author.id !== user.id) {
    return (
      <section className="page page--center">
        <h1>Немає доступу</h1>
        <p className="page__hint">Редагувати трек може лише його автор.</p>
        <Link to={`/track/${track.id}`} className="button">
          До треку
        </Link>
      </section>
    );
  }

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  function selectCover(file) {
    if (!file) return;
    const error = validateCover(file);
    setErrors((prev) => ({ ...prev, cover: error || undefined }));
    if (!error) setCover({ file: prepareCover(file), preview: URL.createObjectURL(file) });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateTrackMeta(form);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;

    setIsSaving(true);
    try {
      const fields = {
        title: form.title.trim(),
        description: form.description.trim() || null,
        genre_id: form.genre_id ? Number(form.genre_id) : null,
      };
      // cover_key: не передаємо — без змін, null — прибрати, рядок — нова обкладинка.
      if (cover?.file) {
        const target = await requestUploadUrl({ type: 'cover', file: cover.file });
        await uploadToStorage(target.upload_url, cover.file);
        fields.cover_key = target.key;
      } else if (!cover && track.cover_url) {
        fields.cover_key = null;
      }
      await updateTrack(track.id, fields);
      toast.success('Зміни збережено');
      navigate(`/track/${track.id}`);
    } catch (err) {
      if (err.code === 'INVALID_COVER') setErrors((prev) => ({ ...prev, cover: err.message }));
      else setServerError(err.message);
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    try {
      await deleteTrack(track.id);
      const used = Number(user.quota_used_bytes);
      if (Number.isFinite(used)) {
        updateUser({ quota_used_bytes: Math.max(0, used - Number(track.size_bytes || 0)) });
      }
      toast.success('Трек видалено');
      navigate(`/user/${user.username}`, { replace: true });
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <section className="upload">
      <div className="page-head">
        <h1>Редагування треку</h1>
        <Link to={`/track/${track.id}`}>До треку</Link>
      </div>

      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <p className="auth__error" role="alert">
            {serverError}
          </p>
        )}
        <fieldset className="upload__fieldset" disabled={isSaving}>
          <FormField
            label="Назва"
            name="title"
            value={form.title}
            error={errors.title}
            maxLength={TITLE_MAX}
            onChange={handleChange}
          />

          <div className="field">
            <label htmlFor="field-genre_id">Жанр</label>
            <select
              id="field-genre_id"
              name="genre_id"
              value={form.genre_id}
              onChange={handleChange}
            >
              <option value="">Без жанру</option>
              {genres.map((genre) => (
                <option key={genre.id} value={genre.id}>
                  {genre.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="field-description">Опис</label>
            <textarea
              id="field-description"
              name="description"
              rows={4}
              value={form.description}
              aria-invalid={Boolean(errors.description)}
              onChange={handleChange}
            />
            <p className={errors.description ? 'field__error' : 'field__hint'}>
              {errors.description || `${form.description.length} / ${DESCRIPTION_MAX}`}
            </p>
          </div>

          <CoverPicker
            cover={cover}
            error={errors.cover}
            onSelect={selectCover}
            onRemove={() => setCover(null)}
          />
        </fieldset>

        <button type="submit" className="button auth__submit" disabled={isSaving}>
          {isSaving ? 'Збереження…' : 'Зберегти зміни'}
        </button>
      </form>

      <div className="danger-zone">
        <div>
          <h2>Видалити трек</h2>
          <p className="page__hint">
            Трек зникне з профілю і пошуку, а місце в квоті звільниться. У чужих плейлистах він
            стане сірим з позначкою «Видалено автором».
          </p>
        </div>
        <button type="button" className="button button--danger" onClick={() => setIsDeleting(true)}>
          Видалити
        </button>
      </div>

      {isDeleting && (
        <ConfirmDialog
          title="Видалити трек?"
          text={`«${track.title}» буде видалено. Скасувати це не можна.`}
          onConfirm={handleDelete}
          onClose={() => setIsDeleting(false)}
        />
      )}
    </section>
  );
}
