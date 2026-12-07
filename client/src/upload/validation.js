import { DESCRIPTION_MAX, TITLE_MAX } from './files.js';

export function validateTrackMeta(form) {
  const errors = {};
  const title = form.title.trim();
  if (!title) errors.title = 'Введіть назву треку';
  else if (title.length > TITLE_MAX) errors.title = `Не більше ${TITLE_MAX} символів`;
  if (form.description.length > DESCRIPTION_MAX)
    errors.description = `Не більше ${DESCRIPTION_MAX} символів`;
  return errors;
}

export function validateUploadForm(form, audio) {
  const errors = validateTrackMeta(form);
  if (!audio) errors.audio = 'Оберіть аудіофайл';
  if (!form.rights) errors.rights = 'Підтвердіть, що маєте права на публікацію';
  return errors;
}
