import { createBrowserRouter } from 'react-router-dom';
import { GuestOnly } from '../auth/GuestOnly.jsx';
import { RequireAuth } from '../auth/RequireAuth.jsx';
import { MainLayout } from '../layouts/MainLayout.jsx';
import AdminPage from '../pages/AdminPage.jsx';
import EditTrackPage from '../pages/EditTrackPage.jsx';
import ErrorPage from '../pages/ErrorPage.jsx';
import HomePage from '../pages/HomePage.jsx';
import LoginPage from '../pages/LoginPage.jsx';
import NotFoundPage from '../pages/NotFoundPage.jsx';
import PlaylistPage from '../pages/PlaylistPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import RegisterPage from '../pages/RegisterPage.jsx';
import ResetPasswordPage from '../pages/ResetPasswordPage.jsx';
import SearchPage from '../pages/SearchPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import TrackPage from '../pages/TrackPage.jsx';
import UploadPage from '../pages/UploadPage.jsx';

// Маршрути з розділу 10 ТЗ. Внутрішній errorElement зберігає хедер і плеєр при помилці сторінки.
export const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    errorElement: <ErrorPage />,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <HomePage /> },
          { path: 'search', element: <SearchPage /> },
          { path: 'track/:id', element: <TrackPage /> },
          {
            path: 'track/:id/edit',
            element: (
              <RequireAuth>
                <EditTrackPage />
              </RequireAuth>
            ),
          },
          { path: 'playlist/:id', element: <PlaylistPage /> },
          { path: 'user/:username', element: <ProfilePage /> },
          {
            path: 'upload',
            element: (
              <RequireAuth>
                <UploadPage />
              </RequireAuth>
            ),
          },
          {
            path: 'login',
            element: (
              <GuestOnly>
                <LoginPage />
              </GuestOnly>
            ),
          },
          {
            path: 'register',
            element: (
              <GuestOnly>
                <RegisterPage />
              </GuestOnly>
            ),
          },
          { path: 'reset-password', element: <ResetPasswordPage /> },
          {
            path: 'settings',
            element: (
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            ),
          },
          {
            path: 'admin',
            element: (
              <RequireAuth roles={['moderator', 'admin']}>
                <AdminPage />
              </RequireAuth>
            ),
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
]);
