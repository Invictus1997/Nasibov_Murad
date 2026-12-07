import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { FormField } from './FormField.jsx';
import { Modal } from './Modal.jsx';
import { useToast } from './toast/useToast.js';

// Видалення акаунта (ТЗ 2.3, картка 3.6): модальне підтвердження з паролем.
// Акаунт можна відновити, увійшовши протягом 30 днів.
export function DeleteAccountSection() {
  const { deleteAccount } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  function close() {
    setIsOpen(false);
    setConfirmation('');
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!confirmation) {
      setError('Введіть пароль');
      return;
    }
    setIsBusy(true);
    try {
      await deleteAccount(confirmation);
      toast.success('Акаунт видалено. Його можна відновити протягом 30 днів, просто увійшовши');
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setIsBusy(false);
    }
  }

  return (
    <section className="section danger-zone">
      <h2>Видалення акаунта</h2>
      <p className="page__hint">
        Профіль, треки й плейлисти одразу зникнуть з сайту. Протягом 30 днів акаунт можна відновити,
        увійшовши в нього, потім він видаляється назавжди разом з файлами.
      </p>
      <button type="button" className="button button--danger" onClick={() => setIsOpen(true)}>
        Видалити акаунт
      </button>

      {isOpen && (
        <Modal title="Видалити акаунт?" onClose={close}>
          <form onSubmit={handleSubmit} noValidate>
            <p className="modal__text">
              Підтвердьте паролем. Якщо ви входите через Google, введіть свій username.
            </p>
            <FormField
              label="Пароль"
              name="delete-confirmation"
              type="password"
              autoComplete="current-password"
              value={confirmation}
              error={error}
              onChange={(event) => {
                setConfirmation(event.target.value);
                setError('');
              }}
              autoFocus
            />
            <div className="modal__actions">
              <button type="button" className="button button--ghost" onClick={close}>
                Скасувати
              </button>
              <button type="submit" className="button button--danger" disabled={isBusy}>
                {isBusy ? 'Зачекайте…' : 'Видалити'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
