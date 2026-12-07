import { useState } from 'react';
import { createReport } from '../api/reports.js';
import { REPORT_REASONS } from '../utils/reports.js';
import { Modal } from './Modal.jsx';
import { useToast } from './toast/useToast.js';

const COMMENT_MAX = 1000;

// Скарга на трек або плейлист (ТЗ п. 3.5). Повторна скарга на той самий об'єкт — помилка 409.
export function ReportDialog({ targetType, targetId, title, onClose }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!reason) {
      setError('Оберіть причину');
      return;
    }
    setIsBusy(true);
    try {
      await createReport({
        target_type: targetType,
        target_id: targetId,
        reason,
        comment: comment.trim() || undefined,
      });
      toast.success('Скаргу надіслано. Дякуємо!');
      onClose();
    } catch (err) {
      setError(err.message);
      setIsBusy(false);
    }
  }

  return (
    <Modal title="Поскаржитися" onClose={onClose}>
      <form className="playlist-form" onSubmit={handleSubmit} noValidate>
        <p className="modal__text">
          {targetType === 'track' ? 'Трек' : 'Плейлист'} «{title}»
        </p>
        <fieldset className="radio-list">
          <legend>Причина</legend>
          {REPORT_REASONS.map((item) => (
            <label key={item.id} className="checkbox">
              <input
                type="radio"
                name="reason"
                value={item.id}
                checked={reason === item.id}
                onChange={() => {
                  setReason(item.id);
                  setError('');
                }}
              />
              <span>{item.label}</span>
            </label>
          ))}
        </fieldset>
        <div className="field">
          <label htmlFor="report-comment">Коментар (необов'язково)</label>
          <textarea
            id="report-comment"
            rows={3}
            maxLength={COMMENT_MAX}
            value={comment}
            onChange={(event) => setComment(event.target.value)}
          />
        </div>
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
        <div className="modal__actions">
          <button type="button" className="button button--ghost" onClick={onClose}>
            Скасувати
          </button>
          <button type="submit" className="button" disabled={isBusy}>
            Надіслати
          </button>
        </div>
      </form>
    </Modal>
  );
}
