import { useEffect, useState } from 'react';
import { uploadToStorage } from '../api/tracks.js';
import { requestAvatarUploadUrl, updateMe } from '../api/users.js';
import { useAuth } from '../auth/useAuth.js';
import { COVER_ACCEPT, prepareCover, validateCover } from '../upload/files.js';
import { Avatar } from './Cover.jsx';
import { FormField } from './FormField.jsx';
import { useToast } from './toast/useToast.js';

const DISPLAY_NAME_MAX = 50;

// Профіль (ТЗ 2.2, картка 2.10): display name і аватар. Username не змінюється.
export function ProfileSettingsSection() {
  const { user, updateUser } = useAuth();
  const toast = useToast();
  const [displayName, setDisplayName] = useState(user.display_name);
  // avatar: undefined — без змін, null — прибрати, { file, preview } — новий
  const [avatar, setAvatar] = useState(undefined);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  // Звільняємо object URL попереднього прев'ю
  useEffect(() => () => avatar?.preview && URL.revokeObjectURL(avatar.preview), [avatar]);

  const shownAvatarUrl =
    avatar === undefined ? user.avatar_url : avatar === null ? null : avatar.preview;
  const nameChanged = displayName.trim() !== user.display_name;
  const isDirty = nameChanged || avatar !== undefined;

  function handleFile(raw) {
    if (!raw) return;
    const file = prepareCover(raw);
    const error = validateCover(file);
    if (error) {
      setErrors((prev) => ({ ...prev, avatar: error.replace('Обкладинка', 'Аватар') }));
      return;
    }
    setErrors((prev) => ({ ...prev, avatar: undefined }));
    setAvatar({ file, preview: URL.createObjectURL(file) });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const name = displayName.trim();
    if (!name || name.length > DISPLAY_NAME_MAX) {
      setErrors((prev) => ({ ...prev, displayName: `Від 1 до ${DISPLAY_NAME_MAX} символів` }));
      return;
    }

    setIsSaving(true);
    try {
      const fields = {};
      if (nameChanged) fields.display_name = name;
      if (avatar === null) fields.avatar_key = null;
      if (avatar?.file) {
        const target = await requestAvatarUploadUrl(avatar.file);
        await uploadToStorage(target.upload_url, avatar.file);
        fields.avatar_key = target.key;
      }
      const updated = await updateMe(fields);
      updateUser({ display_name: updated.display_name, avatar_url: updated.avatar_url });
      setAvatar(undefined);
      toast.success('Профіль оновлено');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="section settings-section">
      <h2>Профіль</h2>
      <form onSubmit={handleSubmit} noValidate>
        <div className="settings-avatar">
          <Avatar user={{ ...user, avatar_url: shownAvatarUrl }} size={96} />
          <div className="settings-avatar__actions">
            <label className="button button--ghost">
              {shownAvatarUrl ? 'Змінити аватар' : 'Завантажити аватар'}
              <input
                type="file"
                accept={COVER_ACCEPT}
                className="upload__file-input"
                onChange={(event) => {
                  handleFile(event.target.files[0]);
                  event.target.value = '';
                }}
              />
            </label>
            {shownAvatarUrl && (
              <button
                type="button"
                className="button button--ghost"
                onClick={() => setAvatar(null)}
              >
                Прибрати
              </button>
            )}
            <span className="field__hint">JPG, PNG або WebP, до 5 МБ.</span>
            {errors.avatar && <p className="field__error">{errors.avatar}</p>}
          </div>
        </div>

        <FormField
          label="Ім'я, яке бачать інші"
          name="display_name"
          value={displayName}
          maxLength={DISPLAY_NAME_MAX}
          error={errors.displayName}
          hint={`Username @${user.username} змінити не можна.`}
          onChange={(event) => {
            setDisplayName(event.target.value);
            setErrors((prev) => ({ ...prev, displayName: undefined }));
          }}
        />

        <button type="submit" className="button" disabled={!isDirty || isSaving}>
          {isSaving ? 'Збереження…' : 'Зберегти'}
        </button>
      </form>
    </section>
  );
}
