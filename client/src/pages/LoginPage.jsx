import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { validateLogin } from '../auth/validation.js';
import { FormField } from '../components/FormField.jsx';
import { GoogleSignIn } from '../components/GoogleSignIn.jsx';
import './AuthPage.css';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ login: '', password: '' });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Акаунт м'яко видалено (ТЗ 2.3): після правильного пароля пропонуємо відновити
  const [deletedNotice, setDeletedNotice] = useState('');

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateLogin(form);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;

    await submitLogin();
  }

  async function submitLogin({ restore = false } = {}) {
    setIsSubmitting(true);
    try {
      await login(form.login.trim(), form.password, { restore });
      const from = location.state?.from?.pathname || '/';
      navigate(from, { replace: true });
    } catch (err) {
      if (err.code === 'ACCOUNT_DELETED') setDeletedNotice(err.message);
      else setServerError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (deletedNotice) {
    return (
      <section className="auth">
        <h1>Відновити акаунт?</h1>
        <div className="auth__form">
          <p>{deletedNotice}.</p>
          <p>Після відновлення ваш профіль, треки й плейлисти знову стануть доступними.</p>
          <button
            type="button"
            className="button auth__submit"
            disabled={isSubmitting}
            onClick={() => submitLogin({ restore: true })}
          >
            {isSubmitting ? 'Відновлення…' : 'Відновити акаунт'}
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={() => setDeletedNotice('')}
          >
            Скасувати
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="auth">
      <h1>Вхід</h1>
      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <p className="auth__error" role="alert">
            {serverError}
          </p>
        )}
        <FormField
          label="Email або ім'я користувача"
          name="login"
          autoComplete="username"
          value={form.login}
          error={errors.login}
          onChange={handleChange}
          autoFocus
        />
        <FormField
          label="Пароль"
          name="password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          error={errors.password}
          onChange={handleChange}
        />
        <button type="submit" className="button auth__submit" disabled={isSubmitting}>
          {isSubmitting ? 'Вхід…' : 'Увійти'}
        </button>
      </form>
      <GoogleSignIn />
      <p className="auth__alt">
        <Link to="/reset-password">Забули пароль?</Link>
      </p>
      <p className="auth__alt">
        Немає акаунта? <Link to="/register">Зареєструватися</Link>
      </p>
    </section>
  );
}
