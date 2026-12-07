import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth.js';

export function RequireAuth({ roles, children }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) return <p className="page__hint">Завантаження…</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;

  return children;
}
