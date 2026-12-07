import { useState } from 'react';
import { Modal } from './Modal.jsx';

export function ConfirmDialog({ title, text, confirmLabel = 'Видалити', onConfirm, onClose }) {
  const [isBusy, setIsBusy] = useState(false);

  async function handleConfirm() {
    setIsBusy(true);
    try {
      await onConfirm();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <p className="modal__text">{text}</p>
      <div className="modal__actions">
        <button type="button" className="button button--ghost" onClick={onClose}>
          Скасувати
        </button>
        <button
          type="button"
          className="button button--danger"
          disabled={isBusy}
          onClick={handleConfirm}
        >
          {isBusy ? 'Зачекайте…' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
