import { api } from './client.js';

// Відновлення і зміна пароля (картка 3.9, бекенд 3.2)

export function forgotPassword(email) {
  return api.post('/auth/forgot-password', { email }, { auth: false });
}

export function resetPassword(token, password) {
  return api.post('/auth/reset-password', { token, password }, { auth: false });
}

export function changePassword(currentPassword, newPassword) {
  return api.post('/auth/change-password', {
    current_password: currentPassword,
    new_password: newPassword,
  });
}
