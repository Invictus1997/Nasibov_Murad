import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, refreshAccessToken, setAccessToken, setOnAuthLost } from '../api/client.js';
import { useToast } from '../components/toast/useToast.js';
import { AuthContext } from './AuthContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const toast = useToast();
  const userRef = useRef(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Після перезавантаження сторінки access-токена в пам'яті немає, тому сесію відновлюємо через refresh-cookie.
  useEffect(() => {
    let cancelled = false;
    refreshAccessToken()
      .then((data) => {
        if (!cancelled) setUser(data.user);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setOnAuthLost(() => {
      if (userRef.current) toast.info('Сесія завершилася. Увійдіть знову.');
      setUser(null);
    });
    return () => setOnAuthLost(null);
  }, [toast]);

  // restore: true — відновити м'яко видалений акаунт (ТЗ 2.3)
  const login = useCallback(async (loginValue, password, { restore = false } = {}) => {
    const data = await api.post(
      '/auth/login',
      { login: loginValue, password, ...(restore && { restore: true }) },
      { auth: false },
    );
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (fields) => {
    const data = await api.post('/auth/register', fields, { auth: false });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { auth: false });
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  // М'яке видалення акаунта (ТЗ 2.3): сервер закриває всі сесії, тож виходимо й тут
  const deleteAccount = useCallback(async (confirmation) => {
    const data = await api.delete('/me', {
      body: { password: confirmation, username: confirmation },
    });
    setAccessToken(null);
    setUser(null);
    return data;
  }, []);

  // Вхід із готовою відповіддю сервера { user, accessToken } (Google-вхід, скидання пароля)
  const setSession = useCallback((data) => {
    setAccessToken(data.accessToken);
    setUser(data.user);
  }, []);

  const updateUser = useCallback((changes) => {
    setUser((prev) => (prev ? { ...prev, ...changes } : prev));
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      register,
      logout,
      deleteAccount,
      updateUser,
      setSession,
    }),
    [user, isLoading, login, register, logout, deleteAccount, updateUser, setSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
