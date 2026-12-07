import { useState } from 'react';
import { changePassword } from '../api/auth.js';
import { validateNewPassword } from '../auth/validation.js';
import { FormField } from './FormField.jsx';
import { useToast } from './toast/useToast.js';

const EMPTY = { current: '', password: '', passwordConfirm: '' };

// Зміна пароля (картка 3.9, ТЗ п. 2.1). Після зміни сервер завершує всі інші сесії.
export function ChangePasswordSection() {
  const toast = useToast();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [isSaving, setIsSaving] = useState(false);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const found = validateNewPassword(form.password, form.passwordConfirm);
    setErrors(found);
    if (Object.keys(found).length) return;

    setIsSaving(true);
    try {
      const data = await changePassword(form.current, form.password);
      toast.success(data?.message || 'Пароль змінено');
      setForm(EMPTY);
    } catch (err) {
      if (err.code === 'INVALID_PASSWORD') setErrors({ current: err.message });
      else setErrors({ password: err.message });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <section className="section settings-section">
      <h2>Пароль</h2>
      <form onSubmit={handleSubmit} noValidate>
        <FormField
          label="Поточний пароль"
          name="current"
          type="password"
          autoComplete="current-password"
          value={form.current}
          error={errors.current}
          hint="Якщо ви входите лише через Google, залиште порожнім."
          onChange={handleChange}
        />
        <FormField
          label="Новий пароль"
          name="password"
          type="password"
          autoComplete="new-password"
          value={form.password}
          error={errors.password}
          hint="Щонайменше 8 символів, літера і цифра."
          onChange={handleChange}
        />
        <FormField
          label="Повторіть новий пароль"
          name="passwordConfirm"
          type="password"
          autoComplete="new-password"
          value={form.passwordConfirm}
          error={errors.passwordConfirm}
          onChange={handleChange}
        />
        <p className="field__hint">Після зміни пароля всі інші пристрої вийдуть з акаунта.</p>
        <button type="submit" className="button" disabled={isSaving || !form.password}>
          {isSaving ? 'Збереження…' : 'Змінити пароль'}
        </button>
      </form>
    </section>
  );
}
