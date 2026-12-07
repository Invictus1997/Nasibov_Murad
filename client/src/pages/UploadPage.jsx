import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { createTrack, getGenres, requestUploadUrl, uploadToStorage } from '../api/tracks.js';
import { useAuth } from '../auth/useAuth.js';
import { CoverPicker } from '../components/CoverPicker.jsx';
import { FormField } from '../components/FormField.jsx';
import { useToast } from '../components/toast/useToast.js';
import { validateUploadForm } from '../upload/validation.js';
import {
  AUDIO_ACCEPT,
  DESCRIPTION_MAX,
  QUOTA_BYTES,
  TITLE_MAX,
  formatBytes,
  formatDuration,
  getAudioDuration,
  prepareCover,
  titleFromFileName,
  validateAudio,
  validateCover,
  withMimeType,
} from '../upload/files.js';
import './AuthPage.css';
import './UploadPage.css';

const EMPTY = { title: '', genre_id: '', description: '', rights: false };

const FIELD_BY_CODE = {
  QUOTA_EXCEEDED: 'audio',
  FILE_TOO_LARGE: 'audio',
  INVALID_FILE_TYPE: 'audio',
  INVALID_FILE_SIGNATURE: 'audio',
  INVALID_COVER: 'cover',
};

export default function UploadPage() {
  const { user, updateUser } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [genres, setGenres] = useState([]);
  const [audio, setAudio] = useState(null);
  const [isReadingAudio, setIsReadingAudio] = useState(false);
  const [cover, setCover] = useState(null);
  const [progress, setProgress] = useState(null);
  const abortRef = useRef(null);

  const hasQuota = user?.quota_used_bytes != null;
  const quotaUsed = Number(user?.quota_used_bytes) || 0;
  const isUploading = progress !== null;

  useEffect(() => {
    getGenres()
      .then(setGenres)
      .catch(() => setGenres([]));
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    if (!cover) return undefined;
    return () => URL.revokeObjectURL(cover.preview);
  }, [cover]);

  useEffect(() => {
    if (!isUploading) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isUploading]);

  function setFieldError(name, message) {
    setErrors((prev) => ({ ...prev, [name]: message }));
  }

  function handleChange(event) {
    const { name, value, type, checked } = event.target;
    setForm((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    setFieldError(name, undefined);
  }

  async function selectAudio(file) {
    if (!file || isUploading) return;
    const error = validateAudio(file, quotaUsed);
    if (error) {
      setAudio(null);
      setFieldError('audio', error);
      return;
    }
    setFieldError('audio', undefined);
    setIsReadingAudio(true);
    try {
      const duration = await getAudioDuration(file);
      setAudio({ file: withMimeType(file), duration });
      setForm((prev) => (prev.title ? prev : { ...prev, title: titleFromFileName(file.name) }));
      setFieldError('title', undefined);
    } catch {
      setAudio(null);
      setFieldError('audio', 'Не вдалося прочитати файл. Можливо, він пошкоджений.');
    } finally {
      setIsReadingAudio(false);
    }
  }

  function selectCover(file) {
    if (!file) return;
    const error = validateCover(file);
    if (error) {
      setFieldError('cover', error);
      return;
    }
    setFieldError('cover', undefined);
    setCover({ file: prepareCover(file), preview: URL.createObjectURL(file) });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateUploadForm(form, audio);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;

    const controller = new AbortController();
    abortRef.current = controller;
    const files = [audio.file, cover?.file].filter(Boolean);
    const total = files.reduce((sum, file) => sum + file.size, 0);
    const loaded = files.map(() => 0);
    const report = (index) => (bytes) => {
      loaded[index] = bytes;
      setProgress({ loaded: loaded.reduce((a, b) => a + b, 0), total });
    };
    setProgress({ loaded: 0, total });

    try {
      const audioTarget = await requestUploadUrl({ type: 'audio', file: audio.file });
      const coverTarget = cover
        ? await requestUploadUrl({ type: 'cover', file: cover.file })
        : null;

      await Promise.all([
        uploadToStorage(audioTarget.upload_url, audio.file, {
          onProgress: report(0),
          signal: controller.signal,
        }),
        coverTarget &&
          uploadToStorage(coverTarget.upload_url, cover.file, {
            onProgress: report(1),
            signal: controller.signal,
          }),
      ]);

      const track = await createTrack({
        title: form.title.trim(),
        description: form.description.trim() || null,
        genre_id: form.genre_id ? Number(form.genre_id) : null,
        audio_key: audioTarget.key,
        cover_key: coverTarget?.key || null,
        duration_seconds: audio.duration,
      });

      updateUser({ quota_used_bytes: quotaUsed + audio.file.size });
      toast.success('Трек опубліковано');
      navigate(`/track/${track.id}`, { replace: true });
    } catch (err) {
      controller.abort();
      setProgress(null);
      if (err.code === 'ABORTED') {
        toast.info('Завантаження скасовано');
        return;
      }
      const field = FIELD_BY_CODE[err.code];
      if (field) setFieldError(field, err.message);
      else setServerError(err.message);
    } finally {
      abortRef.current = null;
    }
  }

  const percent = progress?.total ? Math.round((progress.loaded / progress.total) * 100) : 0;

  return (
    <section className="upload">
      <h1>Завантаження треку</h1>

      {hasQuota && (
        <p className="upload__quota">
          Використано {formatBytes(quotaUsed)} з {formatBytes(QUOTA_BYTES)}
        </p>
      )}

      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <p className="auth__error" role="alert">
            {serverError}
          </p>
        )}

        <fieldset className="upload__fieldset" disabled={isUploading}>
          <AudioDrop
            audio={audio}
            isReading={isReadingAudio}
            error={errors.audio}
            onSelect={selectAudio}
          />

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

          <label className="upload__rights">
            <input
              type="checkbox"
              name="rights"
              checked={form.rights}
              aria-invalid={Boolean(errors.rights)}
              onChange={handleChange}
            />
            <span>Я маю права на публікацію цього треку</span>
          </label>
          {errors.rights && <p className="field__error">{errors.rights}</p>}
        </fieldset>

        {isUploading ? (
          <div className="upload__progress">
            <div
              className="upload__bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <div className="upload__progress-row">
              <span>
                {percent < 100
                  ? `${percent}% · ${formatBytes(progress.loaded)} з ${formatBytes(progress.total)}`
                  : 'Перевіряємо файл…'}
              </span>
              <button
                type="button"
                className="button button--ghost"
                onClick={() => abortRef.current?.abort()}
              >
                Скасувати
              </button>
            </div>
          </div>
        ) : (
          <button type="submit" className="button auth__submit" disabled={isReadingAudio}>
            Опублікувати
          </button>
        )}
      </form>
    </section>
  );
}

function AudioDrop({ audio, isReading, error, onSelect }) {
  const [isOver, setIsOver] = useState(false);

  function handleDrop(event) {
    event.preventDefault();
    setIsOver(false);
    onSelect(event.dataTransfer.files[0]);
  }

  return (
    <div className="field">
      <span className="upload__label">Аудіофайл</span>
      <label
        className={`upload__drop${isOver ? ' upload__drop--over' : ''}${error ? ' upload__drop--error' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={handleDrop}
      >
        <input
          type="file"
          accept={AUDIO_ACCEPT}
          className="upload__file-input"
          aria-invalid={Boolean(error)}
          onChange={(event) => {
            onSelect(event.target.files[0]);
            event.target.value = '';
          }}
        />
        {isReading ? (
          <span>Читаємо файл…</span>
        ) : audio ? (
          <span className="upload__file">
            <strong>{audio.file.name}</strong>
            <span>
              {formatBytes(audio.file.size)} · {formatDuration(audio.duration)} · натисніть, щоб
              замінити
            </span>
          </span>
        ) : (
          <span className="upload__file">
            <strong>Перетягніть файл сюди або натисніть, щоб обрати</strong>
            <span>MP3, WAV, OGG або FLAC, до 200 МБ</span>
          </span>
        )}
      </label>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
