import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/useAuth.js';
import { FormField } from './FormField.jsx';

// Кнопка «Увійти через Google» (картка 3.1).
// Google Identity Services малює кнопку і після входу дає credential (JWT від Google),
// який ми відправляємо на бекенд: POST /api/auth/google.
// Якщо VITE_GOOGLE_CLIENT_ID не задано, кнопка просто не показується.
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

function loadGoogleScript() {
  if (window.google?.accounts) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

export function GoogleSignIn() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const buttonRef = useRef(null);
  const [signup, setSignup] = useState(null); // { signupToken, display_name } для нового користувача
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  // Акаунт м'яко видалено (ТЗ 2.3): { credential, message } — пропонуємо відновити
  const [restore, setRestore] = useState(null);

  function finish(data) {
    setSession(data);
    navigate('/', { replace: true });
  }

  useEffect(() => {
    if (!CLIENT_ID) return;
    loadGoogleScript()
      .then(() => {
        window.google.accounts.id.initialize({
          client_id: CLIENT_ID,
          callback: async ({ credential }) => {
            setError('');
            try {
              const data = await api.post('/auth/google', { credential }, { auth: false });
              if (data.needsUsername) setSignup(data);
              else finish(data);
            } catch (err) {
              if (err.code === 'ACCOUNT_DELETED') setRestore({ credential, message: err.message });
              else setError(err.message);
            }
          },
        });
        window.google.accounts.id.renderButton(buttonRef.current, {
          text: 'continue_with',
          locale: 'uk',
        });
      })
      .catch(() => setError('Не вдалося завантажити вхід через Google'));
    // finish/setSession стабільні, тому ефект виконується один раз
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleUsernameSubmit(event) {
    event.preventDefault();
    setError('');
    try {
      const data = await api.post(
        '/auth/google/complete',
        { signupToken: signup.signupToken, username: username.trim() },
        { auth: false },
      );
      finish(data);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRestore() {
    setError('');
    try {
      const data = await api.post(
        '/auth/google',
        { credential: restore.credential, restore: true },
        { auth: false },
      );
      finish(data);
    } catch (err) {
      setError(err.message);
    }
  }

  if (!CLIENT_ID) return null;

  if (restore) {
    return (
      <div className="auth__form">
        <p>{restore.message}.</p>
        {error && (
          <p className="auth__error" role="alert">
            {error}
          </p>
        )}
        <button type="button" className="button auth__submit" onClick={handleRestore}>
          Відновити акаунт
        </button>
        <button type="button" className="button button--ghost" onClick={() => setRestore(null)}>
          Скасувати
        </button>
      </div>
    );
  }

  // Перший вхід через Google: користувач обирає username (ТЗ 2.1)
  if (signup) {
    return (
      <form className="auth__form" onSubmit={handleUsernameSubmit} noValidate>
        <p>Вітаємо, {signup.display_name}! Оберіть ім&apos;я користувача.</p>
        {error && (
          <p className="auth__error" role="alert">
            {error}
          </p>
        )}
        <FormField
          label="Ім'я користувача"
          name="username"
          value={username}
          hint="3–30 символів: латинські літери, цифри та «_»"
          onChange={(event) => setUsername(event.target.value)}
          autoFocus
        />
        <button type="submit" className="button auth__submit">
          Продовжити
        </button>
      </form>
    );
  }

  return (
    <div className="auth__google">
      <div ref={buttonRef} />
      {error && (
        <p className="auth__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
