import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { validateRegister } from '../auth/validation.js';
import { FormField } from '../components/FormField.jsx';
import { GoogleSignIn } from '../components/GoogleSignIn.jsx';
import { useToast } from '../components/toast/useToast.js';
import './AuthPage.css';

const EMPTY = { email: '', username: '', display_name: '', password: '', passwordConfirm: '' };

const FIELD_BY_CODE = {
  EMAIL_ALREADY_EXISTS: 'email',
  USERNAME_TAKEN: 'username',
};

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateRegister(form);
    setErrors(found);
    setServerError('');
    if (Object.keys(found).length) return;

    setIsSubmitting(true);
    try {
      await register({
        email: form.email.trim(),
        username: form.username.trim(),
        display_name: form.display_name.trim(),
        password: form.password,
      });
      toast.success('Акаунт створено');
      navigate('/', { replace: true });
    } catch (err) {
      const field = FIELD_BY_CODE[err.code];
      if (field) setErrors((prev) => ({ ...prev, [field]: err.message }));
      else setServerError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <section className="auth">
      <h1>Реєстрація</h1>
      <form className="auth__form" onSubmit={handleSubmit} noValidate>
        {serverError && (
          <p className="auth__error" role="alert">
            {serverError}
          </p>
        )}
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={form.email}
          error={errors.email}
          onChange={handleChange}
          autoFocus
        />
        <FormField
          label="Ім'я користувача"
          name="username"
          autoComplete="username"
          value={form.username}
          error={errors.username}
          hint="Латиниця, цифри та «_». Змінити потім не можна."
          onChange={handleChange}
        />
        <FormField
          label="Відображуване ім'я"
          name="display_name"
          autoComplete="nickname"
          value={form.display_name}
          error={errors.display_name}
          onChange={handleChange}
        />
        <FormField
          label="Пароль"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors.password}
          hint="Щонайменше 8 символів, літера і цифра."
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
        <button type="submit" className="button auth__submit" disabled={isSubmitting}>
          {isSubmitting ? 'Створення…' : 'Зареєструватися'}
        </button>
      </form>
      <GoogleSignIn />
      <p className="auth__alt">
        Вже є акаунт? <Link to="/login">Увійти</Link>
      </p>
    </section>
  );
}
