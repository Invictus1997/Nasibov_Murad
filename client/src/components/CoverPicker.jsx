import { COVER_ACCEPT } from '../upload/files.js';

export function CoverPicker({ cover, error, onSelect, onRemove }) {
  return (
    <div className="field">
      <span className="upload__label">Обкладинка</span>
      <div className="upload__cover-row">
        <div className="upload__cover">
          {cover ? <img src={cover.preview} alt="Обкладинка" /> : <span>♪</span>}
        </div>
        <div className="upload__cover-actions">
          <label className="button button--ghost">
            {cover ? 'Змінити' : 'Обрати зображення'}
            <input
              type="file"
              accept={COVER_ACCEPT}
              className="upload__file-input"
              onChange={(event) => {
                onSelect(event.target.files[0]);
                event.target.value = '';
              }}
            />
          </label>
          {cover && (
            <button type="button" className="button button--ghost" onClick={onRemove}>
              Прибрати
            </button>
          )}
          <span className="field__hint">JPG, PNG або WebP, до 5 МБ. Необов'язково.</span>
        </div>
      </div>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}
