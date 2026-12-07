import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { forgotPassword, resetPassword } from '../api/auth.js';
import { validateEmail, validateNewPassword } from '../auth/validation.js';
import { FormField } from '../components/FormField.jsx';
import './AuthPage.css';

// Відновлення пароля (картка 3.9, ТЗ п. 2.1). Два кроки на одній адресі:
// без ?token — форма email, з ?token з листа — форма нового пароля.
export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get('token');
  return token ? <NewPasswordForm token={token} /> : <RequestLinkForm />;
}

function RequestLinkForm() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sentMessage, setSentMessage] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateEmail(email);
    setError(found || '');
    if (found) return;

    setIsBusy(true);
    try {
      const data = await forgotPassword(email.trim());
      setSentMessage(data?.message || 'Якщо такий email зареєстровано, ми надіслали лист');
    } catch (err) {
      setError(err.message);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <section className="auth">
      <h1>Відновлення пароля</h1>
      {sentMessage ? (
        <div className="auth__form">
          <p className="auth__success" role="status">
            {sentMessage}. Посилання дійсне 1 годину.
          </p>
          <Link to="/login" className="button auth__submit">
            До входу
          </Link>
        </div>
      ) : (
        <form className="auth__form" onSubmit={handleSubmit} noValidate>
          <p className="auth__lead">Введіть email, і ми надішлемо посилання для нового пароля.</p>
          <FormField
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            error={error}
            autoFocus
            onChange={(event) => {
              setEmail(event.target.value);
              setError('');
            }}
          />
          <button type="submit" className="button auth__submit" disabled={isBusy}>
            {isBusy ? 'Надсилаємо…' : 'Надіслати посилання'}
          </button>
        </form>
      )}
      <p className="auth__alt">
        Згадали пароль? <Link to="/login">Увійти</Link>
      </p>
    </section>
  );
}

function NewPasswordForm({ token }) {
  const [form, setForm] = useState({ password: '', passwordConfirm: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isDone, setIsDone] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateNewPassword(form.password, form.passwordConfirm);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;

    setIsBusy(true);
    try {
      await resetPassword(token, form.password);
      setIsDone(true);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setIsBusy(false);
    }
  }

  if (isDone) {
    return (
      <section className="auth">
        <h1>Пароль змінено</h1>
        <div className="auth__form">
          <p className="auth__success" role="status">
            Новий пароль збережено. Усі старі сесії завершено.
          </p>
          <Link to="/login" className="button auth__submit">
            Увійти
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="auth">
      <h1>Новий пароль</h1>
      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <p className="auth__error" role="alert">
            {serverError} <Link to="/reset-password">Запросити нове посилання</Link>
          </p>
        )}
        <FormField
          label="Новий пароль"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors.password}
          hint="Щонайменше 8 символів, літера і цифра."
          autoFocus
          onChange={handleChange}
        />
        <FormField
          label="Повторіть пароль"
          name="passwordConfirm"
          type="password"
          autoComplete="new-password"
          value={form.passwordConfirm}
          error={errors.passwordConfirm}
          onChange={handleChange}
        />
        <button type="submit" className="button auth__submit" disabled={isBusy}>
          {isBusy ? 'Збереження…' : 'Зберегти пароль'}
        </button>
      </form>
    </section>
  );
}
