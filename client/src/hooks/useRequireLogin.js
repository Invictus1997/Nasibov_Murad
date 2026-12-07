import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { useToast } from '../components/toast/useToast.js';

// Гостю, який натиснув «лайк» чи «в плейлист», пропонуємо увійти і повертаємо назад після входу.
export function useRequireLogin() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  return (message) => {
    if (user) return true;
    toast.info(message);
    navigate('/login', { state: { from: location } });
    return false;
  };
}
