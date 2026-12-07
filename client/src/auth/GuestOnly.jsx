import { Navigate } from 'react-router-dom';
import { useAuth } from './useAuth.js';

export function GuestOnly({ children }) {
  const { user, isLoading } = useAuth();

  if (isLoading) return <p className="page__hint">Завантаження…</p>;
  if (user) return <Navigate to="/" replace />;

  return children;
}
