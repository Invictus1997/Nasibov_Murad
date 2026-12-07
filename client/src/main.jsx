import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from './auth/AuthProvider.jsx';
import { ToastProvider } from './components/toast/ToastProvider.jsx';
import { PlayerProvider } from './player/PlayerProvider.jsx';
import { router } from './routes/router.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ToastProvider>
      <AuthProvider>
        {/* Плеєр поза роутером: музика не переривається під час навігації (ТЗ 6.1) */}
        <PlayerProvider>
          <RouterProvider router={router} />
        </PlayerProvider>
      </AuthProvider>
    </ToastProvider>
  </StrictMode>,
);
